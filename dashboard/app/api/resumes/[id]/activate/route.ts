import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const sb = await getSupabaseClient()

  // Deactivate all others, then activate the target
  await sb.from('resume_versions').update({ is_active: false }).neq('id', id)
  const { error } = await sb.from('resume_versions').update({ is_active: true }).eq('id', id)

  if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
