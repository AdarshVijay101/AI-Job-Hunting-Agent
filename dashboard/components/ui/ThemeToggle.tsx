'use client'

import { useState, useEffect } from 'react'

export function ThemeToggle({ iconOnly = false }: { iconOnly?: boolean }) {
  const [isDark, setIsDark] = useState(true)

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'))
  }, [])

  function toggle() {
    const next = !isDark
    setIsDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
  }

  if (iconOnly) {
    return (
      <button
        onClick={toggle}
        aria-label="Toggle dark mode"
        title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="flex items-center justify-center py-2 rounded-md hover:bg-gray-100 dark:hover:bg-zinc-800/50 transition-colors"
      >
        <div className={`relative h-5 w-9 rounded-full transition-colors duration-200 ${isDark ? 'bg-indigo-600' : 'bg-gray-300'}`}>
          <div className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${isDark ? 'translate-x-4' : 'translate-x-0'}`} />
        </div>
      </button>
    )
  }

  return (
    <button
      role="switch"
      aria-checked={isDark}
      onClick={toggle}
      aria-label="Toggle dark mode"
      className="flex items-center justify-between w-full px-3 py-2 rounded-md hover:bg-gray-100 dark:hover:bg-zinc-800/50 transition-colors"
    >
      <span className="text-sm text-zinc-600 dark:text-zinc-400">Dark mode</span>
      <div className={`relative h-5 w-9 rounded-full transition-colors duration-200 ${isDark ? 'bg-indigo-600' : 'bg-gray-300'}`}>
        <div className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${isDark ? 'translate-x-4' : 'translate-x-0'}`} />
      </div>
    </button>
  )
}
