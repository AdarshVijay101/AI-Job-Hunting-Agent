import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Configurable via SESSION_INACTIVITY_TIMEOUT_MINUTES env var. Default: 120 (2 hours).
const INACTIVITY_TIMEOUT_MS =
  parseInt(process.env.SESSION_INACTIVITY_TIMEOUT_MINUTES ?? '120', 10) * 60 * 1000

const LAST_ACTIVE_COOKIE = 'jha_last_active'

// ── In-process rate limiter for auth routes ───────────────────────────────────
// Module-level map persists for the lifetime of the Node.js process.
// Covers dev mode and acts as a second layer behind nginx in production.
// Not suitable for multi-instance deployments — use Redis or nginx there.

const _authBuckets = new Map<string, { count: number; windowStart: number }>()
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000  // 15 minutes
const AUTH_RATE_LIMIT = 10                    // max requests per window per IP

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now()

  // Prune expired buckets to prevent unbounded map growth.
  const cutoff = now - AUTH_RATE_WINDOW_MS
  for (const [key, bucket] of _authBuckets) {
    if (bucket.windowStart < cutoff) _authBuckets.delete(key)
  }

  const bucket = _authBuckets.get(ip)
  if (!bucket || now - bucket.windowStart > AUTH_RATE_WINDOW_MS) {
    _authBuckets.set(ip, { count: 1, windowStart: now })
    return false  // within limit
  }

  if (bucket.count >= AUTH_RATE_LIMIT) return true  // rate limited
  bucket.count++
  return false
}

// ── HMAC helpers (Web Crypto — available in Edge runtime) ────────────────────

function toBase64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

function fromBase64url(s: string): Uint8Array<ArrayBuffer> {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(s.length + (4 - s.length % 4) % 4, '=')
  const binary = atob(padded)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

async function signCookieValue(ts: number): Promise<string> {
  const secret = process.env.SESSION_COOKIE_SECRET
  if (!secret) return String(ts)
  const key = await importHmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(ts)))
  return `${ts}.${toBase64url(sig)}`
}

// Returns the timestamp if the signature is valid, null otherwise.
async function verifyCookieValue(value: string): Promise<number | null> {
  const secret = process.env.SESSION_COOKIE_SECRET
  // If no secret is configured, fall back to treating the value as a plain timestamp.
  // This maintains backward compatibility during initial deployment.
  if (!secret) {
    const ts = Number(value)
    return Number.isFinite(ts) && ts > 0 ? ts : null
  }

  const dot = value.lastIndexOf('.')
  if (dot === -1) return null

  const ts = Number(value.slice(0, dot))
  if (!Number.isFinite(ts) || ts <= 0) return null

  const sigBytes = fromBase64url(value.slice(dot + 1))
  const key = await importHmacKey(secret)
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    new TextEncoder().encode(String(ts)),
  )
  return valid ? ts : null
}

// ── Middleware ────────────────────────────────────────────────────────────────

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Rate-limit PKCE callback only — the one auth route where code-exchange spam is possible.
  // /api/auth/logout is intentionally excluded: users must always be able to sign out.
  if (pathname === '/api/auth/callback') {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      request.headers.get('x-real-ip') ??
      'unknown'
    if (checkAuthRateLimit(ip)) {
      const body = JSON.stringify({ error: 'Too many requests. Please try again in 15 minutes.' })
      return new NextResponse(body, {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(AUTH_RATE_WINDOW_MS / 1000),
        },
      })
    }
  }

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Validates session and refreshes expired tokens. Must use getUser() not getSession()
  // — getSession() trusts the local cookie without re-verifying with Supabase server.
  const { data: { user } } = await supabase.auth.getUser()

  const isLoginPage = pathname === '/login'
  const isApiRoute = pathname.startsWith('/api/')
  const isAuthPage = pathname.startsWith('/auth/')

  // Always set x-pathname so layout can conditionally render sidebar
  response.headers.set('x-pathname', pathname)

  if (user) {
    const now = Date.now()
    const lastActiveCookie = request.cookies.get(LAST_ACTIVE_COOKIE)

    // Distinguish: cookie missing (fresh login) vs. cookie present but tampered.
    let lastActive: number | null = null
    if (lastActiveCookie !== undefined) {
      lastActive = await verifyCookieValue(lastActiveCookie.value)

      if (lastActive === null) {
        // Cookie was present but signature verification failed — force sign-out immediately.
        await supabase.auth.signOut()
        const loginUrl = request.nextUrl.clone()
        loginUrl.pathname = '/login'
        const redirectResponse = NextResponse.redirect(loginUrl)
        response.cookies.getAll().forEach((cookie) => {
          redirectResponse.cookies.set(cookie.name, cookie.value, cookie)
        })
        redirectResponse.cookies.delete(LAST_ACTIVE_COOKIE)
        return redirectResponse
      }
    }

    if (lastActive !== null && now - lastActive > INACTIVITY_TIMEOUT_MS) {
      // Inactivity timeout exceeded — sign out server-side.
      // signOut() triggers setAll which writes cookie deletions onto `response`.
      await supabase.auth.signOut()

      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = '/login'
      const redirectResponse = NextResponse.redirect(loginUrl)

      // Transfer auth cookie deletions from `response` (written by setAll) to the redirect.
      response.cookies.getAll().forEach((cookie) => {
        redirectResponse.cookies.set(cookie.name, cookie.value, cookie)
      })
      redirectResponse.cookies.delete(LAST_ACTIVE_COOKIE)
      return redirectResponse
    }

    // Stamp the current time, signed with HMAC-SHA256 so the value cannot be forged.
    const signedValue = await signCookieValue(now)
    response.cookies.set(LAST_ACTIVE_COOKIE, signedValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: Math.ceil(INACTIVITY_TIMEOUT_MS / 1000),
      path: '/',
    })
  }

  // /api/auth/* must be reachable unauthenticated — PKCE callback exchanges the
  // one-time code for a session before any user object exists.
  const isAuthApiRoute = pathname.startsWith('/api/auth/')

  if (!user) {
    if (isLoginPage || isAuthPage || isAuthApiRoute) return response
    if (isApiRoute) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    return NextResponse.redirect(loginUrl)
  }

  // Authenticated user hitting /login → send to dashboard
  if (isLoginPage) {
    const homeUrl = request.nextUrl.clone()
    homeUrl.pathname = '/approved'
    return NextResponse.redirect(homeUrl)
  }

  return response
}

export const config = {
  matcher: [
    // Skip Next.js internals and static assets
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
