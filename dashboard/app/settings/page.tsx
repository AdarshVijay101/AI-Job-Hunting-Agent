import { getSupabaseClient } from '@/lib/supabase/server'
import { SettingsPage } from '@/components/settings/SettingsPage'

export const dynamic = 'force-dynamic'

async function fetchConfig(key: string): Promise<{ value: Record<string, unknown>; updated_at: string } | null> {
  const sb = await getSupabaseClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return null
  const { data } = await sb
    .from('pipeline_config')
    .select('value, updated_at')
    .eq('key', key)
    .eq('user_id', user.id)
    .single()
  return data ?? null
}

async function fetchPlatformConfig(key: string): Promise<number | null> {
  try {
    const sb = await getSupabaseClient()
    const { data, error } = await sb
      .from('platform_config')
      .select('value')
      .eq('key', key)
      .maybeSingle()
    if (error) return null
    return data ? Number(data.value) : null
  } catch {
    return null
  }
}

export default async function Page() {
  const [apifyRow, pipelineRow, profileRow, apifyMaxItemsCeiling, maxEvaluationsCeiling, maxConcurrentCeiling] = await Promise.all([
    fetchConfig('apify'),
    fetchConfig('pipeline'),
    fetchConfig('profile'),
    fetchPlatformConfig('apify_max_items_ceiling'),
    fetchPlatformConfig('max_evaluations_ceiling'),
    fetchPlatformConfig('max_concurrent_evaluations_ceiling'),
  ])

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mb-6">Settings</h1>
      <SettingsPage
        apify={apifyRow?.value ?? {}}
        apifyLastSaved={apifyRow?.updated_at ?? null}
        pipeline={pipelineRow?.value ?? {}}
        pipelineLastSaved={pipelineRow?.updated_at ?? null}
        profile={profileRow?.value ?? {}}
        profileLastSaved={profileRow?.updated_at ?? null}
        apifyMaxItemsCeiling={apifyMaxItemsCeiling ?? undefined}
        maxEvaluationsCeiling={maxEvaluationsCeiling ?? undefined}
        maxConcurrentCeiling={maxConcurrentCeiling ?? undefined}
      />
    </div>
  )
}
