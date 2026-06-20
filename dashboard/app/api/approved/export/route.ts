import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'
import { parseApprovedParams } from '@/lib/utils/approved'

function escape(v: string): string {
  return `"${v.replace(/"/g, '""')}"`
}

const CHUNK = 1000

export async function GET(request: NextRequest) {
  const sb = await getSupabaseClient()
  const rawParams: Record<string, string> = {}
  request.nextUrl.searchParams.forEach((v, k) => { rawParams[k] = v })

  const { sort, dir, filters } = parseApprovedParams(rawParams)
  // decision sort proxies to ats_score (same as the page component)
  const effectiveSort = sort === 'decision' ? 'ats_score' : sort

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters(q: any): any {
    const { search, source, decision, evaluatedFrom, evaluatedTo, postedFrom, postedTo } = filters
    q = q.in('decision', decision ? [decision] : ['QUALIFIED', 'AMBIGUOUS'])
    if (search)        q = q.or(`company_name.ilike.%${search}%,job_title.ilike.%${search}%`)
    if (source)        q = q.eq('source', source)
    if (evaluatedFrom) q = q.gte('evaluated_at', evaluatedFrom)
    if (evaluatedTo)   q = q.lte('evaluated_at', evaluatedTo + 'T23:59:59')
    if (postedFrom)    q = q.gte('posted_at', postedFrom)
    if (postedTo)      q = q.lte('posted_at', postedTo + 'T23:59:59')
    return q
  }

  type RankedRow = Record<string, unknown>
  const allRows: RankedRow[] = []
  let offset = 0
  while (true) {
    const { data, error } = await applyFilters(
      sb.from('v_ranked_jobs').select(
        'job_id, company_name, job_title, location, source, ats_score, decision, posted_at, evaluated_at, listing_link'
      )
    ).order(effectiveSort, { ascending: dir === 'asc' }).range(offset, offset + CHUNK - 1)

    if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    if (!data || data.length === 0) break
    allRows.push(...(data as unknown as RankedRow[]))
    if (data.length < CHUNK) break
    offset += CHUNK
  }

  const headers = ['Company', 'Role', 'Location', 'Source', 'Score', 'Decision', 'Posted', 'Evaluated', 'Link']
  const rows = allRows.map(job => [
    escape(String(job.company_name ?? '')),
    escape(String(job.job_title ?? '')),
    escape(String(job.location ?? '')),
    escape(String(job.source ?? '')),
    escape(String(job.ats_score ?? '')),
    escape(String(job.decision ?? '')),
    escape(String(job.posted_at ? (job.posted_at as string).slice(0, 10) : '')),
    escape(String(job.evaluated_at ? (job.evaluated_at as string).slice(0, 10) : '')),
    escape(String(job.listing_link ?? '')),
  ].join(','))

  const csv = [headers.map(escape).join(','), ...rows].join('\n')

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="approved-jobs.csv"',
    },
  })
}
