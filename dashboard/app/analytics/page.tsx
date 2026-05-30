export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { AnalyticsSections } from '@/components/analytics/AnalyticsSections'
import { getSupabaseClient } from '@/lib/supabase/server'
import type { AnalyticsJob, AnalyticsEval } from '@/lib/utils/analytics'

async function fetchAnalyticsData(): Promise<{ jobs: AnalyticsJob[]; evals: AnalyticsEval[] }> {
  const sb = getSupabaseClient()

  const [{ data: jobs, error: e1 }, { data: evals, error: e2 }] = await Promise.all([
    sb.from('jobs').select(
      'id, company_name, date_added, prefilter_decision, agent_status, final_bucket, latest_ats_score'
    ),
    sb.from('job_evaluations').select(
      'job_id, ats_score, decision, tech_stack_score, seniority_score, domain_score, clearance_score, overall_fit_score, missing_required_skills'
    ).eq('is_latest', true),
  ])

  if (e1) throw new Error(e1.message)
  if (e2) throw new Error(e2.message)

  return {
    jobs:  (jobs  ?? []) as unknown as AnalyticsJob[],
    evals: (evals ?? []) as unknown as AnalyticsEval[],
  }
}

export default async function AnalyticsPage() {
  const { jobs, evals } = await fetchAnalyticsData()

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Funnel conversion, score distribution, missing skills, and top companies."
      />
      <AnalyticsSections jobs={jobs} evals={evals} />
    </>
  )
}
