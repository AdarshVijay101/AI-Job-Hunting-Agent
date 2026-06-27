import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

export async function POST(): Promise<NextResponse> {
  const supabase = await getSupabaseClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const apiUrl = process.env.PIPELINE_API_URL
  const apiSecret = process.env.PIPELINE_API_SECRET
  if (!apiUrl || !apiSecret) {
    return NextResponse.json(
      { error: 'Pipeline API is not configured on this server' },
      { status: 503 },
    )
  }

  let res: Response
  try {
    res = await fetch(`${apiUrl}/pipeline/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiSecret}`,
      },
      body: JSON.stringify({ user_id: user.id }),
    })
  } catch {
    return NextResponse.json(
      { error: 'Pipeline API is unreachable. Is the server running?' },
      { status: 503 },
    )
  }

  const body = await res.json().catch(() => ({}))

  if (res.status === 409) {
    return NextResponse.json({ error: 'A run is already in progress for your account' }, { status: 409 })
  }
  if (res.status === 429) {
    return NextResponse.json(
      { error: (body as { detail?: string }).detail ?? 'Too many requests. Try again later.' },
      { status: 429 },
    )
  }
  if (!res.ok) {
    return NextResponse.json(
      { error: (body as { detail?: string }).detail ?? 'Failed to trigger run' },
      { status: 502 },
    )
  }

  return NextResponse.json(body, { status: 202 })
}
