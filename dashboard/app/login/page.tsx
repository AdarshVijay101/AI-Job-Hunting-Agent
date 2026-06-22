'use client'

import { useState } from 'react'
import { z } from 'zod'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

type Mode = 'login' | 'forgot'

export default function LoginPage() {
  const [mode, setMode]       = useState<Mode>('login')
  const [email, setEmail]     = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]     = useState<string | null>(null)
  const [sent, setSent]       = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (mode === 'forgot') {
      const parsed = z.string().email().safeParse(email)
      if (!parsed.success) { setError('Enter a valid email address'); return }
      setLoading(true)
      try {
        const supabase = getSupabaseBrowserClient()
        const { error: authError } = await supabase.auth.resetPasswordForEmail(parsed.data, {
          redirectTo: `${window.location.origin}/api/auth/callback?next=/auth/reset-password`,
        })
        if (authError) { setError('Could not send reset email. Try again.'); return }
        setSent(true)
      } catch {
        setError('Something went wrong. Please try again.')
      } finally {
        setLoading(false)
      }
      return
    }

    const parsed = LoginSchema.safeParse({ email, password })
    if (!parsed.success) { setError('Invalid credentials'); return }

    setLoading(true)
    try {
      const supabase = getSupabaseBrowserClient()
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      })
      if (authError) {
        console.error('[login] signInWithPassword error:', authError)
        setError('Invalid credentials')
        return
      }
      window.location.href = '/approved'
    } catch (err) {
      console.error('[login] unexpected error:', err)
      setError('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setSent(false)
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-xl font-semibold text-zinc-100">Job Harvest Agent</h1>
          <p className="text-sm text-zinc-500 mt-1">
            {mode === 'login' ? 'Sign in to continue' : 'Reset your password'}
          </p>
        </div>

        {sent ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-zinc-300">
              Check your inbox — a reset link is on its way to <strong>{email}</strong>.
            </p>
            <button
              onClick={() => switchMode('login')}
              className="text-xs text-zinc-500 hover:text-zinc-300 underline underline-offset-2"
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm text-zinc-400">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-md text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500 text-sm"
                placeholder="you@example.com"
              />
            </div>

            {mode === 'login' && (
              <div className="space-y-2">
                <label htmlFor="password" className="block text-sm text-zinc-400">Password</label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-md text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500 text-sm"
                  placeholder="••••••••"
                />
              </div>
            )}

            {error && <p className="text-sm text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 px-4 bg-zinc-100 hover:bg-white text-zinc-900 text-sm font-medium rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading
                ? (mode === 'login' ? 'Signing in…' : 'Sending…')
                : (mode === 'login' ? 'Sign in' : 'Send reset link')}
            </button>

            <div className="text-center">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-xs text-zinc-500 hover:text-zinc-300 underline underline-offset-2"
                >
                  Forgot password?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-xs text-zinc-500 hover:text-zinc-300 underline underline-offset-2"
                >
                  Back to sign in
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
