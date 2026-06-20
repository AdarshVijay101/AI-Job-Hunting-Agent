import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

type SupabaseClient = Awaited<ReturnType<typeof getSupabaseClient>>

function cutoffDate(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString()
}

async function countRule(
  sb: SupabaseClient,
  rule: string,
  days: number,
): Promise<number> {
  const cutoff = cutoffDate(days)
  let query = sb.from('jobs').select('id', { count: 'exact', head: true })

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
  } else {
    return 0
  }

  const { count, error } = await query
  if (error) throw new Error('Database error')
  return count ?? 0
}

export async function GET(req: Request) {
  const url    = new URL(req.url)
  const pending      = Number(url.searchParams.get('pending')      ?? 7)
  const disqualified = Number(url.searchParams.get('disqualified') ?? 14)
  const skipped      = Number(url.searchParams.get('skipped')      ?? 7)
  const error        = Number(url.searchParams.get('error')        ?? 3)
  const terminal     = Number(url.searchParams.get('terminal')     ?? 30)

  try {
    const sb = await getSupabaseClient()
    const [pendingCount, disqualifiedCount, skippedCount, errorCount, terminalCount] = await Promise.all([
      countRule(sb, 'pending',      pending),
      countRule(sb, 'disqualified', disqualified),
      countRule(sb, 'skipped',      skipped),
      countRule(sb, 'error',        error),
      countRule(sb, 'terminal',     terminal),
    ])
    return NextResponse.json({ pending: pendingCount, disqualified: disqualifiedCount, skipped: skippedCount, error: errorCount, terminal: terminalCount })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
