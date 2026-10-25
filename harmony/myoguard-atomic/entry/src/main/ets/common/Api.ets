import { http } from '@kit.NetworkKit';

// Thin client for the MyoGuard Java gateway (docs/MyoGuard_完整接口文档_v1.md).
// Every response is { code, message, data, timestamp }; code 0 means success.
// IDs are serialized as strings by the gateway (SafeLongSerializer), so they are typed as string here.

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface Envelope<T> {
  code: number;
  message: string;
  data: T;
}

export interface UserInfo {
  userId: string;
  username: string;
  nickname: string;
  role: string;
}

export interface LoginResult {
  token: string;
  expiresIn: number;
  user: UserInfo;
}

export interface LatestSession {
  sessionId: string;
  status: string;
  sourceType: string;
  riskScore: number | null;
  riskLevel: string | null;
  fatigueProbability: number | null;
  durationSeconds: number | null;
}

export interface DashboardSummary {
  runningSessions: number;
  todaySessions: number;
  todayHighRiskEvents: number;
  latestSession: LatestSession | null;
}

export interface Realtime {
  sessionId: string;
  status: string;
  elapsedSeconds: number | null;
  fatigueProbability: number | null;
  fatigueLabel: string | null;
  riskScore: number | null;
  riskLevel: string | null;
  signalQuality: number | null;
  stage: string | null;
  timeScale: number | null;
  simulationRunning: boolean | null;
}

export interface Intervention {
  interventionId: string;
  sessionId: string;
  type: string;
  title: string;
  content: string;
  durationMinutes: number | null;
  status: string;
}

export interface KnowledgeSource {
  documentId: string | null;
  title: string;
  chunk: string;
  type: string | null;
}

export interface AgentToolCall {
  name: string;
  title: string;
  summary: string;
}

export interface ChatResult {
  conversationId: string;
  answer: string;
  sources: KnowledgeSource[] | null;
  disclaimer: string | null;
  generatedBy: string | null;
  toolCalls: AgentToolCall[] | null;
}

interface ChatBody {
  conversationId: string | null;
  question: string;
  sessionId: string | null;
  includeSessionContext: boolean;
}

interface CreatedSession {
  sessionId: string;
  status: string;
}

interface CreateSessionBody {
  userId: string;
  subjectId: null;
  deviceId: null;
  protocol: string;
  samplingRate: number;
  sourceType: string;
  remarks: string;
  plannedDurationSeconds: number;
}

interface SimulationBody {
  profile: string;
  timeScale: number;
  startSecond: number;
  seed: number;
}

interface LoginBody {
  username: string;
  password: string;
}

const TIMEOUT_MS: number = 8000;
// The gateway waits up to 90 s for the knowledge service (application.yml knowledge read-timeout-ms).
const CHAT_TIMEOUT_MS: number = 95000;

export class MyoGuardApi {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl;
    this.token = token;
  }

  private async call<T>(method: http.RequestMethod, path: string, body?: Object, timeoutMs?: number): Promise<T> {
    const req = http.createHttp();
    const header: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token.length > 0) {
      header['Authorization'] = `Bearer ${this.token}`;
    }
    try {
      const res = await req.request(this.baseUrl + path, {
        method: method,
        header: header,
        extraData: body === undefined ? undefined : JSON.stringify(body),
        expectDataType: http.HttpDataType.STRING,
        usingCache: false,
        connectTimeout: TIMEOUT_MS,
        readTimeout: timeoutMs ?? TIMEOUT_MS
      });
      const text = res.result as string;
      let env: Envelope<T> | null = null;
      try {
        env = JSON.parse(text) as Envelope<T>;
      } catch (e) {
        env = null;
      }
      if (env === null) {
        throw new ApiError(res.responseCode, `HTTP ${res.responseCode}`);
      }
      if (res.responseCode >= 400 || env.code !== 0) {
        throw new ApiError(res.responseCode, env.message ?? `HTTP ${res.responseCode}`);
      }
      return env.data;
    } finally {
      req.destroy();
    }
  }

  login(username: string, password: string): Promise<LoginResult> {
    const body: LoginBody = { username: username, password: password };
    return this.call<LoginResult>(http.RequestMethod.POST, '/auth/login', body);
  }

  dashboard(): Promise<DashboardSummary> {
    return this.call<DashboardSummary>(http.RequestMethod.GET, '/dashboard/summary');
  }

  realtime(sessionId: string): Promise<Realtime> {
    return this.call<Realtime>(http.RequestMethod.GET, `/sessions/${sessionId}/realtime`);
  }

  interventions(sessionId: string): Promise<Intervention[]> {
    return this.call<Intervention[]>(http.RequestMethod.GET, `/sessions/${sessionId}/interventions`);
  }

  startIntervention(interventionId: string): Promise<Intervention> {
    return this.call<Intervention>(http.RequestMethod.POST, `/interventions/${interventionId}/start`);
  }

  completeIntervention(interventionId: string): Promise<Intervention> {
    return this.call<Intervention>(http.RequestMethod.POST, `/interventions/${interventionId}/complete`);
  }

  // Same call as the web assistant: the gateway's health agent picks tools that read this session's data.
  chat(conversationId: string, question: string, sessionId: string): Promise<ChatResult> {
    const body: ChatBody = {
      conversationId: conversationId.length > 0 ? conversationId : null,
      question: question,
      sessionId: sessionId.length > 0 ? sessionId : null,
      includeSessionContext: sessionId.length > 0
    };
    return this.call<ChatResult>(http.RequestMethod.POST, '/knowledge/chat', body, CHAT_TIMEOUT_MS);
  }

  finishSession(sessionId: string): Promise<Object> {
    return this.call<Object>(http.RequestMethod.POST, `/sessions/${sessionId}/finish`);
  }

  // Same three calls as the web workbench's "一键仿真监测" (frontend/src/components/workspace/context.tsx).
  async startSimulatedSession(userId: string): Promise<string> {
    const body: CreateSessionBody = {
      userId: userId,
      subjectId: null,
      deviceId: null,
      protocol: 'PROLONGED_SITTING',
      samplingRate: 1000,
      sourceType: 'SIMULATION',
      remarks: '鸿蒙元服务 · 一键仿真监测',
      plannedDurationSeconds: 3600
    };
    const created = await this.call<CreatedSession>(http.RequestMethod.POST, '/sessions', body);
    await this.call<Object>(http.RequestMethod.POST, `/sessions/${created.sessionId}/start`);
    const sim: SimulationBody = { profile: 'PROLONGED_SITTING', timeScale: 20, startSecond: 0, seed: 42 };
    await this.call<Object>(http.RequestMethod.POST, `/sessions/${created.sessionId}/simulation`, sim);
    return created.sessionId;
  }
}

export function isOpenIntervention(i: Intervention): boolean {
  return i.status === 'SUGGESTED' || i.status === 'PENDING' || i.status === 'IN_PROGRESS' || i.status === 'STARTED';
}
