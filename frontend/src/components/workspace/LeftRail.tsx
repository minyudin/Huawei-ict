'use client'
// =============================================================================
// Left rail, top to bottom like a console: logo · "开始监测" · every navigation entry (icon + label, role entries
// included) · sessions · user. The current item is darker text with a 2px teal mark.
// =============================================================================
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import clsx from 'clsx'
import { Activity, BookOpen, Boxes, Cloud, Cpu, FlaskConical, History, LayoutDashboard, LogOut, Plus, Search, X, type LucideIcon } from 'lucide-react'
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
  { href: '/research', label: '科研实验', icon: FlaskConical, roles: ['RESEARCHER', 'ADMIN'] },
  { href: '/models', label: '模型管理', icon: Boxes, roles: ['RESEARCHER', 'ADMIN'] },
  { href: '/cloud', label: '云架构与运维', icon: Cloud, roles: ['ADMIN'] }
]

const ROLE_LABEL: Record<string, string> = { USER: '普通用户', RESEARCHER: '科研人员', ADMIN: '管理员' }

function NavItem({ entry, active, onClick }: { entry: Entry; active: boolean; onClick?: () => void }) {
  return (
    <li>
      <Link
        href={entry.href}
        onClick={onClick}
        className={clsx(
          'relative flex items-center gap-2.5 rounded-md px-3 py-[7px] text-[14px] transition-colors',
          active ? 'font-medium text-ink' : 'text-ink/60 hover:bg-[#EFECE6] hover:text-ink'
        )}
      >
        {active && <span aria-hidden className="absolute inset-y-[9px] left-0 w-[2px] rounded-full bg-teal" />}
        <entry.icon aria-hidden className={clsx('h-4 w-4 shrink-0', active ? 'text-teal' : 'text-ink/45')} strokeWidth={1.75} />
        {entry.label}
      </Link>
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

export default function LeftRail({ open, onClose }: { open: boolean; onClose: () => void }) {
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
        'fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col border-r border-[#EAE7DF] bg-[#F5F3EE] transition-transform duration-300 ease-out lg:z-20 lg:translate-x-0 print:hidden',
        open ? 'translate-x-0' : '-translate-x-full'
      )}
    >
      <div className="flex h-16 items-center justify-between px-5">
        <Link href="/dashboard" onClick={onClose}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/myoguard-logo-color.svg" alt="MyoGuard" width={118} height={49} className="h-auto w-[118px]" />
        </Link>
        <div className="flex items-center gap-0.5">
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
          <button type="button" onClick={onClose} aria-label="关闭导航" className="ml-1 text-ink/45 hover:text-ink lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="px-4">
        <button
          type="button"
          onClick={() => {
            onClose()
            startNav('/start')
            router.push('/start')
          }}
          disabled={busy}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-teal text-[14px] font-medium text-white transition-colors hover:bg-[#3E9E96] disabled:cursor-wait"
        >
          {busy ? <Spinner className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
          {busy ? `${QUICK_STEPS[quickStep]}…` : '开始监测'}
        </button>
        {quickError && <p className="mt-2 px-1 text-[12px] leading-snug text-[#9E4A44]">{quickError}</p>}
      </div>

      <nav className="mt-5 flex-1 space-y-6 overflow-y-auto px-2 pb-6">
        <ul className="space-y-0.5">
          {entries.map((e) => (
            <NavItem key={e.href} entry={e} active={isActive(e.href)} onClick={onClose} />
          ))}
        </ul>

        <div>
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

      <div className="flex items-center gap-3 border-t border-[#EAE7DF] px-4 py-3.5">
        <Link
          href="/profile"
          onClick={onClose}
          title="健康档案"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal text-[13px] font-medium text-white"
        >
          {name.slice(0, 1).toUpperCase()}
        </Link>
        <Link href="/profile" onClick={onClose} className="min-w-0 flex-1">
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
          className="flex h-8 w-8 items-center justify-center text-ink/40 transition-colors hover:text-ink"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  )
}
