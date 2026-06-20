export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { JobsTable } from '@/components/jobs/JobsTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import { parseJobsParams } from '@/lib/utils/jobs'
import type { AllJob } from '@/lib/utils/jobs'

type SearchParams = Record<string, string | string[] | undefined>

async function fetchJobsPage(searchParams: SearchParams): Promise<{ jobs: AllJob[]; total: number; sources: string[] }> {
  const sb = await getSupabaseClient()
  const { page, pageSize, sort, dir, filters } = parseJobsParams(searchParams)
  const from = (page - 1) * pageSize
  const to   = from + pageSize - 1

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters(q: any, { skipSource = false } = {}): any {
    const { search, source, prefilterDecision, agentStatus, finalBucket, stage, postedFrom, postedTo, addedFrom, addedTo } = filters
    if (search)              q = q.or(`company_name.ilike.%${search}%,job_title.ilike.%${search}%`)
    if (source && !skipSource) q = q.eq('source', source)
    if (prefilterDecision)   q = q.eq('prefilter_decision', prefilterDecision)
    if (agentStatus)         q = q.eq('agent_status', agentStatus)
    if (finalBucket)         q = q.eq('final_bucket', finalBucket)
    if (stage)               q = q.eq('application_stage', stage)
    if (postedFrom)          q = q.gte('posted_at', postedFrom)
    if (postedTo)            q = q.lte('posted_at', postedTo + 'T23:59:59')
    if (addedFrom)           q = q.gte('date_added', addedFrom)
    if (addedTo)             q = q.lte('date_added', addedTo + 'T23:59:59')
    return q
  }

  const [countResult, dataResult, sourcesResult] = await Promise.all([
    applyFilters(
      sb.from('jobs').select('*', { count: 'exact', head: true })
    ),
    applyFilters(
      sb.from('jobs').select(
        'id, source, company_name, job_title, location, listing_link, posted_at, date_added, ' +
        'prefilter_decision, agent_status, final_bucket, latest_ats_score, latest_evaluated_at, ' +
        'prefilter_reasons, disqualifier_flags, jd, application_stage'
      )
    ).order(sort, { ascending: dir === 'asc' }).range(from, to),
    applyFilters(sb.from('jobs').select('source').not('source', 'is', null), { skipSource: true }),
  ])

  if (countResult.error) throw new Error(countResult.error.message)
  if (dataResult.error)  throw new Error(dataResult.error.message)

  const jobRows = (dataResult.data ?? []) as unknown as Record<string, unknown>[]
  const total   = countResult.count ?? 0
  const sources = [...new Set((sourcesResult.data ?? []).map((r: { source: string }) => r.source))].sort() as string[]

  if (jobRows.length === 0) return { jobs: [], total, sources }

  const jobIds = jobRows.map(j => j.id as string)
  const { data: evals, error: e2 } = await sb
    .from('job_evaluations')
    .select(
      'id, job_id, tech_stack_score, seniority_score, domain_score, clearance_score, ' +
      'overall_fit_score, reasoning_summary, top_strengths, top_gaps, ' +
      'missing_required_skills, risk_flags, hard_gate_found'
    )
    .eq('is_latest', true)
    .in('job_id', jobIds)

  if (e2) throw new Error(e2.message)

  type EvalRow = {
    id: string; job_id: string
    tech_stack_score: number | null; seniority_score: number | null
    domain_score: number | null; clearance_score: number | null
    overall_fit_score: number | null; reasoning_summary: string | null
    top_strengths: string[] | null; top_gaps: string[] | null
    missing_required_skills: string[] | null; risk_flags: string[] | null
    hard_gate_found: boolean | null
  }
  const evalMap = new Map(((evals ?? []) as unknown as EvalRow[]).map(e => [e.job_id, e]))

  const jobs: AllJob[] = jobRows.map(job => {
    const ev = evalMap.get(job.id as string) ?? null
    return {
      ...job,
      evaluation_id:           ev?.id ?? null,
      tech_stack_score:        ev?.tech_stack_score ?? null,
      seniority_score:         ev?.seniority_score ?? null,
      domain_score:            ev?.domain_score ?? null,
      clearance_score:         ev?.clearance_score ?? null,
      overall_fit_score:       ev?.overall_fit_score ?? null,
      reasoning_summary:       ev?.reasoning_summary ?? null,
      top_strengths:           ev?.top_strengths ?? null,
      top_gaps:                ev?.top_gaps ?? null,
      missing_required_skills: ev?.missing_required_skills ?? null,
      risk_flags:              ev?.risk_flags ?? null,
      hard_gate_found:         ev?.hard_gate_found ?? null,
    } as AllJob
  })

  return { jobs, total, sources }
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams
  const { jobs, total, sources } = await fetchJobsPage(sp)
  const { page, pageSize, sort, dir, filters } = parseJobsParams(sp)

  return (
    <>
      <PageHeader
        title="All Jobs"
        description="Every posting in the pipeline with full filter controls."
      />
      <JobsTable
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
