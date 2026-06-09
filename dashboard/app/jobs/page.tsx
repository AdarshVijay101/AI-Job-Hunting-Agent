export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { JobsTable } from '@/components/jobs/JobsTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import type { AllJob } from '@/lib/utils/jobs'

async function fetchAllJobs(): Promise<AllJob[]> {
  const sb = getSupabaseClient()

  const [{ data: jobs, error: e1 }, { data: evals, error: e2 }] = await Promise.all([
    sb
      .from('jobs')
      .select(
        'id, source, company_name, job_title, location, listing_link, posted_at, date_added, ' +
        'prefilter_decision, agent_status, final_bucket, latest_ats_score, latest_evaluated_at, ' +
        'prefilter_reasons, disqualifier_flags, jd'
      )
      .order('date_added', { ascending: false }),
    sb
      .from('job_evaluations')
      .select(
        'id, job_id, tech_stack_score, seniority_score, domain_score, clearance_score, ' +
        'overall_fit_score, reasoning_summary, top_strengths, top_gaps, ' +
        'missing_required_skills, risk_flags, hard_gate_found'
      )
      .eq('is_latest', true),
  ])

  if (e1) throw new Error(e1.message)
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

  return ((jobs ?? []) as unknown as Record<string, unknown>[]).map(job => {
    const ev = evalMap.get(job.id as string) ?? null
    return {
      ...job,
      evaluation_id:         ev?.id ?? null,
      tech_stack_score:      ev?.tech_stack_score ?? null,
      seniority_score:       ev?.seniority_score ?? null,
      domain_score:          ev?.domain_score ?? null,
      clearance_score:       ev?.clearance_score ?? null,
      overall_fit_score:     ev?.overall_fit_score ?? null,
      reasoning_summary:     ev?.reasoning_summary ?? null,
      top_strengths:         ev?.top_strengths ?? null,
      top_gaps:              ev?.top_gaps ?? null,
      missing_required_skills: ev?.missing_required_skills ?? null,
      risk_flags:            ev?.risk_flags ?? null,
      hard_gate_found:       ev?.hard_gate_found ?? null,
    }
  }) as AllJob[]
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const jobs = await fetchAllJobs()
  const sources = [...new Set(jobs.map(j => j.source).filter(Boolean))].sort() as string[]
  const p = await searchParams
  const sp = (k: string) => (Array.isArray(p[k]) ? p[k][0] : p[k]) as string | undefined

  const initialFilters: import('@/lib/utils/jobs').AllJobFilters = {
    company:           sp('company'),
    source:            sp('source'),
    prefilterDecision: sp('prefilter'),
    agentStatus:       sp('agent'),
    finalBucket:       sp('bucket'),
    postedFrom:        sp('posted_from'),
    postedTo:          sp('posted_to'),
    addedFrom:         sp('added_from'),
    addedTo:           sp('added_to'),
  }

  return (
    <>
      <PageHeader
        title="All Jobs"
        description="Every posting in the pipeline with full filter controls."
      />
      <JobsTable jobs={jobs} sources={sources} initialFilters={initialFilters} />
    </>
  )
}
