export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { AnalyticsSections } from '@/components/analytics/AnalyticsSections'
import { getSupabaseClient } from '@/lib/supabase/server'
import type {
  AnalyticsOverview, DayCount, FunnelStage, PrefilterReason,
  ScoreBucket, DimensionAvg, SkillCount, CompanyCount, HardGatedCompany,
} from '@/lib/utils/analytics'

async function fetchAnalyticsData() {
  const sb = await getSupabaseClient()

  const [
    { data: overviewRows,       error: e1 },
    { data: perDay,             error: e2 },
    { data: funnelStages,       error: e3 },
    { data: prefilterReasons,   error: e4 },
    { data: scoreDist,          error: e5 },
    { data: dimAvgs,            error: e6 },
    { data: missingSkills,      error: e7 },
    { data: topCompanies,       error: e8 },
    { data: hardGatedCompanies, error: e9 },
  ] = await Promise.all([
    sb.rpc('analytics_overview'),
    sb.rpc('analytics_jobs_per_day'),
    sb.rpc('analytics_funnel_stages'),
    sb.rpc('analytics_prefilter_reasons'),
    sb.rpc('analytics_score_distribution'),
    sb.rpc('analytics_dimension_averages'),
    sb.rpc('analytics_top_missing_skills',      { n: 10 }),
    sb.rpc('analytics_top_companies',           { n: 10 }),
    sb.rpc('analytics_top_hard_gated_companies', { n: 10 }),
  ])

  const err = e1 ?? e2 ?? e3 ?? e4 ?? e5 ?? e6 ?? e7 ?? e8 ?? e9
  if (err) throw new Error(err.message)

  return {
    overview:           ((overviewRows as unknown as AnalyticsOverview[])?.[0] ?? null) as AnalyticsOverview | null,
    perDay:             (perDay             ?? []) as DayCount[],
    funnelStages:       (funnelStages       ?? []) as FunnelStage[],
    prefilterReasons:   (prefilterReasons   ?? []) as PrefilterReason[],
    scoreDist:          (scoreDist          ?? []) as ScoreBucket[],
    dimAvgs:            (dimAvgs            ?? []) as DimensionAvg[],
    missingSkills:      (missingSkills      ?? []) as SkillCount[],
    topCompanies:       (topCompanies       ?? []) as CompanyCount[],
    hardGatedCompanies: (hardGatedCompanies ?? []) as HardGatedCompany[],
  }
}

export default async function AnalyticsPage() {
  const data = await fetchAnalyticsData()

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Funnel conversion, score distribution, missing skills, and top companies."
      />
      <AnalyticsSections {...data} />
    </>
  )
}
