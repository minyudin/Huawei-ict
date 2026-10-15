import {
  Activity,
  BookOpen,
  Boxes,
  BrainCircuit,
  Cloud,
  Cpu,
  FlaskConical,
  Gauge,
  HeartPulse,
  History,
  LayoutDashboard,
  PlayCircle,
  ShieldAlert,
  Timer,
  User,
  Waves
} from 'lucide-react'
import type { Role } from '@/lib/types'

export interface NavItem {
  href: string
  label: string
  code?: string
  icon: typeof Activity
  roles?: Role[]
}
export interface NavGroup {
  title: string
  items: NavItem[]
}

export const NAV: NavGroup[] = [
  { title: '总览', items: [{ href: '/dashboard', label: '总览监测中心', icon: LayoutDashboard }] },
  {
    title: '感知与分析',
    items: [
      { href: '/monitor', label: '实时监测中心', code: '01', icon: Activity },
      { href: '/signal-quality', label: '信号质量中心', code: '02', icon: Waves },
      { href: '/analysis', label: 'AI 分析中心', code: '03', icon: BrainCircuit },
      { href: '/baseline', label: '个人基线中心', code: '04', icon: Gauge },
      { href: '/timeline', label: '疲劳演化中心', code: '05', icon: Timer }
    ]
  },
  {
    title: '风险闭环',
    items: [
      { href: '/risk', label: '风险预警中心', code: '06', icon: ShieldAlert },
      { href: '/intervention', label: '干预反馈中心', code: '07', icon: HeartPulse },
      { href: '/history', label: '历史报告中心', code: '08', icon: History },
      { href: '/replay', label: '实验回放', icon: PlayCircle }
    ]
  },
  {
    title: '科研与智能',
    items: [
      { href: '/research', label: '科研实验中心', code: '09', icon: FlaskConical, roles: ['RESEARCHER', 'ADMIN'] },
      { href: '/models', label: '模型管理中心', code: '10', icon: Boxes },
      { href: '/knowledge', label: '肌电知识助手', code: '11', icon: BookOpen }
    ]
  },
  {
    title: '系统',
    items: [
      { href: '/devices', label: '设备管理', icon: Cpu },
      { href: '/profile', label: '用户健康档案', icon: User },
      { href: '/cloud', label: '华为云架构 / 运维', icon: Cloud }
    ]
  }
]
