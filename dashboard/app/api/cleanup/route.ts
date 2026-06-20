import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

type Rule = 'pending' | 'disqualified' | 'skipped' | 'error' | 'terminal'

function cutoffDate(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString()
}

export async function DELETE(req: Request) {
  const body: { rule: Rule; days: number } = await req.json()
  const { rule, days } = body

  if (!rule || !days || days < 1) {
    return NextResponse.json({ error: 'Invalid rule or days' }, { status: 400 })
  }

  const VALID_RULES: Rule[] = ['pending', 'disqualified', 'skipped', 'error', 'terminal']
  if (!VALID_RULES.includes(rule)) {
    return NextResponse.json({ error: 'Unknown rule' }, { status: 400 })
  }

  const cutoff = cutoffDate(days)

  try {
    const sb = await getSupabaseClient()
    let query = sb.from('jobs').delete({ count: 'exact' })

    if (rule === 'pending') {
      query = query.in('agent_status', ['pending', 'not_ready']).lte('date_added', cutoff)
    } else if (rule === 'disqualified') {
      query = query.eq('final_bucket', 'DISQUALIFIED').eq('agent_status', 'evaluated').lte('date_added', cutoff)
    } else if (rule === 'skipped') {
      query = query.eq('agent_status', 'skipped').lte('date_added', cutoff)
    } else if (rule === 'error') {
      query = query.eq('agent_status', 'error').lte('date_added', cutoff)
    } else if (rule === 'terminal') {
      query = query.in('application_stage', ['rejected', 'withdrawn', 'not_applied']).lte('date_added', cutoff)
    }

    const { count, error } = await query
    if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    return NextResponse.json({ deleted: count ?? 0 })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
