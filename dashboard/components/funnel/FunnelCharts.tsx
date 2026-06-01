'use client'

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from 'recharts'
import type { FunnelStage, BreakdownItem } from '@/lib/utils/funnel'

interface Props {
  stages: FunnelStage[]
  breakdown: BreakdownItem[]
}

const STAGE_COLORS = ['#6366f1', '#818cf8', '#a5b4fc', '#c7d2fe']

function FunnelBar({ stages }: { stages: FunnelStage[] }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="mb-4 text-sm font-medium text-zinc-400">Conversion Funnel</h2>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={stages} layout="vertical" margin={{ left: 8, right: 48, top: 4, bottom: 4 }}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="stage"
            width={130}
            tick={{ fill: '#a1a1aa', fontSize: 13 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            contentStyle={{ backgroundColor: '#18181b', border: '1px solid #3f3f46', borderRadius: 6 }}
            labelStyle={{ color: '#e4e4e7', fontSize: 13 }}
            itemStyle={{ color: '#e4e4e7', fontSize: 13 }}
            formatter={(value, _name, props) => [
              `${value as number} (${(props.payload as FunnelStage).pct}%)`,
              'Jobs',
            ]}
          />
          <Bar dataKey="count" radius={[0, 4, 4, 0]}>
            {stages.map((_, i) => (
              <Cell key={i} fill={STAGE_COLORS[i % STAGE_COLORS.length]} />
            ))}
            <LabelList
              dataKey="pct"
              position="right"
              formatter={(v: unknown) => `${v as number}%`}
              style={{ fill: '#a1a1aa', fontSize: 12 }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function BreakdownTable({ breakdown }: { breakdown: BreakdownItem[] }) {
  if (breakdown.length === 0) {
    return (
      <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="mb-4 text-sm font-medium text-zinc-400">Pre-filter Discard Reasons</h2>
        <p className="text-sm text-zinc-500">No discards yet.</p>
      </div>
    )
  }

  const max = breakdown[0].count

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="mb-4 text-sm font-medium text-zinc-400">Pre-filter Discard Reasons</h2>
      <div className="space-y-3">
        {breakdown.map(item => (
          <div key={item.code}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-300">{item.label}</span>
              <span className="tabular-nums text-zinc-500">{item.count}</span>
            </div>
            <div className="h-1.5 rounded-full bg-zinc-800">
              <div
                className="h-1.5 rounded-full bg-indigo-500"
                style={{ width: `${(item.count / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function StatCard({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-100">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>}
    </div>
  )
}

export function FunnelCharts({ stages, breakdown }: Props) {
  const [total, passed, evaluated, qualified] = stages

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Total Fetched"     value={total.count} />
        <StatCard label="Passed Pre-filter" value={passed.count}    sub={`${passed.pct}% of total`} />
        <StatCard label="Agent Evaluated"   value={evaluated.count} sub={`${evaluated.pct}% of total`} />
        <StatCard label="Qualified"         value={qualified.count} sub={`${qualified.pct}% of total`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <FunnelBar stages={stages} />
        <BreakdownTable breakdown={breakdown} />
      </div>
    </div>
  )
}
