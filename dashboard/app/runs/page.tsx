export const dynamic = 'force-dynamic'

import { RunsTable } from '@/components/runs/RunsTable'
import { RunPipelineButton } from '@/components/runs/RunPipelineButton'
import { RunsAutoRefresh } from '@/components/runs/RunsAutoRefresh'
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
      <RunsAutoRefresh />
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Run History</h1>
          <p className="text-sm text-zinc-500 mt-1">Agent evaluation runs with per-run counts and duration.</p>
        </div>
        <RunPipelineButton />
      </div>
      <RunsTable runs={runs} />
    </>
  )
}
