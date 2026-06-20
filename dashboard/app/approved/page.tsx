export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { ApprovedTable } from '@/components/approved/ApprovedTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import { parseApprovedParams } from '@/lib/utils/approved'
import type { ApprovedJob } from '@/lib/utils/approved'

type SearchParams = Record<string, string | string[] | undefined>

async function fetchApprovedPage(searchParams: SearchParams): Promise<{ jobs: ApprovedJob[]; total: number; sources: string[] }> {
  const sb = await getSupabaseClient()
  const { page, pageSize, sort, dir, filters } = parseApprovedParams(searchParams)
  const from = (page - 1) * pageSize
  const to   = from + pageSize - 1

  // decision sort proxies to ats_score — Supabase alphabetical order doesn't match
  // the intended QUALIFIED→AMBIGUOUS→DISQUALIFIED ranking
  const effectiveSort = sort === 'decision' ? 'ats_score' : sort

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters(q: any, { skipSource = false } = {}): any {
    const { search, source, decision, stage, evaluatedFrom, evaluatedTo, postedFrom, postedTo } = filters
    q = q.in('decision', decision ? [decision] : ['QUALIFIED', 'AMBIGUOUS'])
    if (search)              q = q.or(`company_name.ilike.%${search}%,job_title.ilike.%${search}%`)
    if (source && !skipSource) q = q.eq('source', source)
    if (stage)               q = q.eq('application_stage', stage)
    if (evaluatedFrom)       q = q.gte('evaluated_at', evaluatedFrom)
    if (evaluatedTo)         q = q.lte('evaluated_at', evaluatedTo + 'T23:59:59')
    if (postedFrom)          q = q.gte('posted_at', postedFrom)
    if (postedTo)            q = q.lte('posted_at', postedTo + 'T23:59:59')
    return q
  }

  const [countResult, dataResult, sourcesResult] = await Promise.all([
    applyFilters(sb.from('v_ranked_jobs').select('*', { count: 'exact', head: true })),
    applyFilters(sb.from('v_ranked_jobs').select('*')).order(effectiveSort, { ascending: dir === 'asc' }).range(from, to),
    applyFilters(sb.from('v_ranked_jobs').select('source').not('source', 'is', null), { skipSource: true }),
  ])

  if (countResult.error) throw new Error(countResult.error.message)
  if (dataResult.error)  throw new Error(dataResult.error.message)

  const ranked  = (dataResult.data ?? []) as unknown as ApprovedJob[]
  const total   = countResult.count ?? 0
  const sources = [...new Set((sourcesResult.data ?? []).map((r: { source: string }) => r.source))].sort() as string[]

  if (ranked.length === 0) return { jobs: [], total, sources }

  const jobIds = ranked.map(r => r.job_id)
  const { data: jds } = await sb.from('jobs').select('id, jd').in('id', jobIds)
  const jdMap = new Map((jds ?? []).map(j => [j.id, j.jd as string | null]))

  const jobs: ApprovedJob[] = ranked.map(row => ({ ...row, jd: jdMap.get(row.job_id) ?? null }))

  return { jobs, total, sources }
}

export default async function ApprovedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams
  const { jobs, total, sources } = await fetchApprovedPage(sp)
  const { page, pageSize, sort, dir, filters } = parseApprovedParams(sp)

  return (
    <>
      <PageHeader
        title="Approved Jobs"
        description="Ranked QUALIFIED and AMBIGUOUS postings from the agent."
      />
      <ApprovedTable
        jobs={jobs}
        total={total}
        sources={sources}
        initialFilters={filters}
        initialPage={page}
        initialPageSize={pageSize}
        initialSort={sort}
        initialDir={dir}
      />
    </>
  )
}
