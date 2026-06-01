export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { AtsSummaryTable } from '@/components/ats-summary/AtsSummaryTable'
import { getSupabaseClient } from '@/lib/supabase/server'
import type { AtsSummaryRow } from '@/lib/utils/ats-summary'

async function fetchAtsSummary(): Promise<AtsSummaryRow[]> {
  const sb = getSupabaseClient()
  const { data, error } = await sb.from('v_ats_evaluation_summary').select('*')
  if (error) throw new Error(error.message)
  return (data ?? []) as AtsSummaryRow[]
}

export default async function AtsSummaryPage() {
  const rows = await fetchAtsSummary()

  return (
    <>
      <PageHeader
        title="ATS Summary"
        description="Per-evaluation proof counts — matched, missing, and hard gate results."
      />
      <AtsSummaryTable rows={rows} />
    </>
  )
}
