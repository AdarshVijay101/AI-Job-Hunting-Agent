'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Briefcase,
  CheckCircle,
  ClipboardList,
  Clock,
  FileText,
  LogOut,
  TrendingUp,
  Trash2,
  Settings,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { isActiveRoute } from '@/lib/utils/nav'
import { ThemeToggle } from '@/components/ui/ThemeToggle'

const NAV_ITEMS = [
  { href: '/approved',    label: 'Approved Jobs', icon: CheckCircle   },
  { href: '/jobs',        label: 'All Jobs',       icon: Briefcase     },
  { href: '/ats-summary', label: 'ATS Summary',    icon: ClipboardList },
  { href: '/runs',        label: 'Run History',    icon: Clock         },
  { href: '/job-profile', label: 'Job Profile Manager', icon: FileText   },
  { href: '/analytics',   label: 'Analytics',      icon: TrendingUp    },
  { href: '/cleanup',     label: 'Cleanup',        icon: Trash2        },
  { href: '/settings',    label: 'Settings',       icon: Settings      },
]

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const [collapsed, setCollapsed] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  async function handleLogout() {
    setLogoutError(null)
    const res = await fetch('/api/auth/logout', { method: 'POST' })
    if (res.status === 429) {
      setLogoutError('Too many requests — please wait 15 minutes before signing out again.')
      return
    }
    router.push('/login')
    router.refresh()
  }

  return (
    <aside className={`shrink-0 flex flex-col bg-white border-r border-gray-200 dark:bg-zinc-900 dark:border-zinc-800 transition-all duration-200 ${collapsed ? 'w-14' : 'w-56'}`}>
      {/* Brand */}
      <div className={`border-b border-gray-200 dark:border-zinc-800 flex items-center ${collapsed ? 'justify-center px-0 py-5' : 'px-4 py-5'}`}>
        {collapsed ? (
          <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">JH</span>
        ) : (
          <div>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Job Harvest Agent</p>
            <p className="text-xs text-zinc-500 mt-0.5">Pipeline dashboard</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-3 space-y-0.5">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActiveRoute(pathname, href)
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={`flex items-center gap-3 rounded-md text-sm transition-colors ${collapsed ? 'justify-center px-0 py-2' : 'px-3 py-2'} ${
                active
                  ? 'bg-gray-100 text-zinc-900 font-medium dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 hover:bg-gray-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800/50'
              }`}
            >
              <Icon size={16} className="shrink-0" />
              {!collapsed && label}
            </Link>
          )
        })}
      </nav>

      {/* Bottom: theme toggle + logout + collapse button */}
      <div className={`border-t border-gray-200 dark:border-zinc-800 pt-3 pb-3 px-2 flex flex-col gap-1`}>
        {logoutError && !collapsed && (
          <p className="px-3 py-2 text-xs text-red-400 leading-snug">{logoutError}</p>
        )}
        <ThemeToggle iconOnly={collapsed} />
        <button
          onClick={handleLogout}
          className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs text-zinc-500 hover:text-red-400 hover:bg-gray-100 dark:hover:bg-zinc-800/50 transition-colors ${collapsed ? 'justify-center px-0' : ''}`}
          title="Sign out"
        >
          <LogOut size={14} />
          {!collapsed && <span>Sign out</span>}
        </button>
        <button
          onClick={() => setCollapsed(c => !c)}
          className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs text-zinc-500 hover:text-zinc-700 hover:bg-gray-100 dark:hover:text-zinc-300 dark:hover:bg-zinc-800/50 transition-colors ${collapsed ? 'justify-center px-0' : ''}`}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={14} /> : <><ChevronLeft size={14} /><span>Collapse</span></>}
        </button>
      </div>
    </aside>
  )
}
