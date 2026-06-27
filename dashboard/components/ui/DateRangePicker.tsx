'use client'

import { useState, useRef, useEffect } from 'react'
import { DayPicker, type DateRange } from 'react-day-picker'
import 'react-day-picker/style.css'
import { Calendar } from 'lucide-react'

interface Props {
  label: string
  from: string | undefined
  to: string | undefined
  onChange: (from: string | undefined, to: string | undefined) => void
}

function toDate(s: string | undefined): Date | undefined {
  if (!s) return undefined
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function toStr(d: Date | undefined): string | undefined {
  if (!d) return undefined
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fmtDisplay(s: string): string {
  const [, m, d] = s.split('-')
  return `${m}/${d}`
}

export function DateRangePicker({ label, from, to, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  const selected: DateRange = { from: toDate(from), to: toDate(to) }
  const hasValue = !!(from || to)

  const displayText = hasValue
    ? [from && fmtDisplay(from), to && fmtDisplay(to)].filter(Boolean).join(' to ')
    : label

  function handleSelect(range: DateRange | undefined) {
    onChange(toStr(range?.from), toStr(range?.to))
    if (range?.from && range?.to) setOpen(false)
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 h-7 rounded border px-2 text-xs transition-colors ${
          hasValue
            ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:border-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300'
            : 'border-gray-300 bg-white text-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
        }`}
      >
        <Calendar size={11} />
        <span>{displayText}</span>
        {hasValue && (
          <span
            role="button"
            onClick={e => { e.stopPropagation(); onChange(undefined, undefined) }}
            className="ml-0.5 leading-none cursor-pointer text-indigo-500 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-white"
          >
            ×
          </span>
        )}
      </button>

      {open && (
        <div className="rdp-themed absolute top-9 left-0 z-50 rounded-lg border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3 shadow-xl">
          <DayPicker
            mode="range"
            selected={selected}
            onSelect={handleSelect}
            navLayout="around"
          />
        </div>
      )}
    </div>
  )
}
