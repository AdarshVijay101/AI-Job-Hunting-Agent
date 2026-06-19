export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { AtsSummaryTable } from '@/components/ats-summary/AtsSummaryTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import { parseAtsSummaryParams } from '@/lib/utils/ats-summary'
import type { AtsSummaryRow } from '@/lib/utils/ats-summary'

type SearchParams = Record<string, string | string[] | undefined>

async function fetchAtsSummaryPage(searchParams: SearchParams): Promise<{ rows: AtsSummaryRow[]; total: number }> {
  const sb = getSupabaseClient()
  const { page, pageSize, sort, dir, filters } = parseAtsSummaryParams(searchParams)
  const from = (page - 1) * pageSize
  const to   = from + pageSize - 1

  // decision sort proxies to ats_score — alphabetical order doesn't match
  // the intended QUALIFIED→AMBIGUOUS→DISQUALIFIED ranking
  const effectiveSort = sort === 'decision' ? 'ats_score' : sort

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters(q: any): any {
    const { search, decision, dateFrom, dateTo } = filters
    if (search)   q = q.or(`company_name.ilike.%${search}%,job_title.ilike.%${search}%`)
    if (decision) q = q.eq('decision', decision)
    if (dateFrom) q = q.gte('evaluated_at', dateFrom)
    if (dateTo)   q = q.lte('evaluated_at', dateTo + 'T23:59:59')
    return q
  }

  const [countResult, dataResult] = await Promise.all([
    applyFilters(sb.from('v_ats_evaluation_summary').select('*', { count: 'exact', head: true })),
    applyFilters(sb.from('v_ats_evaluation_summary').select('*'))
      .order(effectiveSort, { ascending: dir === 'asc' })
      .range(from, to),
  ])

  if (countResult.error) throw new Error(countResult.error.message)
  if (dataResult.error)  throw new Error(dataResult.error.message)

  return {
    rows:  (dataResult.data ?? []) as AtsSummaryRow[],
    total: countResult.count ?? 0,
  }
}

export default async function AtsSummaryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams
  const { rows, total } = await fetchAtsSummaryPage(sp)
  const { page, pageSize, sort, dir, filters } = parseAtsSummaryParams(sp)

  return (
    <>
      <PageHeader
        title="ATS Summary"
        description="Per-evaluation proof counts — matched, missing, and hard gate results."
      />
      <AtsSummaryTable
        rows={rows}
        total={total}
        initialFilters={filters}
        initialPage={page}
        initialPageSize={pageSize}
        initialSort={sort}
        initialDir={dir}
      />
    </>
  )
}
