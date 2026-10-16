'use client'
// =============================================================================
// 云架构与运维 (/cloud, admin) — the deployment drawn flat on the surface (live service state on the nodes),
// then service health and system info as hairline lists. No cards.
// =============================================================================
import clsx from 'clsx'
import { api, asList } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import type { AuditLog, ServiceState, SystemHealth } from '@/lib/types'
import { useAuth } from '@/context/AuthContext'
import { shortId } from '@/components/workspace/context'
import { EmptyState, ErrorState, LoadingState, PageHeading, Section } from '@/components/workspace/ui'

interface Node {
  id: string
  x: number
  y: number
  w: number
  h: number
  title: string
  sub: string
  health?: keyof SystemHealth
}

const NODES: Node[] = [
  { id: 'user', x: 20, y: 230, w: 150, h: 62, title: '浏览器', sub: 'HTTPS · WSS' },
  { id: 'device', x: 20, y: 360, w: 150, h: 62, title: 'sEMG 贴片 / 模拟器', sub: 'X-Device-Secret' },
  { id: 'nginx', x: 230, y: 290, w: 130, h: 70, title: 'Nginx', sub: '/ · /api/* · /ws/*' },
  { id: 'next', x: 420, y: 150, w: 170, h: 62, title: 'Next.js 14', sub: 'frontend :3000' },
  { id: 'java', x: 420, y: 290, w: 170, h: 70, title: 'Spring Boot 3', sub: 'backend-java :8080', health: 'java' },
  { id: 'ai', x: 660, y: 220, w: 180, h: 62, title: 'backend-ai', sub: 'FastAPI + MindSpore :8000', health: 'pythonAi' },
  { id: 'kn', x: 660, y: 360, w: 180, h: 62, title: 'knowledge-service', sub: 'BM25 RAG :8001', health: 'knowledge' },
  { id: 'rds', x: 340, y: 480, w: 150, h: 58, title: 'RDS for MySQL', sub: '业务 / 结果 / 元数据', health: 'mysql' },
  { id: 'dcs', x: 510, y: 480, w: 150, h: 58, title: 'DCS Redis', sub: '实时状态 / 窗口缓存', health: 'redis' },
  { id: 'obs', x: 680, y: 480, w: 150, h: 58, title: 'OBS', sub: 'Raw EMG / 模型 / 报告' },
  { id: 'ma', x: 900, y: 190, w: 170, h: 58, title: 'ModelArts', sub: '训练 / 模型注册' },
  { id: 'ms', x: 900, y: 270, w: 170, h: 58, title: 'MindSpore 2.x', sub: '多视图三分支网络' },
  { id: 'llm', x: 900, y: 370, w: 170, h: 58, title: '华为云 MaaS / 盘古', sub: 'OpenAI 兼容接口' },
  { id: 'ca', x: 230, y: 40, w: 360, h: 58, title: 'CodeArts Pipeline', sub: 'Repo → Build → Artifact → Deploy → ECS' }
]

const EDGES: [string, string, string?][] = [
  ['user', 'nginx'],
  ['device', 'nginx'],
  ['nginx', 'next'],
  ['nginx', 'java'],
  ['java', 'ai', 'internal/v1'],
  ['java', 'kn', 'internal/v1'],
  ['java', 'rds'],
  ['java', 'dcs'],
  ['java', 'obs'],
  ['ai', 'obs'],
  ['ma', 'ai'],
  ['ms', 'ai'],
  ['llm', 'kn'],
  ['ca', 'next'],
  ['ca', 'java']
]

const SERVICE_LABEL: Record<string, string> = {
  java: '业务网关 backend-java',
  mysql: 'MySQL',
  redis: 'Redis',
  pythonAi: 'AI 推理 backend-ai',
  knowledge: '知识服务 knowledge-service'
}

function stateOf(v: unknown, failed: boolean): { label: string; dot: string; text: string; live?: boolean } {
  if (failed) return { label: '无法获取', dot: 'bg-[#B8625C]', text: 'text-[#9E4A44]' }
  const s = String(v ?? 'UNKNOWN').toUpperCase() as ServiceState
  if (s === 'UP') return { label: '正常', dot: 'bg-teal', text: 'text-teal', live: true }
  if (s === 'DEGRADED') return { label: '降级', dot: 'bg-[#2F7F78]', text: 'text-[#2F7F78]' }
  if (s === 'DOWN') return { label: '停止', dot: 'bg-[#B8625C]', text: 'text-[#9E4A44]' }
  return { label: '未知', dot: 'bg-ink/30', text: 'text-ink/45' }
}

const STROKE: Record<string, string> = { 'bg-teal': '#50B9AF', 'bg-[#2F7F78]': '#2F7F78', 'bg-[#B8625C]': '#B8625C', 'bg-ink/30': '#BDB9AF' }

function center(n: Node) {
  return { x: n.x + n.w / 2, y: n.y + n.h / 2 }
}
function anchor(a: Node, b: Node) {
  const ca = center(a)
  const cb = center(b)
  const dx = cb.x - ca.x
  const dy = cb.y - ca.y
  if (Math.abs(dx) * a.h > Math.abs(dy) * a.w) return { x: dx > 0 ? a.x + a.w : a.x, y: ca.y }
  return { x: ca.x, y: dy > 0 ? a.y + a.h : a.y }
}

function Architecture({ health, failed }: { health?: SystemHealth | null; failed: boolean }) {
  const byId = Object.fromEntries(NODES.map((n) => [n.id, n]))
  return (
    <div className="-mx-1 overflow-x-auto">
      <svg viewBox="0 0 1090 560" className="min-w-[760px]" role="img" aria-label="部署架构">
        <defs>
          <marker id="arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10z" fill="#141414" fillOpacity="0.35" />
          </marker>
        </defs>
        <rect x="205" y="125" width="660" height="325" rx="14" fill="none" stroke="#141414" strokeOpacity="0.14" strokeDasharray="4 4" />
        <text x="221" y="145" fontSize="11" fill="#141414" fillOpacity="0.45">华为云 ECS · Ubuntu · /opt/myoguard</text>
        <rect x="885" y="160" width="200" height="285" rx="14" fill="none" stroke="#141414" strokeOpacity="0.14" strokeDasharray="4 4" />
        <text x="901" y="180" fontSize="11" fill="#141414" fillOpacity="0.45">AI 平台</text>
        <text x="340" y="555" fontSize="11" fill="#141414" fillOpacity="0.45">托管数据服务</text>

        {EDGES.map(([a, b, label], i) => {
          const A = byId[a]
          const B = byId[b]
          const p = anchor(A, B)
          const q = anchor(B, A)
          const mx = (p.x + q.x) / 2
          const d = Math.abs(p.y - q.y) < 4 || Math.abs(p.x - q.x) < 4 ? `M${p.x},${p.y} L${q.x},${q.y}` : `M${p.x},${p.y} C${mx},${p.y} ${mx},${q.y} ${q.x},${q.y}`
          return (
            <g key={i}>
              <path d={d} fill="none" stroke="#141414" strokeOpacity="0.22" strokeWidth="1.2" markerEnd="url(#arch-arrow)" />
              {label && (
                <text x={mx} y={(p.y + q.y) / 2 - 6} fontSize="10" textAnchor="middle" fill="#141414" fillOpacity="0.4">
                  {label}
                </text>
              )}
            </g>
          )
        })}

        {NODES.map((n) => {
          const st = n.health ? stateOf(health?.[n.health], failed) : null
          return (
            <g key={n.id}>
              <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="10" fill="#FFFFFF" stroke={st ? STROKE[st.dot] : '#E2DED4'} strokeOpacity={st ? 0.8 : 1} />
              <text x={n.x + 14} y={n.y + n.h / 2 - 3} fontSize="13" fill="#141414">
                {n.title}
              </text>
              <text x={n.x + 14} y={n.y + n.h / 2 + 15} fontSize="11" fill="#141414" fillOpacity="0.45">
                {n.sub}
              </text>
              {st && <circle cx={n.x + n.w - 12} cy={n.y + 12} r="3.5" fill={STROKE[st.dot]} className={st.live ? 'animate-pulse-dot' : undefined} />}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function infoText(v: unknown): string {
  if (v === null || v === undefined) return '—'
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

const ACTION_LABEL: Record<string, string> = { VIEW: '查看', SET_PRODUCTION: '设为生产模型', ROLLBACK: '回滚模型' }
const TARGET_LABEL: Record<string, string> = { SESSION: '会话', USER: '用户', MODEL: '模型' }
const ROLE_TEXT: Record<string, string> = { ADMIN: '管理员', RESEARCHER: '科研人员', USER: '普通用户' }
const when = (v?: string) => (v ? new Date(v).toLocaleString('zh-CN', { hour12: false }) : '—')

function AuditSection() {
  const logs = useApi(() => api.audit.list({ page: 1, pageSize: 30 }), [], { interval: 30000, keepPrevious: true })
  const items = asList<AuditLog>(logs.data)
  return (
    <Section title="访问审计" meta="通过角色查看他人数据、切换模型的记录 · 最近 30 条">
      {logs.error && !logs.data && <ErrorState message={logs.error.message} onRetry={logs.reload} />}
      {logs.loading && !logs.data && <LoadingState />}
      {logs.data !== undefined && items.length === 0 && <p className="border-y border-[#EAE7DF] px-3 py-4 text-[13px] text-ink/45">还没有记录。</p>}
      {items.length > 0 && (
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-y border-[#EAE7DF] text-[12px] text-ink/45">
              <th className="px-3 py-2 font-normal">时间</th>
              <th className="py-2 font-normal">操作人</th>
              <th className="py-2 font-normal">操作</th>
              <th className="py-2 font-normal">对象</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.auditId} className="border-b border-[#EAE7DF] transition-colors hover:bg-[#F5F3EE]">
                <td className="px-3 py-2.5 tabular-nums text-ink/55">{when(a.createdAt)}</td>
                <td className="py-2.5 text-ink/85">
                  {a.actorName ?? '—'} <span className="text-[12px] text-ink/40">{ROLE_TEXT[a.actorRole ?? ''] ?? a.actorRole}</span>
                </td>
                <td className="py-2.5 text-ink/75">{ACTION_LABEL[a.action] ?? a.action}</td>
                <td className="py-2.5 tabular-nums text-ink/60">
                  {TARGET_LABEL[a.targetType ?? ''] ?? a.targetType} {shortId(a.targetId)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

export default function CloudPage() {
  const { user, hasRole } = useAuth()
  if (user && !hasRole('ADMIN')) {
    return (
      <div className="space-y-14">
        <PageHeading title="云架构与运维" />
        <EmptyState title="云架构与运维仅对管理员开放" hint="请使用 admin 账号登录。" />
      </div>
    )
  }
  return <CloudConsole />
}

function CloudConsole() {
  const health = useApi(() => api.system.health(), [], { interval: 10000, keepPrevious: true })
  const info = useApi(() => api.system.info(), [])
  const h = health.data
  const failed = !!health.error && !h

  return (
    <div className="space-y-14">
      <PageHeading
        title="云架构与运维"
        subtitle="单台 ECS 部署：Nginx 统一入口，Java 网关是唯一业务中枢，AI 与知识服务只在内网。CodeArts 持续交付，ModelArts / MindSpore 负责训练与模型注册。"
      />

      <Section title="部署架构" meta="节点上的圆点是实时服务状态，每 10 秒刷新">
        <Architecture health={h} failed={failed} />
      </Section>

      <Section title="服务状态">
        {failed && <ErrorState message={health.error!.message} onRetry={health.reload} />}
        {health.loading && !h && <LoadingState />}
        {h && (
          <ul className="divide-y divide-[#EAE7DF] border-y border-[#EAE7DF]">
            {Object.entries(h).map(([k, v]) => {
              const st = stateOf(v, false)
              return (
                <li key={k} className="flex items-center justify-between gap-6 px-3 py-3 text-[14px] transition-colors hover:bg-[#F5F3EE]">
                  <span className="text-ink/80">{SERVICE_LABEL[k] ?? k}</span>
                  <span className={clsx('inline-flex items-center gap-1.5 text-[13px]', st.text)}>
                    <span className={clsx('h-1.5 w-1.5 rounded-full', st.dot, st.live && 'animate-pulse-dot')} />
                    {st.label}
                    <span className="ml-1 text-[12px] tabular-nums text-ink/35">{infoText(v)}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      <AuditSection />

      <Section title="系统信息">
        {info.error && !info.data && <ErrorState message={info.error.message} onRetry={info.reload} />}
        {info.loading && !info.data && <LoadingState />}
        {info.data && (
          <dl className="divide-y divide-[#EAE7DF] border-y border-[#EAE7DF]">
            {Object.entries(info.data).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[180px_1fr] gap-6 px-3 py-3 text-[13px]">
                <dt className="text-ink/50">{k}</dt>
                <dd className="break-all tabular-nums text-ink/85">{infoText(v)}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-5 text-[12px] leading-relaxed text-ink/45">
          Nginx 路由：/ → Next.js · /api/* → Spring Boot · /ws/* → Spring Boot WebSocket。内网：backend-ai 127.0.0.1:8000 · knowledge-service 127.0.0.1:8001，不暴露公网。
        </p>
      </Section>
    </div>
  )
}
