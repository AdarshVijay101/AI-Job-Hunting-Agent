const STYLES: Record<string, string> = {
  // final_bucket
  QUALIFIED:    'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400',
  AMBIGUOUS:    'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  DISQUALIFIED: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
  // prefilter_decision
  pass:         'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400',
  ambiguous:    'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  discard:      'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
  not_run:      'bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400',
  // agent_status
  pending:      'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  in_progress:  'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  evaluated:    'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400',
  skipped:      'bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400',
  not_ready:    'bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400',
  error:        'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
  // agent_run status
  started:      'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  completed:    'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400',
  failed:       'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
}

const FALLBACK = 'bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400'

export function getStatusStyle(value: string | null | undefined): string {
  if (!value) return FALLBACK
  return STYLES[value] ?? FALLBACK
}

const STAGE_STYLES: Record<string, string> = {
  saved:        'bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400',
  applied:      'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  interviewing: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  offered:      'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400',
  rejected:     'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
  withdrawn:    'bg-gray-200 text-gray-600 dark:bg-zinc-700 dark:text-zinc-300',
  not_applied:  'bg-gray-200 text-gray-600 dark:bg-zinc-700 dark:text-zinc-300',
}

export function getStageStyle(value: string | null | undefined): string {
  if (!value) return FALLBACK
  return STAGE_STYLES[value] ?? FALLBACK
}

export const STAGE_OPTIONS = [
  'saved', 'applied', 'interviewing', 'offered', 'rejected', 'withdrawn', 'not_applied',
] as const

export type ApplicationStage = typeof STAGE_OPTIONS[number]
