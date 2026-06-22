import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

// Increment this string whenever the consent modal text changes.
const CONSENT_TEXT_VERSION = 'v1'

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

  // Read the active LLM provider from pipeline_config so the audit record reflects
  // what the user actually consented to send their resume to.
  let consentProvider: string | null = null
  const { data: configRow } = await sb
    .from('pipeline_config')
    .select('value')
    .eq('key', 'pipeline')
    .eq('user_id', user.id)
    .single()
  if (configRow?.value?.llm) {
    const { provider, model } = configRow.value.llm as { provider?: string; model?: string }
    consentProvider = [provider, model].filter(Boolean).join('/') || null
  }

  // Deactivate all others for this user, then activate the target with full consent record.
  await sb.from('resume_versions').update({ is_active: false }).eq('user_id', user.id).neq('id', id)
  const { error } = await sb
    .from('resume_versions')
    .update({
      is_active: true,
      consent_given_at: new Date().toISOString(),
      consent_provider: consentProvider,
      consent_text_version: CONSENT_TEXT_VERSION,
    })
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
