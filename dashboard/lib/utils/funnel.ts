export interface FunnelStage {
  stage: string
  count: number
  pct: number
}

export interface BreakdownItem {
  code: string
  label: string
  count: number
}

interface Job {
  prefilter_decision: string
  agent_status: string
  final_bucket: string | null
  prefilter_reasons: { reason_code: string; reason_text: string }[] | null
}

const REASON_LABELS: Record<string, string> = {
  SPONSORSHIP_NOT_OFFERED: 'Sponsorship not offered',
  ITAR_RESTRICTION: 'ITAR / export control',
  ACTIVE_CLEARANCE_REQUIRED: 'Active clearance required',
  IMPLICIT_DISQUALIFIER: 'Implicit disqualifier',
  LOW_FIT_SCORE: 'Low fit score',
  DUPLICATE_POSTING: 'Duplicate posting',
}

export function computeFunnelStages(jobs: Job[]): FunnelStage[] {
  const total = jobs.length
  const passed = jobs.filter(j => j.prefilter_decision === 'pass' || j.prefilter_decision === 'ambiguous').length
  const evaluated = jobs.filter(j => j.agent_status === 'evaluated').length
  const qualified = jobs.filter(j => j.final_bucket === 'QUALIFIED').length

  const pct = (n: number) => total === 0 ? 0 : Math.round((n / total) * 100)

  return [
    { stage: 'Total Fetched',       count: total,     pct: total === 0 ? 0 : 100 },
    { stage: 'Passed Pre-filter',   count: passed,    pct: pct(passed) },
    { stage: 'Agent Evaluated',     count: evaluated, pct: pct(evaluated) },
    { stage: 'Qualified',           count: qualified, pct: pct(qualified) },
  ]
}

export function computePrefilterBreakdown(jobs: Job[]): BreakdownItem[] {
  const counts = new Map<string, number>()

  for (const job of jobs) {
    if (!job.prefilter_reasons) continue
    for (const r of job.prefilter_reasons) {
      counts.set(r.reason_code, (counts.get(r.reason_code) ?? 0) + 1)
    }
  }

  return Array.from(counts.entries())
    .map(([code, count]) => ({ code, label: REASON_LABELS[code] ?? code, count }))
    .sort((a, b) => b.count - a.count)
}
