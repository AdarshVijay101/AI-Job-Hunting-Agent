import { getStatusStyle } from '@/lib/ui/status-styles'

interface BadgeProps {
  value: string | null | undefined
  label?: string
}

export function Badge({ value, label }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusStyle(value)}`}
    >
      {label ?? value ?? '—'}
    </span>
  )
}
