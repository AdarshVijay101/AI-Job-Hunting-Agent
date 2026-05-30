export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { ApprovedTable } from '@/components/approved/ApprovedTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import type { ApprovedJob } from '@/lib/utils/approved'

async function fetchApprovedJobs(): Promise<ApprovedJob[]> {
  const sb = getSupabaseClient()

  const [{ data: ranked, error: e1 }, { data: jds, error: e2 }] = await Promise.all([
    sb.from('v_openclaw_ranked_jobs').select('*'),
    sb.from('jobs').select('id, jd').in(
      'agent_status', ['evaluated']
    ),
  ])

  if (e1) throw new Error(e1.message)
  if (e2) throw new Error(e2.message)

  const jdMap = new Map((jds ?? []).map(j => [j.id, j.jd as string | null]))

  return (ranked ?? []).map(row => ({
    ...row,
    jd: jdMap.get(row.job_id) ?? null,
  })) as ApprovedJob[]
}

export default async function ApprovedPage() {
  const jobs = await fetchApprovedJobs()
  const sources = [...new Set(jobs.map(j => j.source).filter(Boolean))].sort() as string[]

  return (
    <>
      <PageHeader
        title="Approved Jobs"
        description="Ranked QUALIFIED and AMBIGUOUS postings from the agent."
      />
      <ApprovedTable jobs={jobs} sources={sources} />
    </>
  )
}
