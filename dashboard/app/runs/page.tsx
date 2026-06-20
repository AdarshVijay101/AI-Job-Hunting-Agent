export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { RunsTable } from '@/components/runs/RunsTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import type { AgentRun } from '@/lib/utils/runs'

async function fetchRuns(): Promise<AgentRun[]> {
  const sb = await getSupabaseClient()
  const { data, error } = await sb
    .from('pipeline_runs')
    .select('id, run_type, model_name, status, input_count, evaluated_count, qualified_count, ambiguous_count, disqualified_count, error_count, error_message, started_at, completed_at')
    .order('started_at', { ascending: false })

  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as AgentRun[]
}

export default async function RunsPage() {
  const runs = await fetchRuns()

  return (
    <>
      <PageHeader
        title="Run History"
        description="Agent evaluation runs with per-run counts and duration."
      />
      <RunsTable runs={runs} />
    </>
  )
}
