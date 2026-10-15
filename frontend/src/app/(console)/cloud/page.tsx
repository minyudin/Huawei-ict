'use client'
import { Cloud, Info, Server } from 'lucide-react'
import { api } from '@/lib/api'
import { useApi } from '@/hooks/useApi'
import { Card, Dot, ErrorBox, KV, Loading, PageHeader } from '@/components/ui'
import { stateColor } from '@/components/shell/Topbar'
import type { SystemHealth } from '@/lib/types'

interface Node {
  id: string
  x: number
  y: number
  w: number
  h: number
  title: string
  sub: string
  health?: keyof SystemHealth
  accent?: string
}

const NODES: Node[] = [
  { id: 'user', x: 30, y: 250, w: 150, h: 70, title: '浏览器 / 大屏', sub: 'HTTPS · WSS' },
  { id: 'device', x: 30, y: 400, w: 150, h: 70, title: 'sEMG 贴片 / 模拟器', sub: 'X-Device-Secret' },
  { id: 'nginx', x: 250, y: 300, w: 140, h: 80, title: 'Nginx', sub: '/ · /api/* · /ws/*' },
  { id: 'next', x: 460, y: 170, w: 170, h: 70, title: 'Next.js 14', sub: 'frontend :3000' },
  { id: 'java', x: 460, y: 320, w: 170, h: 90, title: 'Spring Boot 3', sub: 'backend-java :8080 · JWT · WS', health: 'java' },
  { id: 'ai', x: 720, y: 250, w: 190, h: 80, title: 'backend-ai', sub: 'FastAPI + MindSpore :8000', health: 'pythonAi' },
  { id: 'kn', x: 720, y: 400, w: 190, h: 80, title: 'knowledge-service', sub: 'BM25 RAG :8001', health: 'knowledge' },
  { id: 'rds', x: 380, y: 520, w: 150, h: 64, title: 'RDS for MySQL', sub: '业务 / 结果 / 元数据', health: 'mysql' },
  { id: 'dcs', x: 560, y: 520, w: 150, h: 64, title: 'DCS Redis', sub: '实时状态 / 窗口缓存', health: 'redis' },
  { id: 'obs', x: 740, y: 520, w: 150, h: 64, title: 'OBS', sub: 'Raw EMG / 模型 / 报告' },
  { id: 'ma', x: 990, y: 210, w: 180, h: 70, title: 'ModelArts', sub: '训练 / 模型注册', accent: '#6aa9ff' },
  { id: 'ms', x: 990, y: 300, w: 180, h: 54, title: 'MindSpore 2.x', sub: '多视图三分支网络', accent: '#6aa9ff' },
  { id: 'llm', x: 990, y: 410, w: 180, h: 70, title: '华为云 MaaS / 盘古', sub: 'OpenAI 兼容接口', accent: '#6aa9ff' },
  { id: 'ca', x: 250, y: 60, w: 380, h: 64, title: 'CodeArts Pipeline', sub: 'Repo → Build → Artifact → Deploy → ECS', accent: '#f5b841' }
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

export default function CloudPage() {
  const health = useApi(() => api.system.health(), [], { interval: 10000, keepPrevious: true })
  const info = useApi(() => api.system.info(), [])
  const h = health.data
  const byId = Object.fromEntries(NODES.map((n) => [n.id, n]))

  const renderInfo = (v: unknown): string => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))

  return (
    <div>
      <PageHeader
        code="HUAWEI CLOUD"
        title="华为云架构 / 运维"
        subtitle="单 ECS 部署：Nginx 统一入口，Java 为唯一业务中枢；Python AI 与知识服务仅内网。CodeArts 流水线持续交付，ModelArts / MindSpore 训练与模型注册。"
      />
      <Card title="部署架构" icon={<Cloud className="h-4 w-4" />} actions={<span className="text-[11px] text-dim">节点颜色 = GET /system/health 实时状态</span>} bodyClass="!p-3">
        <div className="overflow-x-auto">
          <svg viewBox="0 0 1200 620" className="min-w-[900px]">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10z" fill="rgba(166,219,80,0.7)" />
              </marker>
              <linearGradient id="ecs" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="rgba(80,185,175,0.10)" />
                <stop offset="1" stopColor="rgba(166,219,80,0.04)" />
              </linearGradient>
            </defs>
            <style>{`.flow{stroke-dasharray:6 6;animation:flow 1.4s linear infinite}@keyframes flow{to{stroke-dashoffset:-24}}`}</style>
            {/* ECS boundary */}
            <rect x="225" y="150" width="710" height="350" rx="22" fill="url(#ecs)" stroke="rgba(80,185,175,0.45)" strokeDasharray="5 5" />
            <text x="245" y="176" fill="#50b9af" fontSize="13" letterSpacing="2">HUAWEI CLOUD ECS · Ubuntu · /opt/myoguard</text>
            <rect x="965" y="180" width="225" height="320" rx="22" fill="rgba(106,169,255,0.05)" stroke="rgba(106,169,255,0.35)" strokeDasharray="5 5" />
            <text x="985" y="200" fill="#6aa9ff" fontSize="12" letterSpacing="2">AI PLATFORM</text>
            <rect x="360" y="505" width="550" height="100" rx="18" fill="rgba(255,255,255,0.015)" stroke="rgba(255,255,255,0.1)" />
            <text x="378" y="602" fill="#7d8b90" fontSize="11" letterSpacing="2">MANAGED DATA SERVICES</text>

            {EDGES.map(([a, b, label], i) => {
              const A = byId[a]
              const B = byId[b]
              const p = anchor(A, B)
              const q = anchor(B, A)
              const mx = (p.x + q.x) / 2
              const path = Math.abs(p.y - q.y) < 4 || Math.abs(p.x - q.x) < 4 ? `M${p.x},${p.y} L${q.x},${q.y}` : `M${p.x},${p.y} C${mx},${p.y} ${mx},${q.y} ${q.x},${q.y}`
              return (
                <g key={i}>
                  <path d={path} fill="none" stroke="rgba(166,219,80,0.45)" strokeWidth="1.5" className="flow" markerEnd="url(#arrow)" />
                  {label && (
                    <text x={mx} y={(p.y + q.y) / 2 - 6} fill="#7d8b90" fontSize="10" textAnchor="middle">
                      {label}
                    </text>
                  )}
                </g>
              )
            })}
            {NODES.map((n) => {
              const st = n.health ? (h?.[n.health] as string | undefined) : undefined
              const color = n.health ? (health.error ? '#ff5c6c' : stateColor(st)) : n.accent || '#94d4c6'
              return (
                <g key={n.id}>
                  <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="14" fill="#0d171a" stroke={color} strokeOpacity="0.6" />
                  <rect x={n.x} y={n.y} width="4" height={n.h} rx="2" fill={color} />
                  <text x={n.x + 16} y={n.y + n.h / 2 - 4} fill="#fff" fontSize="14">{n.title}</text>
                  <text x={n.x + 16} y={n.y + n.h / 2 + 15} fill="#7d8b90" fontSize="11">{n.sub}</text>
                  {n.health && (
                    <>
                      <circle cx={n.x + n.w - 14} cy={n.y + 14} r="5" fill={color}>
                        <animate attributeName="opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite" />
                      </circle>
                      <text x={n.x + n.w - 24} y={n.y + 18} fill={color} fontSize="10" textAnchor="end">{health.error ? 'N/A' : st || '…'}</text>
                    </>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="服务健康 /system/health" icon={<Server className="h-4 w-4" />}>
          {health.error && <ErrorBox error={health.error} compact onRetry={health.reload} />}
          {health.loading && !h && <Loading />}
          {h &&
            Object.entries(h).map(([k, v]) => (
              <KV
                key={k}
                k={k}
                v={
                  <span className="flex items-center justify-end gap-2">
                    <Dot color={stateColor(String(v))} pulse={v === 'UP'} />
                    {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                  </span>
                }
              />
            ))}
        </Card>
        <Card title="系统信息 /system/info" icon={<Info className="h-4 w-4" />}>
          {info.error && <ErrorBox error={info.error} compact onRetry={info.reload} />}
          {info.loading && !info.data && <Loading />}
          {info.data && Object.entries(info.data).map(([k, v]) => <KV key={k} k={k} v={<span className="break-all text-xs">{renderInfo(v)}</span>} />)}
          <div className="mt-4 rounded-xl border border-line p-3 text-xs leading-6 text-dim">
            Nginx 路由：<span className="text-soft">/ → Next.js</span> · <span className="text-soft">/api/* → Spring Boot</span> · <span className="text-soft">/ws/* → Spring Boot WebSocket</span>
            <br />
            内网：backend-ai 127.0.0.1:8000 · knowledge-service 127.0.0.1:8001（不暴露公网）
          </div>
        </Card>
      </div>
    </div>
  )
}
