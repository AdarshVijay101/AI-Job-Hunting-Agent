import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ evaluationId: string }> }
) {
  const { evaluationId } = await params
  const sb = await getSupabaseClient()

  const { data, error } = await sb
    .from('v_ats_match_proof')
    .select('*')
    .eq('evaluation_id', evaluationId)

  if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return NextResponse.json(data ?? [])
}
