import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

const VALID_STAGES = new Set([
  'saved', 'applied', 'interviewing', 'offered', 'rejected', 'withdrawn', 'not_applied',
])

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const body: { application_stage?: string; notes?: string } = await req.json()
  const { application_stage, notes } = body

  if (application_stage !== undefined && !VALID_STAGES.has(application_stage)) {
    return NextResponse.json({ error: 'Invalid application_stage value' }, { status: 400 })
  }

  const update: Record<string, string> = {}
  if (application_stage !== undefined) update.application_stage = application_stage
  if (notes !== undefined)             update.notes             = notes

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
  }

  try {
    const sb = await getSupabaseClient()
    const { data, error } = await sb.from('jobs').update(update).eq('id', id).select('id')
    if (error) return NextResponse.json({ error: 'Database update failed' }, { status: 500 })
    if (!data || data.length === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ id })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
