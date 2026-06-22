'use client'

import { usePathname } from 'next/navigation'
import { Sidebar } from './Sidebar'

const NO_SIDEBAR_PATHS = ['/login']
const NO_SIDEBAR_PREFIXES = ['/auth/']

export function SidebarWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const showSidebar =
    !NO_SIDEBAR_PATHS.includes(pathname) &&
    !NO_SIDEBAR_PREFIXES.some(p => pathname.startsWith(p))

  if (!showSidebar) return <>{children}</>

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-6">{children}</main>
    </div>
  )
}
