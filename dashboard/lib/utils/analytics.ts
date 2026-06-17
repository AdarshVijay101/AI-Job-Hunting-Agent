// Return-type interfaces for the analytics_* Supabase RPC functions.
// All aggregation happens in Postgres — no raw rows are fetched by the dashboard.

export interface AnalyticsOverview {
  total: number
  pass_count: number
  evaluated_count: number
  qualified_count: number
  ambiguous_count: number
  avg_ats_score: number | null
}

export interface DayCount {
  date: string
  count: number
}

export interface FunnelStage {
  stage: string
  count: number
  pct: number
}

export interface PrefilterReason {
  code: string
  label: string
  count: number
}

export interface ScoreBucket {
  range: string
  qualified: number
  ambiguous: number
  disqualified: number
}

export interface DimensionAvg {
  dimension: string
  avg: number | null
}

export interface SkillCount {
  skill: string
  count: number
}

export interface CompanyCount {
  company: string
  count: number
}

export interface HardGatedCompany {
  company: string
  count: number
  top_phrase: string | null
}
