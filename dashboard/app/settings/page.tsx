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

export default async function Page() {
  const [apifyRow, pipelineRow, profileRow] = await Promise.all([
    fetchConfig('apify'),
    fetchConfig('pipeline'),
    fetchConfig('profile'),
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
      />
    </div>
  )
}
