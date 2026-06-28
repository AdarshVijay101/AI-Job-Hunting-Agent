import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'

const VALID_KEYS = new Set(['apify', 'pipeline', 'profile'])

export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  if (!VALID_KEYS.has(key)) return NextResponse.json({ error: 'Unknown config key' }, { status: 400 })

  const sb = await getSupabaseClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await sb
    .from('pipeline_config')
    .select('value, updated_at')
    .eq('key', key)
    .eq('user_id', user.id)
    .single()
  if (error && error.code !== 'PGRST116') return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return NextResponse.json(data ?? null)
}

export async function PATCH(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  if (!VALID_KEYS.has(key)) return NextResponse.json({ error: 'Unknown config key' }, { status: 400 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'Value must be a JSON object' }, { status: 400 })
  }

  const sb = await getSupabaseClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Merge with existing value so callers can send partial updates
  const { data: existing } = await sb
    .from('pipeline_config')
    .select('value')
    .eq('key', key)
    .eq('user_id', user.id)
    .single()
  if (existing?.value && typeof existing.value === 'object') {
    body = { ...(existing.value as Record<string, unknown>), ...(body as Record<string, unknown>) }
  }

  // Enforce platform ceiling on apify limits before persisting
  if (key === 'apify') {
    const { data: ceilingRow } = await sb
      .from('platform_config')
      .select('value')
      .eq('key', 'apify_max_items_ceiling')
      .maybeSingle()
    if (ceilingRow) {
      const ceiling = Number(ceilingRow.value)
      const apifyBody = body as Record<string, unknown>

      // Clamp base.limit
      const base = apifyBody.base as Record<string, unknown> | undefined
      if (base && typeof base.limit === 'number' && base.limit > ceiling) {
        apifyBody.base = { ...base, limit: ceiling }
      }

      // Clamp per-run limit overrides in the runs array
      if (Array.isArray(apifyBody.runs)) {
        apifyBody.runs = apifyBody.runs.map((run: unknown) => {
          if (run && typeof run === 'object' && !Array.isArray(run)) {
            const r = run as Record<string, unknown>
            if (typeof r.limit === 'number' && r.limit > ceiling) {
              return { ...r, limit: ceiling }
            }
          }
          return run
        })
      }
    }
  }

  // Enforce platform ceilings on pipeline evaluation limits before persisting
  if (key === 'pipeline') {
    const [evalRow, concurrencyRow] = await Promise.all([
      sb.from('platform_config').select('value').eq('key', 'max_evaluations_ceiling').maybeSingle().then(r => r.data),
      sb.from('platform_config').select('value').eq('key', 'max_concurrent_evaluations_ceiling').maybeSingle().then(r => r.data),
    ])
    const pipelineBody = body as Record<string, unknown>
    const llm = { ...((pipelineBody.llm ?? {}) as Record<string, unknown>) }
    if (evalRow) {
      const ceiling = Number(evalRow.value)
      if (typeof llm.max_jobs_per_run === 'number' && llm.max_jobs_per_run > ceiling) {
        llm.max_jobs_per_run = ceiling
      }
    }
    if (concurrencyRow) {
      const ceiling = Number(concurrencyRow.value)
      if (typeof llm.max_concurrent_evaluations === 'number' && llm.max_concurrent_evaluations > ceiling) {
        llm.max_concurrent_evaluations = ceiling
      }
    }
    pipelineBody.llm = llm
  }

  // Upsert: creates the row if this user has no config yet, updates otherwise.
  // Conflict target matches the (user_id, key) primary key.
  const { error } = await sb
    .from('pipeline_config')
    .upsert(
      { user_id: user.id, key, value: body, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,key' }
    )
  if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
