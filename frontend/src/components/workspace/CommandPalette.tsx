'use client'
// =============================================================================
// Ctrl/⌘ + K command palette: actions, pages, sessions (name / #id) and devices in one list.
// Open it from anywhere with the shortcut or by dispatching `openPalette()` (left-rail search icon).
// =============================================================================
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { ArrowRight, Cpu, FileText, LayoutGrid, Plus, Search } from 'lucide-react'
import { api, asList } from '@/lib/api'
import type { Device, SessionDetail } from '@/lib/types'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/context/AuthContext'
import { startNav } from './NavPending'
import { sessionHref, sessionName, shortId, timeOf } from './context'

const EVENT = 'myoguard:palette'
export const openPalette = () => window.dispatchEvent(new Event(EVENT))

interface Item {
  id: string
  group: string
  label: string
  hint?: string
  href: string
  icon: typeof Search
  keywords?: string
}

const PAGES: (Omit<Item, 'group' | 'icon'> & { roles?: string[] })[] = [
  { id: 'p-start', label: '开始监测', hint: '连接设备 · 上传 CSV · 仿真', href: '/start', keywords: 'start new monitor csv 上传' },
  { id: 'p-dash', label: '总览', href: '/dashboard', keywords: 'dashboard home' },
  { id: 'p-hist', label: '会话记录', href: '/history', keywords: 'history sessions' },
  { id: 'p-dev', label: '设备', href: '/devices', keywords: 'devices patch' },
  { id: 'p-base', label: '个人基线', href: '/baseline', keywords: 'baseline' },
  { id: 'p-prof', label: '健康档案', href: '/profile', keywords: 'profile' },
  { id: 'p-know', label: '知识助手', href: '/knowledge', keywords: 'assistant knowledge ai' },
  { id: 'p-guide', label: '使用说明', href: '/guide', keywords: 'guide help manual 帮助 手册' },
  { id: 'g-wear', label: '使用说明 · 佩戴贴片', href: '/guide#wear', keywords: 'wear patch 贴片 佩戴 L4 L5' },
  { id: 'g-modes', label: '使用说明 · 三种监测方式', href: '/guide#modes', keywords: 'csv 导入 仿真 设备 格式' },
  { id: 'g-signal', label: '使用说明 · 信号质量', href: '/guide#signal', keywords: 'sqi signal 信号质量 干扰 伪迹' },
  { id: 'g-risk', label: '使用说明 · 风险等级', href: '/guide#risk', keywords: 'risk 风险 提醒' },
  { id: 'g-iv', label: '使用说明 · 干预', href: '/guide#intervention', keywords: 'intervention 干预 拉伸' },
  { id: 'g-report', label: '使用说明 · 报告与导出', href: '/guide#report', keywords: 'report export 导出 pdf csv' },
  { id: 'g-acc', label: '使用说明 · 账号与密码', href: '/guide#account', keywords: 'password 密码 忘记 同意' },
  { id: 'g-faq', label: '使用说明 · 常见问题', href: '/guide#faq', keywords: 'faq 问题' },
  { id: 'p-res', label: '科研实验', href: '/research', roles: ['RESEARCHER', 'ADMIN'], keywords: 'research' },
  { id: 'p-mod', label: '模型管理', href: '/models', roles: ['RESEARCHER', 'ADMIN'], keywords: 'models' },
  { id: 'p-cloud', label: '云架构与运维', href: '/cloud', roles: ['ADMIN'], keywords: 'cloud ops' }
]

export default function CommandPalette() {
  const router = useRouter()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(EVENT, onOpen)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setQ('')
      setIdx(0)
    }
  }, [open])

  const userId = user?.role === 'USER' ? user.userId : undefined
  const sessions = useApi(() => (open ? api.sessions.list({ page: 1, pageSize: 100, userId }) : null), [open, user?.userId], { keepPrevious: true })
  const devices = useApi(() => (open ? api.devices.list({ page: 1, pageSize: 50 }) : null), [open], { keepPrevious: true })

  const items = useMemo<Item[]>(() => {
    const term = q.trim().toLowerCase()
    const hit = (...xs: (string | undefined | null)[]) => !term || xs.some((x) => x && x.toLowerCase().includes(term))
    const pages = PAGES.filter((p) => !p.roles || (user?.role && p.roles.includes(user.role)))
      .filter((p) => hit(p.label, p.hint, p.keywords))
      .map((p) => ({ ...p, group: p.id === 'p-start' ? '操作' : '页面', icon: p.id === 'p-start' ? Plus : LayoutGrid }))
    const ss = asList<SessionDetail>(sessions.data)
      .filter((s) => hit(sessionName(s), String(s.sessionId), shortId(s.sessionId), s.remarks))
      .slice(0, term ? 20 : 6)
      .map<Item>((s) => ({
        id: `s-${s.sessionId}`,
        group: term ? '会话' : '最近会话',
        label: `${sessionName(s)} ${shortId(s.sessionId)}`,
        hint: [timeOf(s.startTime || s.createdAt), s.archived ? '已归档' : null].filter(Boolean).join(' · '),
        href: sessionHref(s),
        icon: FileText
      }))
    const ds = term
      ? asList<Device>(devices.data)
          .filter((d) => hit(d.name, d.deviceCode, String(d.deviceId)))
          .slice(0, 8)
          .map<Item>((d) => ({
            id: `d-${d.deviceId}`,
            group: '设备',
            label: d.name || d.deviceCode,
            hint: d.status === 'ONLINE' ? '在线' : '离线',
            href: '/devices',
            icon: Cpu
          }))
      : []
    return [...pages.filter((p) => p.group === '操作'), ...ss, ...pages.filter((p) => p.group === '页面'), ...ds]
  }, [q, sessions.data, devices.data, user?.role])

  useEffect(() => setIdx(0), [q])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${idx}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [idx])

  if (!open) return null
  const go = (it: Item | undefined) => {
    if (!it) return
    setOpen(false)
    startNav(it.href)
    router.push(it.href)
  }
  let lastGroup = ''
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-ink/15 px-4 pt-[14vh] print:hidden" onMouseDown={() => setOpen(false)}>
      <div
        role="dialog"
        aria-label="搜索与命令"
        className="font-hmos w-full max-w-[560px] overflow-hidden rounded-xl border border-[#EAE7DF] bg-white shadow-[0_16px_48px_rgba(20,20,20,0.12)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[#EAE7DF] px-4">
          <Search className="h-4 w-4 shrink-0 text-ink/40" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIdx((i) => Math.min(items.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIdx((i) => Math.max(0, i - 1))
              } else if (e.key === 'Enter') go(items[idx])
              else if (e.key === 'Escape') setOpen(false)
            }}
            placeholder="搜索会话、设备、页面…"
            className="h-12 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink/35"
          />
          <kbd className="rounded border border-[#EAE7DF] px-1.5 py-0.5 text-[11px] text-ink/40">Esc</kbd>
        </div>
        <ul ref={listRef} className="max-h-[52vh] overflow-y-auto py-2">
          {items.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-ink/40">没有匹配的结果</li>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup
            lastGroup = it.group
            const Icon = it.icon
            return (
              <li key={it.id}>
                {head && <p className="px-4 pb-1 pt-2 text-[11px] text-ink/40">{it.group}</p>}
                <button
                  type="button"
                  data-idx={i}
                  onMouseEnter={() => setIdx(i)}
                  onClick={() => go(it)}
                  className={clsx('flex w-full items-center gap-3 px-4 py-2 text-left text-[13px]', i === idx ? 'bg-[#F5F3EE] text-ink' : 'text-ink/75')}
                >
                  <Icon className="h-4 w-4 shrink-0 text-ink/40" />
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.hint && <span className="shrink-0 text-[11px] text-ink/40">{it.hint}</span>}
                  {i === idx && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-teal" />}
                </button>
              </li>
            )
          })}
        </ul>
        <div className="flex items-center gap-4 border-t border-[#EAE7DF] px-4 py-2 text-[11px] text-ink/40">
          <span>↑↓ 选择</span>
          <span>Enter 打开</span>
          <span className="ml-auto">Ctrl / ⌘ + K</span>
        </div>
      </div>
    </div>
  )
}
