'use client'
// =============================================================================
// Left rail, top to bottom like a console: logo · "开始监测" · every navigation entry (icon + label, role entries
// included) · sessions · user. The current item is darker text with a 2px teal mark.
// From 1024px it can be folded to a 68px icon column (labels appear as hover tips); the drawer below is always full.
// =============================================================================
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import clsx from 'clsx'
import { Activity, BookOpen, Boxes, CircleHelp, Cloud, Cpu, FlaskConical, History, LayoutDashboard, LogOut, PanelLeftClose, PanelLeftOpen, Plus, Search, X, type LucideIcon } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import type { Role } from '@/lib/types'
import SessionList from './SessionList'
import NotificationBell from './NotificationBell'
import { openPalette } from './CommandPalette'
import { Spinner } from './ui'
import { startNav } from './NavPending'
import { QUICK_STEPS, useWorkspace } from './context'

interface Entry {
  href: string
  label: string
  icon: LucideIcon
  roles?: Role[]
}

const ENTRIES: Entry[] = [
  { href: '/dashboard', label: '总览', icon: LayoutDashboard },
  { href: '/history', label: '会话记录', icon: History },
  { href: '/devices', label: '设备', icon: Cpu },
  { href: '/baseline', label: '个人基线', icon: Activity },
  { href: '/knowledge', label: '知识助手', icon: BookOpen },
  { href: '/guide', label: '使用说明', icon: CircleHelp },
  { href: '/research', label: '科研实验', icon: FlaskConical, roles: ['RESEARCHER', 'ADMIN'] },
  { href: '/models', label: '模型管理', icon: Boxes, roles: ['RESEARCHER', 'ADMIN'] },
  { href: '/cloud', label: '云架构与运维', icon: Cloud, roles: ['ADMIN'] }
]

const ROLE_LABEL: Record<string, string> = { USER: '普通用户', RESEARCHER: '科研人员', ADMIN: '管理员' }

/** label shown beside an icon while the rail is folded */
function Tip({ children }: { children: React.ReactNode }) {
  return (
    <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[12px] text-white opacity-0 shadow-[0_4px_14px_rgba(20,20,20,0.12)] transition-opacity group-hover:opacity-100 lg:block">
      {children}
    </span>
  )
}

function NavItem({ entry, active, folded, onClick }: { entry: Entry; active: boolean; folded: boolean; onClick?: () => void }) {
  return (
    <li className="group relative">
      <Link
        href={entry.href}
        onClick={onClick}
        className={clsx(
          'relative flex items-center gap-2.5 rounded-md px-3 py-[7px] text-[14px] transition-colors',
          folded && 'lg:justify-center lg:px-0 lg:py-[9px]',
          active ? 'font-medium text-ink' : 'text-ink/60 hover:bg-[#EFECE6] hover:text-ink'
        )}
      >
        {active && <span aria-hidden className="absolute inset-y-[9px] left-0 w-[2px] rounded-full bg-teal" />}
        <entry.icon aria-hidden className={clsx('h-4 w-4 shrink-0', active ? 'text-teal' : 'text-ink/45')} strokeWidth={1.75} />
        <span className={clsx(folded && 'lg:hidden')}>{entry.label}</span>
      </Link>
      {folded && <Tip>{entry.label}</Tip>}
    </li>
  )
}

function GroupTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 pb-1.5">
      <span className="text-[12px] text-ink/40">{children}</span>
      {action}
    </div>
  )
}

export default function LeftRail({
  open,
  onClose,
  folded,
  onFold
}: {
  open: boolean
  onClose: () => void
  folded: boolean
  onFold: (next: boolean) => void
}) {
  const pathname = usePathname() || ''
  const router = useRouter()
  const { user, logout } = useAuth()
  const { quickStep, quickError, startQuick } = useWorkspace()
  const busy = quickStep >= 0
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)
  const entries = ENTRIES.filter((e) => !e.roles || (user?.role && e.roles.includes(user.role)))
  const name = user?.nickname || user?.username || '用户'

  return (
    <aside
      className={clsx(
        'fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col border-r border-[#EAE7DF] bg-[#F5F3EE] transition-[transform,width] duration-300 ease-out lg:z-20 lg:translate-x-0 print:hidden',
        folded && 'lg:w-[68px]',
        open ? 'translate-x-0' : '-translate-x-full'
      )}
    >
      <div className={clsx('flex h-16 items-center justify-between pl-5 pr-3', folded && 'lg:justify-center lg:px-0')}>
        {folded && (
          <button type="button" onClick={() => onFold(false)} aria-label="展开导航" title="展开导航" className="hidden h-9 w-9 items-center justify-center rounded-md text-ink/50 transition-colors hover:bg-[#E9E6DF] hover:text-ink lg:flex">
            <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        )}
        <Link href="/dashboard" onClick={onClose} className={clsx(folded && 'lg:hidden')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/myoguard-logo-color.svg" alt="MyoGuard" width={108} height={45} className="h-auto w-[108px]" />
        </Link>
        <div className={clsx('flex items-center gap-0.5', folded && 'lg:hidden')}>
          <button
            type="button"
            onClick={() => {
              onClose()
              openPalette()
            }}
            aria-label="搜索（Ctrl + K）"
            title="搜索（Ctrl + K）"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink/50 transition-colors hover:bg-[#E9E6DF] hover:text-ink"
          >
            <Search className="h-[17px] w-[17px]" />
          </button>
          <NotificationBell />
          <button type="button" onClick={() => onFold(true)} aria-label="收起导航" title="收起导航" className="hidden h-8 w-8 items-center justify-center rounded-md text-ink/50 transition-colors hover:bg-[#E9E6DF] hover:text-ink lg:flex">
            <PanelLeftClose className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
          <button type="button" onClick={onClose} aria-label="关闭导航" className="ml-1 text-ink/45 hover:text-ink lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {folded && (
        <div className="group relative hidden justify-center pb-3 lg:flex">
          <NotificationBell folded />
          <Tip>通知</Tip>
        </div>
      )}

      <div className={clsx('group relative px-4', folded && 'lg:px-0')}>
        <button
          type="button"
          onClick={() => {
            onClose()
            startNav('/start')
            router.push('/start')
          }}
          disabled={busy}
          aria-label="开始监测"
          className={clsx(
            'flex h-9 w-full items-center justify-center gap-2 rounded-full bg-teal text-[14px] font-medium text-white transition-colors hover:bg-[#3E9E96] disabled:cursor-wait',
            folded && 'lg:mx-auto lg:w-9'
          )}
        >
          {busy ? <Spinner className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
          <span className={clsx(folded && 'lg:hidden')}>{busy ? `${QUICK_STEPS[quickStep]}…` : '开始监测'}</span>
        </button>
        {folded && <Tip>{busy ? `${QUICK_STEPS[quickStep]}…` : '开始监测'}</Tip>}
        {quickError && <p className="mt-2 px-1 text-[12px] leading-snug text-[#9E4A44]">{quickError}</p>}
      </div>

      <nav className={clsx('mt-5 flex-1 space-y-6 overflow-y-auto px-2 pb-6', folded && 'lg:overflow-visible')}>
        <ul className="space-y-0.5">
          {entries.map((e) => (
            <NavItem key={e.href} entry={e} active={isActive(e.href)} folded={folded} onClick={onClose} />
          ))}
        </ul>

        <div className={clsx(folded && 'lg:hidden')}>
          <GroupTitle
            action={
              <Link href="/history" onClick={onClose} className="text-[12px] text-ink/40 transition-colors hover:text-ink">
                全部
              </Link>
            }
          >
            会话
          </GroupTitle>
          <SessionList onNavigate={onClose} />
        </div>

      </nav>

      <div className={clsx('flex items-center gap-3 border-t border-[#EAE7DF] px-4 py-3.5', folded && 'lg:justify-center lg:px-0')}>
        <Link
          href="/profile"
          onClick={onClose}
          title="健康档案"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal text-[13px] font-medium text-white"
        >
          {name.slice(0, 1).toUpperCase()}
        </Link>
        <Link href="/profile" onClick={onClose} className={clsx('min-w-0 flex-1', folded && 'lg:hidden')}>
          <span className="block truncate text-[13px] font-medium text-ink">{name}</span>
          <span className="block text-[11px] text-ink/45">{ROLE_LABEL[user?.role ?? ''] ?? user?.role}</span>
        </Link>
        <button
          type="button"
          aria-label="退出登录"
          title="退出登录"
          onClick={async () => {
            await logout()
            router.replace('/login')
          }}
          className={clsx('flex h-8 w-8 items-center justify-center text-ink/40 transition-colors hover:text-ink', folded && 'lg:hidden')}
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  )
}
