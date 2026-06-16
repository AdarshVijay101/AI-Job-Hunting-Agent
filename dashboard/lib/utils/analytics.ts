export interface AnalyticsJob {
  id: string
  company_name: string | null
  date_added: string | null
  prefilter_decision: string
  agent_status: string
  final_bucket: string | null
  latest_ats_score: number | null
  prefilter_reasons: { reason_code: string; reason_text: string }[] | null
}

export interface AnalyticsEval {
  job_id: string
  ats_score: number
  decision: string
  tech_stack_score: number | null
  seniority_score: number | null
  domain_score: number | null
  clearance_score: number | null
  overall_fit_score: number | null
  missing_required_skills: string[] | null
}

// ── Section 1: Overview ───────────────────────────────────────────────────────

export interface OverviewStats {
  total: number
  passRate: number
  evaluatedCount: number
  qualifiedCount: number
  ambiguousCount: number
  avgAtsScore: number | null
}

export function computeOverviewStats(jobs: AnalyticsJob[]): OverviewStats {
  const total = jobs.length
  if (total === 0) return { total: 0, passRate: 0, evaluatedCount: 0, qualifiedCount: 0, ambiguousCount: 0, avgAtsScore: null }

  const passed        = jobs.filter(j => j.prefilter_decision === 'pass' || j.prefilter_decision === 'ambiguous').length
  const evaluatedCount = jobs.filter(j => j.agent_status === 'evaluated').length
  const qualifiedCount = jobs.filter(j => j.final_bucket === 'QUALIFIED').length
  const ambiguousCount = jobs.filter(j => j.final_bucket === 'AMBIGUOUS').length

  const scores = jobs.map(j => j.latest_ats_score).filter((s): s is number => s != null)
  const avgAtsScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null

  return {
    total,
    passRate: Math.round((passed / total) * 100),
    evaluatedCount,
    qualifiedCount,
    ambiguousCount,
    avgAtsScore,
  }
}

// ── Section 2: Jobs per day ───────────────────────────────────────────────────

export interface DayCount {
  date: string
  count: number
}

export function computeJobsPerDay(jobs: AnalyticsJob[]): DayCount[] {
  const counts = new Map<string, number>()
  for (const job of jobs) {
    if (!job.date_added) continue
    const date = job.date_added.slice(0, 10)
    counts.set(date, (counts.get(date) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// ── Section 3a: Score distribution ───────────────────────────────────────────

export interface ScoreBucket {
  range: string
  QUALIFIED: number
  AMBIGUOUS: number
  DISQUALIFIED: number
}

const BUCKETS = [
  { range: '0–19',   min: 0,  max: 19  },
  { range: '20–39',  min: 20, max: 39  },
  { range: '40–59',  min: 40, max: 59  },
  { range: '60–79',  min: 60, max: 79  },
  { range: '80–100', min: 80, max: 100 },
]

export function computeScoreDistribution(evals: AnalyticsEval[]): ScoreBucket[] {
  const result: ScoreBucket[] = BUCKETS.map(b => ({ range: b.range, QUALIFIED: 0, AMBIGUOUS: 0, DISQUALIFIED: 0 }))

  for (const ev of evals) {
    const idx = BUCKETS.findIndex(b => ev.ats_score >= b.min && ev.ats_score <= b.max)
    if (idx === -1) continue
    const decision = ev.decision as keyof Omit<ScoreBucket, 'range'>
    if (decision in result[idx]) result[idx][decision]++
  }

  return result
}

// ── Section 3b: Dimension averages ───────────────────────────────────────────

export interface DimensionAvg {
  dimension: string
  avg: number | null
}

const DIMENSIONS: { label: string; key: keyof AnalyticsEval }[] = [
  { label: 'Tech Stack',  key: 'tech_stack_score' },
  { label: 'Seniority',   key: 'seniority_score' },
  { label: 'Domain',      key: 'domain_score' },
  { label: 'Clearance',   key: 'clearance_score' },
  { label: 'Overall Fit', key: 'overall_fit_score' },
]

export function computeDimensionAverages(evals: AnalyticsEval[]): DimensionAvg[] {
  return DIMENSIONS.map(({ label, key }) => {
    const vals = evals.map(e => e[key] as number | null).filter((v): v is number => v != null)
    const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
    return { dimension: label, avg }
  })
}

// ── Section 4a: Top missing skills ────────────────────────────────────────────

export interface SkillCount {
  skill: string
  count: number
}

export function computeTopMissingSkills(evals: AnalyticsEval[], topN: number): SkillCount[] {
  const counts = new Map<string, number>()
  for (const ev of evals) {
    if (!ev.missing_required_skills) continue
    for (const skill of ev.missing_required_skills) {
      counts.set(skill, (counts.get(skill) ?? 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .map(([skill, count]) => ({ skill, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, topN)
}

// ── Section 4b: Top qualified companies ──────────────────────────────────────

export interface CompanyCount {
  company: string
  count: number
}

export function computeTopCompanies(jobs: AnalyticsJob[], topN: number): CompanyCount[] {
  const counts = new Map<string, number>()
  for (const job of jobs) {
    if (job.final_bucket !== 'QUALIFIED' || !job.company_name) continue
    counts.set(job.company_name, (counts.get(job.company_name) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([company, count]) => ({ company, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, topN)
}
