'use client'

import { useState, useEffect } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid, Cell,
} from 'recharts'
import { formatScore } from '@/lib/utils/transforms'
import type {
  AnalyticsOverview, DayCount, FunnelStage, PrefilterReason,
  ScoreBucket, DimensionAvg, SkillCount, CompanyCount, HardGatedCompany,
} from '@/lib/utils/analytics'

interface Props {
  overview:           AnalyticsOverview | null
  perDay:             DayCount[]
  funnelStages:       FunnelStage[]
  prefilterReasons:   PrefilterReason[]
  scoreDist:          ScoreBucket[]
  dimAvgs:            DimensionAvg[]
  missingSkills:      SkillCount[]
  topCompanies:       CompanyCount[]
  hardGatedCompanies: HardGatedCompany[]
}

function useIsDark() {
  const [dark, setDark] = useState(true)
  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'))
    const obs = new MutationObserver(() =>
      setDark(document.documentElement.classList.contains('dark'))
    )
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}

// ── Shared primitives ─────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
      {children}
    </section>
  )
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 ${className}`}>
      {children}
    </div>
  )
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>}
    </Card>
  )
}

function HorizontalBars({ data, emptyText }: {
  data: { label: string; count: number }[]
  emptyText: string
}) {
  if (data.length === 0) return <p className="text-xs text-zinc-500">{emptyText}</p>
  const max = data[0].count
  return (
    <div className="space-y-3">
      {data.map((item, i) => (
        <div key={i}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-zinc-700 dark:text-zinc-300">{item.label}</span>
            <span className="tabular-nums text-zinc-500">{item.count}</span>
          </div>
          <div className="h-1.5 rounded-full bg-gray-200 dark:bg-zinc-800">
            <div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${(item.count / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Section 1: Overview ───────────────────────────────────────────────────────

function OverviewSection({ overview }: { overview: AnalyticsOverview | null }) {
  if (!overview) return null
  const passRate = overview.total === 0
    ? 0
    : Math.round((overview.pass_count / overview.total) * 100)
  return (
    <Section title="Overview">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Total Fetched"   value={overview.total} />
        <StatCard label="Pass Rate"       value={`${passRate}%`} />
        <StatCard label="Agent Evaluated" value={overview.evaluated_count} />
        <StatCard label="Qualified"       value={overview.qualified_count} />
        <StatCard label="Ambiguous"       value={overview.ambiguous_count} />
        <StatCard label="Avg ATS Score"   value={overview.avg_ats_score != null ? formatScore(overview.avg_ats_score) : '—'} />
      </div>
    </Section>
  )
}

// ── Section 2: Funnel ─────────────────────────────────────────────────────────

function FunnelSection({ perDay, funnelStages, prefilterReasons }: {
  perDay: DayCount[]
  funnelStages: FunnelStage[]
  prefilterReasons: PrefilterReason[]
}) {
  const isDark = useIsDark()

  const tooltipStyle = {
    contentStyle: {
      background: isDark ? '#18181b' : '#ffffff',
      border: `1px solid ${isDark ? '#3f3f46' : '#e5e7eb'}`,
      borderRadius: 6,
    },
    labelStyle: { color: isDark ? '#e4e4e7' : '#18181b', fontSize: 12 },
    itemStyle: { fontSize: 12 },
  }

  const axisColor  = isDark ? '#71717a' : '#9ca3af'
  const gridColor  = isDark ? '#27272a' : '#f3f4f6'
  const yAxisColor = isDark ? '#a1a1aa' : '#71717a'

  return (
    <Section title="Funnel">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <p className="mb-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">Conversion by Stage</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={funnelStages} layout="vertical" margin={{ left: 8, right: 40, top: 4, bottom: 4 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="stage" width={130} tick={{ fill: yAxisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} formatter={(v, _n, p) => [`${v as number} (${(p.payload as { pct: number }).pct}%)`, 'Jobs']} />
              <Bar dataKey="count" fill="#6366f1" radius={[0, 4, 4, 0]}>
                {funnelStages.map((_, i) => <Cell key={i} fill={['#6366f1','#818cf8','#a5b4fc','#c7d2fe'][i]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <p className="mb-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">Jobs Added per Day</p>
          {perDay.length === 0 ? (
            <p className="text-xs text-zinc-500">No data yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={perDay} margin={{ left: 4, right: 12, top: 4, bottom: 4 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip {...tooltipStyle} />
                <Line type="monotone" dataKey="count" stroke="#6366f1" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card>
          <p className="mb-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">Pre-filter Discard Reasons</p>
          <HorizontalBars
            data={prefilterReasons.map(r => ({ label: r.label, count: r.count }))}
            emptyText="No discards yet."
          />
        </Card>
      </div>
    </Section>
  )
}

// ── Section 3: Scoring ────────────────────────────────────────────────────────

function ScoringSection({ scoreDist, dimAvgs }: { scoreDist: ScoreBucket[]; dimAvgs: DimensionAvg[] }) {
  const isDark = useIsDark()

  const tooltipStyle = {
    contentStyle: {
      background: isDark ? '#18181b' : '#ffffff',
      border: `1px solid ${isDark ? '#3f3f46' : '#e5e7eb'}`,
      borderRadius: 6,
    },
    labelStyle: { color: isDark ? '#e4e4e7' : '#18181b', fontSize: 12 },
    itemStyle: { fontSize: 12 },
  }

  const axisColor  = isDark ? '#71717a' : '#9ca3af'
  const yAxisColor = isDark ? '#a1a1aa' : '#71717a'
  const dimData    = dimAvgs.map(d => ({ dimension: d.dimension, avg: d.avg ?? 0 }))

  return (
    <Section title="Scoring">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <p className="mb-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">ATS Score Distribution</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={scoreDist} margin={{ left: 4, right: 12, top: 4, bottom: 4 }}>
              <XAxis dataKey="range" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} width={28} />
              <Tooltip {...tooltipStyle} />
              <Bar dataKey="qualified"    stackId="a" fill="#22c55e" />
              <Bar dataKey="ambiguous"    stackId="a" fill="#f59e0b" />
              <Bar dataKey="disqualified" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <p className="mb-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">Dimension Averages</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={dimData} layout="vertical" margin={{ left: 8, right: 40, top: 4, bottom: 4 }}>
              <XAxis type="number" domain={[0, 100]} hide />
              <YAxis type="category" dataKey="dimension" width={90} tick={{ fill: yAxisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} formatter={(v) => [formatScore(v as number), 'Avg']} />
              <Bar dataKey="avg" fill="#6366f1" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </Section>
  )
}

// ── Section 4: Discovery ──────────────────────────────────────────────────────

function DiscoverySection({ missingSkills, topCompanies, hardGatedCompanies }: {
  missingSkills:    SkillCount[]
  topCompanies:     CompanyCount[]
  hardGatedCompanies: HardGatedCompany[]
}) {
  return (
    <Section title="Discovery">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <p className="mb-4 text-xs font-medium text-zinc-500 dark:text-zinc-400">Top Missing Skills</p>
          <HorizontalBars data={missingSkills.map(s => ({ label: s.skill, count: s.count }))} emptyText="No evaluation data yet." />
        </Card>
        <Card>
          <p className="mb-4 text-xs font-medium text-zinc-500 dark:text-zinc-400">Top Qualified Companies</p>
          <HorizontalBars data={topCompanies.map(c => ({ label: c.company, count: c.count }))} emptyText="No qualified jobs yet." />
        </Card>
        <Card className="lg:col-span-2">
          <p className="mb-4 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Companies Blocked by Hard Gate
            <span className="ml-1.5 font-normal text-zinc-400 dark:text-zinc-600">(LLM-evaluated — sponsorship, clearance, ITAR)</span>
          </p>
          {hardGatedCompanies.length === 0 ? (
            <p className="text-xs text-zinc-500">No hard-gate rejections yet.</p>
          ) : (
            <div className="space-y-2">
              {hardGatedCompanies.map((c, i) => (
                <div key={i} className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">{c.company}</span>
                    {c.top_phrase && (
                      <p className="mt-0.5 text-xs text-zinc-400 dark:text-zinc-500 truncate" title={c.top_phrase}>
                        {c.top_phrase}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 tabular-nums text-xs text-zinc-500">{c.count} {c.count === 1 ? 'job' : 'jobs'}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </Section>
  )
}

// ── Root ──────────────────────────────────────────────────────────────────────

export function AnalyticsSections({ overview, perDay, funnelStages, prefilterReasons, scoreDist, dimAvgs, missingSkills, topCompanies, hardGatedCompanies }: Props) {
  return (
    <div className="space-y-10">
      <OverviewSection overview={overview} />
      <FunnelSection   perDay={perDay} funnelStages={funnelStages} prefilterReasons={prefilterReasons} />
      <ScoringSection  scoreDist={scoreDist} dimAvgs={dimAvgs} />
      <DiscoverySection missingSkills={missingSkills} topCompanies={topCompanies} hardGatedCompanies={hardGatedCompanies} />
    </div>
  )
}
