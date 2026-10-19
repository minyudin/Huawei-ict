'use client'
// =============================================================================
// Bottom tab bar for phones (< lg). Five one-thumb destinations; everything else stays in the drawer.
// =============================================================================
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { Cpu, History, LayoutDashboard, Plus, UserRound } from 'lucide-react'

const TABS = [
  { href: '/dashboard', label: '总览', icon: LayoutDashboard },
  { href: '/history', label: '记录', icon: History },
  { href: '/start', label: '开始', icon: Plus, primary: true },
  { href: '/devices', label: '设备', icon: Cpu },
  { href: '/profile', label: '我的', icon: UserRound }
] as const

export default function MobileTabBar() {
  const pathname = usePathname()
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`) || (href === '/history' && pathname.startsWith('/s/'))
  return (
    <nav
      aria-label="底部导航"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-[#FBFAF7]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden"
    >
      {TABS.map((t) => {
        const on = active(t.href)
        const Icon = t.icon
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={clsx('flex h-14 flex-col items-center justify-center gap-1 text-[11px] transition-colors', on ? 'text-ink' : 'text-ink/45')}
          >
            {'primary' in t && t.primary ? (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal text-white">
                <Icon className="h-4 w-4" strokeWidth={2.2} />
              </span>
            ) : (
              <Icon className={clsx('h-[18px] w-[18px]', on && 'text-teal')} strokeWidth={1.75} />
            )}
            <span>{t.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
