import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'
import { parseJobsParams } from '@/lib/utils/jobs'

function escape(v: string): string {
  return `"${v.replace(/"/g, '""')}"`
}

const CHUNK = 1000

export async function GET(request: NextRequest) {
  const sb = await getSupabaseClient()
  const rawParams: Record<string, string> = {}
  request.nextUrl.searchParams.forEach((v, k) => { rawParams[k] = v })

  const { sort, dir, filters } = parseJobsParams(rawParams)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters(q: any): any {
    const { search, source, prefilterDecision, agentStatus, finalBucket, stage, postedFrom, postedTo, addedFrom, addedTo } = filters
    if (search)            q = q.or(`company_name.ilike.%${search}%,job_title.ilike.%${search}%`)
    if (source)            q = q.eq('source', source)
    if (prefilterDecision) q = q.eq('prefilter_decision', prefilterDecision)
    if (agentStatus)       q = q.eq('agent_status', agentStatus)
    if (finalBucket)       q = q.eq('final_bucket', finalBucket)
    if (stage)             q = q.eq('application_stage', stage)
    if (postedFrom)        q = q.gte('posted_at', postedFrom)
    if (postedTo)          q = q.lte('posted_at', postedTo + 'T23:59:59')
    if (addedFrom)         q = q.gte('date_added', addedFrom)
    if (addedTo)           q = q.lte('date_added', addedTo + 'T23:59:59')
    return q
  }

  // Batch-fetch all matching rows beyond the 1,000-row default limit
  type JobRow = Record<string, unknown>
  const allJobs: JobRow[] = []
  let offset = 0
  while (true) {
    const { data, error } = await applyFilters(
      sb.from('jobs').select(
        'id, source, company_name, job_title, location, listing_link, posted_at, date_added, ' +
        'prefilter_decision, agent_status, final_bucket, latest_ats_score'
      )
    ).order(sort, { ascending: dir === 'asc' }).range(offset, offset + CHUNK - 1)

    if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    if (!data || data.length === 0) break
    allJobs.push(...(data as unknown as JobRow[]))
    if (data.length < CHUNK) break
    offset += CHUNK
  }

  // Fetch evaluations for all job IDs in one query
  type EvalRow = { job_id: string; latest_ats_score: number | null }
  const evalMap = new Map<string, EvalRow>()
  if (allJobs.length > 0) {
    const ids = allJobs.map(j => j.id as string)
    const { data: evals } = await sb
      .from('job_evaluations')
      .select('job_id, tech_stack_score, seniority_score, reasoning_summary')
      .eq('is_latest', true)
      .in('job_id', ids)
    ;(evals ?? []).forEach((e: Record<string, unknown>) => evalMap.set(e.job_id as string, e as unknown as EvalRow))
  }

  const headers = ['Company', 'Role', 'Location', 'Source', 'Pre-filter', 'Agent', 'Bucket', 'Score', 'Posted', 'Date Added', 'Link']
  const rows = allJobs.map(job => [
    escape(String(job.company_name ?? '')),
    escape(String(job.job_title ?? '')),
    escape(String(job.location ?? '')),
    escape(String(job.source ?? '')),
    escape(String(job.prefilter_decision ?? '')),
    escape(String(job.agent_status ?? '')),
    escape(String(job.final_bucket ?? '')),
    escape(String(job.latest_ats_score ?? '')),
    escape(String(job.posted_at ? (job.posted_at as string).slice(0, 10) : '')),
    escape(String(job.date_added ? (job.date_added as string).slice(0, 10) : '')),
    escape(String(job.listing_link ?? '')),
  ].join(','))

  const csv = [headers.map(escape).join(','), ...rows].join('\n')

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="all-jobs.csv"',
    },
  })
}
