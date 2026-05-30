export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { FunnelCharts } from '@/components/funnel/FunnelCharts'
import { getSupabaseClient } from '@/lib/supabase/server'
import { computeFunnelStages, computePrefilterBreakdown } from '@/lib/utils/funnel'

async function fetchJobs() {
  const sb = getSupabaseClient()
  const { data, error } = await sb
    .from('jobs')
    .select('prefilter_decision, agent_status, final_bucket, prefilter_reasons')

  if (error) throw new Error(error.message)
  return data ?? []
}

export default async function FunnelPage() {
  const jobs = await fetchJobs()
  const stages = computeFunnelStages(jobs)
  const breakdown = computePrefilterBreakdown(jobs)

  return (
    <>
      <PageHeader
        title="Pipeline Funnel"
        description="Jobs at each stage from fetch through qualification."
      />
      <FunnelCharts stages={stages} breakdown={breakdown} />
    </>
  )
}
