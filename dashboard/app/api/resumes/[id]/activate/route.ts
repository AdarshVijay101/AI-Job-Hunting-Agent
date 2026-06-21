import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  const body = await req.json().catch(() => ({}))
  if (body.consent !== true) {
    return NextResponse.json(
      { error: 'Explicit consent is required before activating a profile for AI evaluation.' },
      { status: 400 }
    )
  }

  const sb = await getSupabaseClient()

  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Deactivate all others for this user, then activate the target with consent timestamp
  await sb.from('resume_versions').update({ is_active: false }).eq('user_id', user.id).neq('id', id)
  const { error } = await sb
    .from('resume_versions')
    .update({ is_active: true, consent_given_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
