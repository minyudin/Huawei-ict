'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { motion } from 'framer-motion'
import { Lock } from 'lucide-react'
import { NAV } from './nav'
import Logo from './Logo'
import { useAuth } from '@/context/AuthContext'

export default function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const pathname = usePathname()
  const { user } = useAuth()
  return (
    <aside
      className={clsx(
        'fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-line bg-[#071012]/95 backdrop-blur transition-transform lg:translate-x-0 print:hidden',
        open ? 'translate-x-0' : '-translate-x-full'
      )}
    >
      <div className="flex h-16 items-center px-5">
        <Link href="/" onClick={onNavigate}>
          <Logo />
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-6">
        {NAV.map((g) => (
          <div key={g.title} className="mt-4">
            <div className="px-3 pb-1.5 text-[10px] font-medium uppercase tracking-[0.22em] text-dim/70">{g.title}</div>
            {g.items.map((it) => {
              const active = pathname === it.href || pathname.startsWith(it.href + '/')
              const locked = it.roles && user && !it.roles.includes(user.role)
              const Icon = it.icon
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  onClick={onNavigate}
                  className={clsx(
                    'group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition',
                    active ? 'text-white' : 'text-soft/80 hover:bg-white/[0.03] hover:text-white'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-xl border border-lime/20 bg-gradient-to-r from-lime/[0.12] to-teal/[0.04]"
                      transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                    />
                  )}
                  <Icon className={clsx('relative h-4 w-4', active ? 'text-lime' : 'text-dim group-hover:text-soft')} />
                  <span className="relative flex-1">{it.label}</span>
                  {it.code && <span className="num relative text-[10px] text-dim">{it.code}</span>}
                  {locked && <Lock className="relative h-3 w-3 text-dim" />}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>
      <div className="border-t border-line px-5 py-3 text-[10px] leading-4 text-dim">
        Huawei ICT Innovation · MyoGuard v1.1
      </div>
    </aside>
  )
}
