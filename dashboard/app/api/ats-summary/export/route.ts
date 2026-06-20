import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'
import { parseAtsSummaryParams } from '@/lib/utils/ats-summary'
import { formatDateIso } from '@/lib/utils/transforms'

function escape(v: string): string {
  return `"${v.replace(/"/g, '""')}"`
}

const CHUNK = 1000

export async function GET(request: NextRequest) {
  const sb = await getSupabaseClient()
  const rawParams: Record<string, string> = {}
  request.nextUrl.searchParams.forEach((v, k) => { rawParams[k] = v })

  const { sort, dir, filters } = parseAtsSummaryParams(rawParams)
  const effectiveSort = sort === 'decision' ? 'ats_score' : sort

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters(q: any): any {
    const { search, source, decision, evalFrom, evalTo } = filters
    if (search)   q = q.or(`company_name.ilike.%${search}%,job_title.ilike.%${search}%`)
    if (source)   q = q.eq('source', source)
    if (decision) q = q.eq('decision', decision)
    if (evalFrom) q = q.gte('evaluated_at', evalFrom)
    if (evalTo)   q = q.lte('evaluated_at', evalTo + 'T23:59:59')
    return q
  }

  type SummaryRow = Record<string, unknown>
  const allRows: SummaryRow[] = []
  let offset = 0
  while (true) {
    const { data, error } = await applyFilters(
      sb.from('v_ats_evaluation_summary').select(
        'company_name, job_title, resume_name, ats_score, decision, ' +
        'proof_rows, matched_rows, missing_rows, hard_gate_failed_rows, model_name, evaluated_at, listing_link'
      )
    ).order(effectiveSort, { ascending: dir === 'asc' }).range(offset, offset + CHUNK - 1)

    if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    if (!data || data.length === 0) break
    allRows.push(...(data as unknown as SummaryRow[]))
    if (data.length < CHUNK) break
    offset += CHUNK
  }

  const headers = ['Company', 'Role', 'Resume', 'Score', 'Decision', 'Requirements', 'Met', 'Gaps', 'Hard Gate Failed', 'Model', 'Evaluated', 'Link']
  const rows = allRows.map(r => [
    escape(String(r.company_name ?? '')),
    escape(String(r.job_title ?? '')),
    escape(String(r.resume_name ?? '')),
    escape(String(r.ats_score ?? '')),
    escape(String(r.decision ?? '')),
    escape(String(r.proof_rows ?? '')),
    escape(String(r.matched_rows ?? '')),
    escape(String(r.missing_rows ?? '')),
    escape(String(r.hard_gate_failed_rows ?? '')),
    escape(String(r.model_name ?? '')),
    escape(formatDateIso(r.evaluated_at as string | null)),
    escape(String(r.listing_link ?? '')),
  ].join(','))

  const csv = [headers.map(escape).join(','), ...rows].join('\n')

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="ats-summary.csv"',
    },
  })
}
