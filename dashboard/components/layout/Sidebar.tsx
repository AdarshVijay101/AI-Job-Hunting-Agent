'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Briefcase,
  CheckCircle,
  ClipboardList,
  Clock,
  FileText,
  TrendingUp,
  Trash2,
  Settings,
} from 'lucide-react'
import { isActiveRoute } from '@/lib/utils/nav'
import { ThemeToggle } from '@/components/ui/ThemeToggle'

const NAV_ITEMS = [
  { href: '/approved',    label: 'Approved Jobs', icon: CheckCircle   },
  { href: '/jobs',        label: 'All Jobs',       icon: Briefcase     },
  { href: '/ats-summary', label: 'ATS Summary',    icon: ClipboardList },
  { href: '/runs',        label: 'Run History',    icon: Clock         },
  { href: '/resumes',     label: 'Resumes',        icon: FileText      },
  { href: '/analytics',   label: 'Analytics',      icon: TrendingUp    },
  { href: '/cleanup',     label: 'Cleanup',         icon: Trash2        },
  { href: '/settings',   label: 'Settings',        icon: Settings      },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="w-56 shrink-0 flex flex-col bg-white border-r border-gray-200 dark:bg-zinc-900 dark:border-zinc-800">
      {/* Brand */}
      <div className="px-4 py-5 border-b border-gray-200 dark:border-zinc-800">
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Job Harvest Agent</p>
        <p className="text-xs text-zinc-500 mt-0.5">Pipeline dashboard</p>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-3 space-y-0.5">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActiveRoute(pathname, href)
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                active
                  ? 'bg-gray-100 text-zinc-900 font-medium dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 hover:bg-gray-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800/50'
              }`}
            >
              <Icon size={16} />
              {label}
            </Link>
          )
        })}
      </nav>

      {/* Theme toggle */}
      <div className="px-2 pb-3 border-t border-gray-200 dark:border-zinc-800 pt-3">
        <ThemeToggle />
      </div>
    </aside>
  )
}
