'use server'

import { createServerClient } from '@supabase/ssr'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'

async function makeClient() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cs) => cs.forEach(({ name, value, options }) =>
          cookieStore.set(name, value, options)
        ),
      },
    }
  )
}

export async function login(email: string, password: string): Promise<{ error: string }> {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1) })
    .safeParse({ email, password })
  if (!parsed.success) return { error: 'Invalid credentials' }

  const supabase = await makeClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { error: 'Invalid credentials' }
  redirect('/approved')
}

export async function requestReset(email: string): Promise<{ error?: string; sent?: boolean }> {
  if (!z.string().email().safeParse(email).success) {
    return { error: 'Enter a valid email address' }
  }

  const h = await headers()
  const host = h.get('host') ?? 'localhost:3000'
  const origin = `${process.env.NODE_ENV === 'production' ? 'https' : 'http'}://${host}`

  const supabase = await makeClient()
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/api/auth/callback?next=/auth/reset-password`,
  })

  if (error) return { error: 'Could not send reset email. Try again.' }
  return { sent: true }
}
