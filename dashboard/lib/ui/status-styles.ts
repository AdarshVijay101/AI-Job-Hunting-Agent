const STYLES: Record<string, string> = {
  // final_bucket
  QUALIFIED:    'bg-green-950 text-green-400',
  AMBIGUOUS:    'bg-amber-950 text-amber-400',
  DISQUALIFIED: 'bg-red-950 text-red-400',
  // prefilter_decision
  pass:         'bg-green-950 text-green-400',
  ambiguous:    'bg-amber-950 text-amber-400',
  discard:      'bg-red-950 text-red-400',
  not_run:      'bg-zinc-800 text-zinc-400',
  // agent_status
  pending:      'bg-blue-950 text-blue-400',
  in_progress:  'bg-amber-950 text-amber-400',
  evaluated:    'bg-green-950 text-green-400',
  skipped:      'bg-zinc-800 text-zinc-400',
  not_ready:    'bg-zinc-800 text-zinc-400',
  error:        'bg-red-950 text-red-400',
  // agent_run status
  started:      'bg-blue-950 text-blue-400',
  completed:    'bg-green-950 text-green-400',
  failed:       'bg-red-950 text-red-400',
}

const FALLBACK = 'bg-zinc-800 text-zinc-400'

export function getStatusStyle(value: string | null | undefined): string {
  if (!value) return FALLBACK
  return STYLES[value] ?? FALLBACK
}
