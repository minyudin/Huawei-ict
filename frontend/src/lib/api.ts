// =============================================================================
// Typed fetch client for the MyoGuard Java backend (the ONLY backend the
// frontend talks to). Unwraps {code,message,data,timestamp}; throws ApiError
// on code != 0; redirects to /login on 1002 (UNAUTHORIZED).
// =============================================================================
import type * as T from './types'

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8080/api/v1').replace(/\/$/, '')
export const WS_BASE = (process.env.NEXT_PUBLIC_WS_BASE || 'ws://localhost:8080/ws').replace(/\/$/, '')

export const TOKEN_KEY = 'myoguard.token'
export const USER_KEY = 'myoguard.user'

export const ERROR_TEXT: Record<number, string> = {
  1001: '参数错误',
  1002: '登录已失效，请重新登录',
  1003: '没有权限执行该操作',
  1004: '资源不存在',
  1005: '资源冲突',
  2001: '用户不存在',
  2002: '用户名或密码错误',
  3001: '设备不存在',
  3002: '设备离线',
  3003: '设备已被绑定',
  4001: 'Session 不存在',
  4002: 'Session 未在运行',
  4003: 'Session 已结束',
  4004: 'Session 状态不允许该操作',
  5001: 'EMG 数据无效',
  5002: '采样率无效',
  5003: '缺少通道数据',
  5004: '信号质量过低',
  6001: 'AI 服务不可用',
  6002: 'AI 模型未加载',
  6003: 'AI 推理失败',
  6004: '模型不存在',
  7001: '风险计算失败',
  8001: '知识服务不可用',
  8002: '大模型服务不可用',
  9001: '服务器内部错误'
}

export class ApiError extends Error {
  code: number
  httpStatus?: number
  constructor(code: number, message: string, httpStatus?: number) {
    super(message)
    this.code = code
    this.httpStatus = httpStatus
    this.name = 'ApiError'
  }
  /** -1 = network failure (backend down / CORS). */
  get isNetwork() {
    return this.code === -1
  }
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(TOKEN_KEY)
}
export function setToken(token: string | null) {
  if (typeof window === 'undefined') return
  if (token) window.localStorage.setItem(TOKEN_KEY, token)
  else window.localStorage.removeItem(TOKEN_KEY)
}
export function clearAuth() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(TOKEN_KEY)
  window.localStorage.removeItem(USER_KEY)
}

let redirecting = false
function redirectToLogin() {
  if (typeof window === 'undefined' || redirecting) return
  if (window.location.pathname.startsWith('/login')) return
  redirecting = true
  clearAuth()
  const next = encodeURIComponent(window.location.pathname + window.location.search)
  window.location.href = `/login?next=${next}&expired=1`
}

type Query = Record<string, string | number | boolean | null | undefined>
interface RequestOpts {
  body?: unknown
  query?: Query
  auth?: boolean
  signal?: AbortSignal
  form?: FormData
}

function buildUrl(path: string, query?: Query) {
  const url = API_BASE + (path.startsWith('/') ? path : '/' + path)
  if (!query) return url
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&')
  return qs ? `${url}?${qs}` : url
}

export async function request<R>(method: string, path: string, opts: RequestOpts = {}): Promise<R> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (opts.body !== undefined && !opts.form) headers['Content-Type'] = 'application/json'
  if (opts.auth !== false) {
    const t = getToken()
    if (t) headers['Authorization'] = `Bearer ${t}`
  }
  let res: Response
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      signal: opts.signal,
      cache: 'no-store'
    })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e
    throw new ApiError(-1, '无法连接后端服务（Java :8080），请确认后端已启动')
  }
  let json: T.ApiEnvelope<R> | null = null
  try {
    json = (await res.json()) as T.ApiEnvelope<R>
  } catch {
    json = null
  }
  if (!json || typeof json.code !== 'number') {
    if (res.status === 401) {
      redirectToLogin()
      throw new ApiError(1002, ERROR_TEXT[1002], 401)
    }
    throw new ApiError(res.ok ? 9001 : res.status, `HTTP ${res.status} ${res.statusText || ''}`.trim(), res.status)
  }
  if (json.code !== 0) {
    if (json.code === 1002 || res.status === 401) redirectToLogin()
    throw new ApiError(json.code, json.message || ERROR_TEXT[json.code] || '请求失败', res.status)
  }
  return json.data
}

/** GET a file (CSV etc.) with the bearer token and hand it to the browser as a download. */
export async function download(path: string, filename: string, query?: Query) {
  const t = getToken()
  let res: Response
  try {
    res = await fetch(buildUrl(path, query), { headers: t ? { Authorization: `Bearer ${t}` } : {}, cache: 'no-store' })
  } catch {
    throw new ApiError(-1, '无法连接后端服务（Java :8080），请确认后端已启动')
  }
  if (!res.ok || (res.headers.get('content-type') || '').includes('application/json')) {
    let code = res.status
    let msg = `HTTP ${res.status}`
    try {
      const j = (await res.json()) as T.ApiEnvelope<unknown>
      code = j.code
      msg = j.message || ERROR_TEXT[j.code] || msg
    } catch {
      /* not json */
    }
    if (code === 1002 || res.status === 401) redirectToLogin()
    throw new ApiError(code, msg, res.status)
  }
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const get = <R>(p: string, query?: Query, auth = true) => request<R>('GET', p, { query, auth })
const post = <R>(p: string, body?: unknown, auth = true) => request<R>('POST', p, { body: body ?? {}, auth })
const put = <R>(p: string, body?: unknown) => request<R>('PUT', p, { body: body ?? {} })
const del = <R>(p: string) => request<R>('DELETE', p)
const patch = <R>(p: string, body?: unknown) => request<R>('PATCH', p, { body: body ?? {} })

/** Accepts either a bare array, a Page, or an object wrapping a list. */
export function asList<X>(data: unknown, ...keys: string[]): X[] {
  if (!data) return []
  if (Array.isArray(data)) return data as X[]
  if (typeof data === 'object') {
    const o = data as Record<string, unknown>
    for (const k of [...keys, 'records', 'items', 'list', 'points', 'events', 'data']) {
      if (Array.isArray(o[k])) return o[k] as X[]
    }
  }
  return []
}
export function asPage<X>(data: unknown): T.Page<X> {
  if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray((data as T.Page<X>).records)) {
    return data as T.Page<X>
  }
  const list = asList<X>(data)
  return { records: list, page: 1, pageSize: list.length, total: list.length, pages: 1 }
}

const s = encodeURIComponent

// ---- Endpoint map (contract §3–§21) -----------------------------------------
export const api = {
  auth: {
    login: (username: string, password: string) =>
      post<T.LoginResult>('/auth/login', { username, password }, false),
    register: (body: T.RegisterRequest) => post<T.RegisterResult>('/auth/register', body, false),
    me: () => get<T.UserBrief>('/auth/me'),
    logout: () => post<unknown>('/auth/logout'),
    changePassword: (oldPassword: string, newPassword: string) => post<void>('/auth/password', { oldPassword, newPassword }),
    resetPassword: (username: string) => post<{ username: string; temporaryPassword: string }>('/auth/password/reset', { username }),
    consent: () => post<T.UserBrief>('/auth/consent'),
    resetDemo: (body: { username: string; startSimulation: boolean; resetConsent: boolean }) =>
      post<{ username: string; finishedSessions: string[]; clearedNotifications: number; consentReset: boolean; newSessionId: string | null }>(
        '/admin/demo/reset',
        body
      )
  },
  users: {
    get: (userId: string) => get<T.UserProfile>(`/users/${s(userId)}`),
    update: (userId: string, body: Partial<T.UserProfile>) => put<T.UserProfile>(`/users/${s(userId)}`, body),
    health: (userId: string) => get<T.HealthProfile>(`/users/${s(userId)}/health-profile`),
    updateHealth: (userId: string, body: Partial<T.HealthProfile>) =>
      put<T.HealthProfile>(`/users/${s(userId)}/health-profile`, body),
    baseline: (userId: string) => get<T.Baseline | null>(`/users/${s(userId)}/baseline`),
    buildBaseline: (userId: string, body: T.BaselineBuildRequest) =>
      post<T.Baseline>(`/users/${s(userId)}/baseline/build`, body)
  },
  devices: {
    list: (q: { page?: number; pageSize?: number; status?: string } = {}) =>
      get<T.Page<T.Device> | T.Device[]>('/devices', { page: 1, pageSize: 50, ...q }),
    get: (id: string) => get<T.Device>(`/devices/${s(id)}`),
    register: (body: T.DeviceRegisterRequest) => post<T.DeviceRegisterResult>('/devices', body),
    update: (id: string, body: Partial<T.Device>) => put<T.Device>(`/devices/${s(id)}`, body),
    bind: (id: string, userId: string) => post<unknown>(`/devices/${s(id)}/bind`, { userId }),
    unbind: (id: string) => post<unknown>(`/devices/${s(id)}/unbind`),
    status: (id: string) => get<T.DeviceRealtimeStatus>(`/devices/${s(id)}/status`)
  },
  subjects: {
    list: (q: { page?: number; pageSize?: number; groupName?: string } = {}) =>
      get<T.Page<T.Subject> | T.Subject[]>('/subjects', { page: 1, pageSize: 20, ...q }),
    get: (id: string) => get<T.Subject>(`/subjects/${s(id)}`),
    create: (body: T.SubjectInput) => post<T.Subject>('/subjects', body),
    update: (id: string, body: T.SubjectInput) => put<T.Subject>(`/subjects/${s(id)}`, body),
    remove: (id: string) => del<unknown>(`/subjects/${s(id)}`)
  },
  notifications: {
    list: (q: { page?: number; pageSize?: number; unreadOnly?: boolean } = {}) =>
      get<T.Page<T.AppNotification>>('/notifications', q),
    unreadCount: () => get<{ unread: number }>('/notifications/unread-count'),
    read: (id: string) => post<{ unread: number }>(`/notifications/${s(id)}/read`),
    readAll: () => post<{ unread: number }>('/notifications/read-all')
  },
  sessions: {
    create: (body: T.CreateSessionRequest) => post<T.SessionStatusResult>('/sessions', body),
    start: (id: string) => post<T.SessionStatusResult>(`/sessions/${s(id)}/start`),
    pause: (id: string) => post<T.SessionStatusResult>(`/sessions/${s(id)}/pause`),
    resume: (id: string) => post<T.SessionStatusResult>(`/sessions/${s(id)}/resume`),
    finish: (id: string) => post<T.SessionStatusResult>(`/sessions/${s(id)}/finish`),
    cancel: (id: string) => post<T.SessionStatusResult>(`/sessions/${s(id)}/cancel`),
    exportWindows: (id: string) => download(`/sessions/${s(id)}/export/windows.csv`, `session-${id}-windows.csv`),
    exportRaw: (id: string, downsample = 1) =>
      download(`/sessions/${s(id)}/export/raw.csv`, `session-${id}-raw${downsample > 1 ? `-ds${downsample}` : ''}.csv`, { downsample }),
    remove: (id: string) => del<unknown>(`/sessions/${s(id)}`),
    get: (id: string) => get<T.SessionDetail>(`/sessions/${s(id)}`),
    list: (q: { page?: number; pageSize?: number; status?: string; userId?: string; pinned?: boolean; archived?: boolean } = {}) =>
      get<T.Page<T.SessionDetail>>('/sessions', { page: 1, pageSize: 20, ...q }),
    update: (id: string, body: { title?: string; pinned?: boolean; archived?: boolean }) => patch<T.SessionDetail>(`/sessions/${s(id)}`, body),
    startSimulation: (id: string, body: T.SimulationRequest) =>
      post<T.SimulationResult>(`/sessions/${s(id)}/simulation`, body),
    stopSimulation: (id: string) => del<T.SimulationResult>(`/sessions/${s(id)}/simulation`),
    importEmg: (id: string, file: File, samplingRate: number) => {
      const form = new FormData()
      form.append('file', file)
      form.append('sessionId', id)
      form.append('samplingRate', String(samplingRate))
      return request<T.EmgImportResult>('POST', '/emg/import', { form })
    },
    emgMetadata: (id: string) => get<T.EmgMetadata>(`/sessions/${s(id)}/emg/metadata`),
    emgSegment: (id: string, startMs: number, durationMs: number, downsample = 4) =>
      get<T.EmgSegment>(`/sessions/${s(id)}/emg/segment`, { startMs, durationMs, downsample }),
    realtime: (id: string) => get<T.RealtimeState>(`/sessions/${s(id)}/realtime`),
    analysis: (id: string, q: { page?: number; pageSize?: number; startTime?: string | number; endTime?: string | number } = {}) =>
      get<T.Page<T.AnalysisWindow>>(`/sessions/${s(id)}/analysis`, { page: 1, pageSize: 100, ...q }),
    analysisLatest: (id: string) => get<T.AnalysisWindow | null>(`/sessions/${s(id)}/analysis/latest`),
    analysisSummary: (id: string) => get<T.AnalysisSummary>(`/sessions/${s(id)}/analysis/summary`),
    spectrogram: (id: string, q: { channel?: string | null; columns?: number } = {}) =>
      get<T.Spectrogram>(`/sessions/${s(id)}/spectrogram`, q),
    signalQualityLatest: (id: string) => get<T.SignalQuality | null>(`/sessions/${s(id)}/signal-quality/latest`),
    signalQualityTimeline: (id: string) =>
      get<T.SignalQualityPoint[] | { points: T.SignalQualityPoint[] }>(`/sessions/${s(id)}/signal-quality/timeline`),
    baselineComparison: (id: string) => get<T.BaselineComparison | null>(`/sessions/${s(id)}/baseline-comparison`),
    fatigueTimeline: (id: string) => get<T.FatigueTimeline>(`/sessions/${s(id)}/fatigue-timeline`),
    riskLatest: (id: string) => get<T.RiskLatest | null>(`/sessions/${s(id)}/risk/latest`),
    riskTimeline: (id: string) =>
      get<T.RiskTimelinePoint[] | { points: T.RiskTimelinePoint[] }>(`/sessions/${s(id)}/risk/timeline`),
    riskForecast: (id: string) => get<T.RiskForecast>(`/sessions/${s(id)}/risk/forecast`),
    riskEvents: (id: string) => get<T.RiskEvent[] | T.Page<T.RiskEvent>>(`/sessions/${s(id)}/risk-events`),
    interventions: (id: string) => get<T.Intervention[] | T.Page<T.Intervention>>(`/sessions/${s(id)}/interventions`),
    createIntervention: (id: string, body: T.InterventionCreateRequest) =>
      post<T.Intervention>(`/sessions/${s(id)}/interventions`, body),
    report: (id: string) => get<T.SessionReport>(`/sessions/${s(id)}/report`),
    aiReport: (id: string) => post<T.AiReport>(`/sessions/${s(id)}/report/ai-generate`),
    replay: (id: string, body: { speed: number; startSecond: number }) => post<T.Replay>(`/sessions/${s(id)}/replay`, body)
  },
  riskEvents: {
    get: (id: string) => get<T.RiskEvent>(`/risk-events/${s(id)}`)
  },
  interventions: {
    start: (id: string) => post<T.Intervention>(`/interventions/${s(id)}/start`),
    complete: (id: string) => post<T.Intervention>(`/interventions/${s(id)}/complete`),
    comparison: (id: string) => get<T.InterventionComparison>(`/interventions/${s(id)}/comparison`)
  },
  reports: {
    daily: (userId: string, date: string) => get<T.DailyReport>('/reports/daily', { userId, date }),
    trend: (userId: string, range: '7d' | '30d') =>
      get<T.TrendReport | T.TrendPoint[]>('/reports/trend', { userId, range })
  },
  replays: {
    pause: (id: string) => post<T.Replay>(`/replays/${s(id)}/pause`),
    resume: (id: string) => post<T.Replay>(`/replays/${s(id)}/resume`),
    stop: (id: string) => post<T.Replay>(`/replays/${s(id)}/stop`),
    seek: (id: string, second: number) => post<T.Replay>(`/replays/${s(id)}/seek`, { second }),
    speed: (id: string, speed: number) => put<T.Replay>(`/replays/${s(id)}/speed`, { speed })
  },
  research: {
    overview: () => get<T.ResearchOverview>('/research/overview'),
    experiments: (q: { page?: number; pageSize?: number } = {}) =>
      get<T.Page<T.Experiment>>('/research/experiments', { page: 1, pageSize: 20, ...q }),
    experiment: (id: string) => get<T.Experiment>(`/research/experiments/${s(id)}`),
    createExperiment: (body: T.ExperimentInput) => post<T.Experiment>('/research/experiments', body),
    updateExperiment: (id: string, body: T.ExperimentInput) => put<T.Experiment>(`/research/experiments/${s(id)}`, body),
    deleteExperiment: (id: string) => del<unknown>(`/research/experiments/${s(id)}`),
    features: (sessionId: string, windowStart?: number, windowEnd?: number) =>
      get<T.FeatureRow[] | T.Page<T.FeatureRow>>(`/research/sessions/${s(sessionId)}/features`, { windowStart, windowEnd }),
    evaluation: (modelId: string) => get<T.Evaluation | null>(`/research/models/${s(modelId)}/evaluation`),
    evaluate: (modelId: string, body: T.EvaluateRequest) => post<T.Evaluation>(`/research/models/${s(modelId)}/evaluate`, body),
    ablation: (modelId: string) => get<T.Ablation>(`/research/models/${s(modelId)}/ablation`),
    datasets: () => get<T.Dataset[] | T.Page<T.Dataset>>('/research/datasets'),
    dataset: (id: string) => get<T.Dataset>(`/research/datasets/${s(id)}`),
    createDataset: (body: Partial<T.Dataset>) => post<T.Dataset>('/research/datasets', body)
  },
  models: {
    list: (q: { page?: number; pageSize?: number } = {}) =>
      get<T.Page<T.ModelInfo> | T.ModelInfo[]>('/models', { page: 1, pageSize: 50, ...q }),
    get: (id: string) => get<T.ModelInfo>(`/models/${s(id)}`),
    register: (body: T.ModelRegisterRequest) => post<T.ModelInfo>('/models', body),
    setProduction: (id: string) => post<T.ModelInfo>(`/models/${s(id)}/production`),
    rollback: (id: string) => post<T.ModelInfo>(`/models/${s(id)}/rollback`),
    compare: (modelIds: string[]) =>
      post<T.ModelCompareItem[] | { models: T.ModelCompareItem[] }>('/models/compare', { modelIds })
  },
  knowledge: {
    chat: (body: T.ChatRequest) => post<T.ChatResult>('/knowledge/chat', body),
    conversations: () => get<T.Conversation[] | T.Page<T.Conversation>>('/knowledge/conversations'),
    conversation: (id: string) => get<T.Conversation>(`/knowledge/conversations/${s(id)}`),
    deleteConversation: (id: string) => del<unknown>(`/knowledge/conversations/${s(id)}`),
    documents: () => get<T.KnowledgeDocument[] | T.Page<T.KnowledgeDocument>>('/knowledge/documents'),
    addDocument: (title: string, content: string) => post<T.KnowledgeDocument>('/knowledge/documents', { title, content }),
    deleteDocument: (id: string) => del<unknown>(`/knowledge/documents/${s(id)}`)
  },
  system: {
    health: () => get<T.SystemHealth>('/system/health', undefined, false),
    info: () => get<T.SystemInfo>('/system/info')
  },
  audit: {
    list: (q: { page?: number; pageSize?: number } = {}) => get<T.Page<T.AuditLog>>('/audit-logs', q)
  },
  coach: {
    /** MetaStudio demonstration videos per intervention type (signed OBS URLs); empty when none is configured */
    videos: () => get<T.CoachVideo[]>('/coach/videos')
  },
  dashboard: {
    summary: () => get<T.DashboardSummary>('/dashboard/summary')
  }
}

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message || ERROR_TEXT[e.code] || '请求失败'
  if (e instanceof Error) return e.message
  return String(e)
}
