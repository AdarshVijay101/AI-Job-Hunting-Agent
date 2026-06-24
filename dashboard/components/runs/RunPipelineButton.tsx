'use client'

import { useState } from 'react'
import { Play, Loader2, CheckCircle } from 'lucide-react'

type RunState = 'idle' | 'starting' | 'started' | 'error'

export function RunPipelineButton() {
  const [state, setState] = useState<RunState>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  async function handleRun() {
    setState('starting')
    setErrorMsg(null)

    try {
      const res = await fetch('/api/pipeline/run', { method: 'POST' })
      const body = await res.json().catch(() => ({}))

      if (!res.ok) {
        setErrorMsg((body as { error?: string }).error ?? 'Failed to trigger run')
        setState('error')
        return
      }

      setState('started')
      setTimeout(() => setState('idle'), 4000)
    } catch {
      setErrorMsg('Request failed — check your connection')
      setState('error')
    }
  }

  const isStarting = state === 'starting'
  const isStarted = state === 'started'

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button
        onClick={handleRun}
        disabled={isStarting || isStarted}
        className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed ${
          isStarted
            ? 'bg-green-600 text-white'
            : 'bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-400'
        }`}
      >
        {isStarting ? (
          <><Loader2 size={14} className="animate-spin" />Starting…</>
        ) : isStarted ? (
          <><CheckCircle size={14} />Started</>
        ) : (
          <><Play size={14} />Run Pipeline</>
        )}
      </button>
      {state === 'error' && errorMsg && (
        <p className="text-xs text-red-500 max-w-[220px] text-right">{errorMsg}</p>
      )}
    </div>
  )
}
