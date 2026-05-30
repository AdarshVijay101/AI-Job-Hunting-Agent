export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { JobsTable } from '@/components/jobs/JobsTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import type { AllJob } from '@/lib/utils/jobs'

async function fetchAllJobs(): Promise<AllJob[]> {
  const sb = getSupabaseClient()
  const { data, error } = await sb
    .from('jobs')
    .select(
      'id, source, company_name, job_title, location, listing_link, posted_at, date_added, ' +
      'prefilter_decision, agent_status, final_bucket, latest_ats_score, latest_evaluated_at, ' +
      'prefilter_reasons, disqualifier_flags, jd'
    )
    .order('date_added', { ascending: false })

  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as AllJob[]
}

export default async function JobsPage() {
  const jobs = await fetchAllJobs()
  const sources = [...new Set(jobs.map(j => j.source).filter(Boolean))].sort() as string[]

  return (
    <>
      <PageHeader
        title="All Jobs"
        description="Every posting in the pipeline with full filter controls."
      />
      <JobsTable jobs={jobs} sources={sources} />
    </>
  )
}
