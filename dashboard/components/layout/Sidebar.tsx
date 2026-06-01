'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Briefcase,
  CheckCircle,
  ClipboardList,
  Clock,
  Filter,
  TrendingUp,
} from 'lucide-react'
import { isActiveRoute } from '@/lib/utils/nav'

const NAV_ITEMS = [
  { href: '/funnel',      label: 'Pipeline Funnel', icon: Filter        },
  { href: '/approved',    label: 'Approved Jobs',   icon: CheckCircle   },
  { href: '/jobs',        label: 'All Jobs',         icon: Briefcase     },
  { href: '/runs',        label: 'Run History',      icon: Clock         },
  { href: '/ats-summary', label: 'ATS Summary',      icon: ClipboardList },
  { href: '/analytics',   label: 'Analytics',        icon: TrendingUp    },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="w-56 shrink-0 flex flex-col bg-zinc-900 border-r border-zinc-800">
      {/* Brand */}
      <div className="px-4 py-5 border-b border-zinc-800">
        <p className="text-sm font-semibold text-zinc-100">Job Harvest Agent</p>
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
                  ? 'bg-zinc-800 text-zinc-100 font-medium'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50'
              }`}
            >
              <Icon size={16} />
              {label}
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}
