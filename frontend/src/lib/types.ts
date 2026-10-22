// =============================================================================
// MyoGuard API types — mirrors 《MyoGuard_完整接口文档_v1.md》 v1.1 (frozen).
// All business IDs are strings (snowflake). Times: ISO-8601 for HTTP fields,
// epoch milliseconds for realtime/WS fields.
// Fields not explicitly in the contract are marked optional (`?`).
// =============================================================================

export type ID = string

export interface ApiEnvelope<T> {
  code: number
  message: string
  data: T
  timestamp: number
}

export interface Page<T> {
  records: T[]
  page: number
  pageSize: number
  total: number
  pages: number
}

// ---- Enums ------------------------------------------------------------------
export type SessionStatus = 'CREATED' | 'RUNNING' | 'PAUSED' | 'FINISHED' | 'CANCELLED' | 'ERROR'
export type DeviceStatus = 'ONLINE' | 'OFFLINE' | 'BUSY' | 'ERROR'
export type FatigueLabel = 'NORMAL' | 'FATIGUE' | 'MILD_FATIGUE' | 'SEVERE_FATIGUE'
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH'
/** FES patch (paper Fig.S19): 12 monopolar electrodes CH1..CH12; LEFT / RIGHT = legacy 2-channel sessions. */
export type ChannelType =
  | 'LEFT'
  | 'RIGHT'
  | 'CH1'
  | 'CH2'
  | 'CH3'
  | 'CH4'
  | 'CH5'
  | 'CH6'
  | 'CH7'
  | 'CH8'
  | 'CH9'
  | 'CH10'
  | 'CH11'
  | 'CH12'
export type SourceType = 'DEVICE' | 'SIMULATION' | 'FILE_IMPORT' | 'REPLAY'
export type Role = 'USER' | 'RESEARCHER' | 'ADMIN'
export type FatigueStage =
  | 'NORMAL'
  | 'STABLE'
  | 'MILD_FATIGUE'
  | 'FATIGUE_ACCUMULATION'
  | 'HIGH_RISK'
  | 'RECOVERY'
export type SimulationProfile = 'PROLONGED_SITTING' | 'RECOVERY' | 'NORMAL'
export type ServiceState = 'UP' | 'DOWN' | 'DEGRADED' | 'UNKNOWN' | string
export type DataSource = 'SIMULATED' | 'REAL' | string

export type Channels = Partial<Record<ChannelType, number[]>>

// ---- Auth / User ------------------------------------------------------------
export interface UserBrief {
  userId: ID
  username: string
  nickname?: string
  role: Role
  email?: string
  consentAt?: string | null
}

export interface LoginResult {
  token: string
  expiresIn: number
  user: UserBrief
}

export interface RegisterRequest {
  username: string
  password: string
  nickname?: string
  email?: string
}

export interface RegisterResult {
  userId: ID
  username: string
  nickname?: string
}

export type Gender = 'MALE' | 'FEMALE' | 'OTHER'

export interface UserProfile {
  userId: ID
  username?: string
  nickname?: string
  gender?: Gender | string
  age?: number
  heightCm?: number
  weightKg?: number
  occupation?: string
  role?: Role
  email?: string
}

export interface HealthProfile {
  userId: ID
  averageSittingMinutes?: number
  exerciseFrequencyPerWeek?: number
  lowBackDiscomfort?: boolean
  remarks?: string
}

// ---- Device -----------------------------------------------------------------
export interface Device {
  deviceId: ID
  deviceCode: string
  name?: string
  deviceType?: string
  firmwareVersion?: string
  channelCount?: number
  defaultSamplingRate?: number
  status: DeviceStatus
  battery?: number
  boundUserId?: ID | null
  currentSessionId?: ID | null
  userId?: ID | null
  lastSeen?: string
  createdAt?: string
}

export interface DeviceRegisterRequest {
  deviceCode: string
  name: string
  deviceType: string
  firmwareVersion: string
  channelCount: number
  defaultSamplingRate: number
}

export interface DeviceRegisterResult {
  deviceId: ID
  deviceCode: string
  status: DeviceStatus
  deviceSecret: string
}

export interface DeviceRealtimeStatus {
  deviceId: ID
  status: DeviceStatus
  battery?: number
  signal?: number
  currentSessionId?: ID | null
  lastSeen?: string
  /** HTTP = direct upload, IOTDA = Huawei Cloud IoTDA rule-engine push; null when offline */
  transport?: 'HTTP' | 'IOTDA' | null
}

// ---- Subject ----------------------------------------------------------------
export interface Subject {
  subjectId: ID
  subjectCode: string
  sessionCount?: number
  windowCount?: number
  totalDurationSeconds?: number
  lastSessionId?: ID | null
  lastSessionAt?: string | null
  meanRiskScore?: number | null
  highRiskRatio?: number | null
  gender?: Gender | string
  age?: number
  heightCm?: number
  weightKg?: number
  groupName?: string
  remarks?: string
  createdAt?: string
}
export type SubjectInput = Omit<Subject, 'subjectId' | 'createdAt'>

// ---- Session ----------------------------------------------------------------
export interface CreateSessionRequest {
  userId: ID
  subjectId: ID | null
  deviceId: ID | null
  protocol: string
  samplingRate: number
  channels: ChannelType[]
  sourceType: SourceType
  remarks?: string
  /** virtual seconds; null = until stopped */
  plannedDurationSeconds?: number | null
}

export interface EmgImportResult {
  sessionId: ID
  sampleCount?: number
  durationSeconds?: number
  analysisStatus?: string
}

export interface SessionStatusResult {
  sessionId: ID
  status: SessionStatus
  startTime?: string
  endTime?: string
}

export interface SessionDetail {
  sessionId: ID
  status: SessionStatus
  protocol: string
  samplingRate: number
  channels: ChannelType[]
  durationSeconds?: number
  startTime?: string | null
  endTime?: string | null
  latestRiskScore?: number | null
  latestFatigueProbability?: number | null
  // optional, not explicit in contract
  userId?: ID
  subjectId?: ID | null
  deviceId?: ID
  sourceType?: SourceType
  remarks?: string
  createdAt?: string
  latestRiskLevel?: RiskLevel | null
  simulationRunning?: boolean | null
  analysisStatus?: string | null
  timeScale?: number | null
  plannedDurationSeconds?: number | null
  experimentId?: ID | null
  title?: string | null
  pinned?: boolean
  archived?: boolean
}

export interface SimulationRequest {
  profile: SimulationProfile
  timeScale: number
  startSecond: number
  seed: number
}
export interface SimulationResult {
  sessionId: ID
  running: boolean
  timeScale: number
}

export interface EmgMetadata {
  samplingRate: number
  channels: ChannelType[]
  sampleCount: number
  durationSeconds: number
  storageType: string
  files: { channel: ChannelType; path: string }[]
}

export interface EmgSegment {
  startMs: number
  durationMs: number
  samplingRate: number
  channels: Channels
}

// ---- Features (Python produced keys) ---------------------------------------
export interface FeatureSet {
  rms?: number
  mav?: number
  wl?: number
  zc?: number
  mdf?: number
  mnf?: number
  peakCount?: number
  multiPeakRatio?: number
  psa5to10?: number
  rmsLeft?: number
  rmsRight?: number
  mdfLeft?: number
  mdfRight?: number
  symmetryIndex?: number
  correlation?: number
  [k: string]: number | undefined
}

// ---- Realtime / Analysis ----------------------------------------------------
export interface RealtimeState {
  sessionId: ID
  status: SessionStatus
  elapsedSeconds: number
  fatigueProbability?: number | null
  fatigueLabel?: FatigueLabel | null
  riskScore?: number | null
  riskLevel?: RiskLevel | null
  signalQuality?: number | null
  features?: FeatureSet
}

export interface AnalysisWindow {
  analysisId: ID
  timestamp: number
  windowStartMs: number
  windowEndMs: number
  label: FatigueLabel
  fatigueProbability: number
  confidence: number
  modelVersion: string
  features: FeatureSet
  lowConfidence?: boolean
  sqi?: number
}

export interface Spectrogram {
  sessionId: ID
  channel: string | null
  channels: string[]
  samplingRate: number
  nfft: number
  segmentsPerColumn: number
  fromSecond: number
  toSecond: number
  times: number[]
  freqs: number[]
  power: number[][]
  minDb: number
  maxDb: number
  mdf: number[]
  mnf: number[]
  sourceType?: string
}

export interface AnalysisSummary {
  averageFatigueProbability?: number
  maxFatigueProbability?: number
  fatigueStartSecond?: number | null
  highRiskDurationSeconds?: number
  averageRms?: number
  averageMdf?: number
  averageMultiPeakRatio?: number
  windowCount?: number
}

// ---- Signal quality -----------------------------------------------------------
export type QualityLevel = 'GOOD' | 'FAIR' | 'POOR' | 'BAD' | string
export interface ChannelQuality {
  sqi: number
  contact: QualityLevel
}
export interface SignalQuality {
  sqi: number
  level?: QualityLevel
  contact?: QualityLevel
  powerlineNoise?: number
  baselineDrift?: number
  saturation?: boolean
  motionArtifact?: boolean
  messages?: string[]
  perChannel?: Partial<Record<ChannelType, ChannelQuality>>
  /** electrodes with SQI ≥ 70 / total electrodes (12 for the FES patch) */
  goodChannels?: number
  totalChannels?: number
  timestamp?: number
}

/** Per-electrode indicators carried by FEATURE_UPDATE.data.perChannel (12-channel patch). */
export interface ChannelFeature {
  rms?: number
  mdf?: number
  multiPeakRatio?: number
  peakCount?: number
}
export type ChannelFeatures = Partial<Record<ChannelType, ChannelFeature>>
export interface SignalQualityPoint extends SignalQuality {
  timestamp?: number
  elapsedSecond?: number
}

// ---- Baseline -----------------------------------------------------------------
export interface BaselineMetrics {
  rms?: number
  mdf?: number
  multiPeakRatio?: number
  symmetryIndex?: number
  fatigueProbability?: number
  [k: string]: number | undefined
}
export interface Baseline {
  baselineId: ID
  version: number
  createdAt?: string
  strategy?: string
  sessionIds?: ID[]
  metrics: BaselineMetrics
}
export interface BaselineBuildRequest {
  sessionIds: ID[]
  strategy: 'AVERAGE_NORMAL_WINDOWS' | string
}
export type BaselineChangeKey = 'rmsChangePercent' | 'mdfChangePercent' | 'multiPeakChangePercent' | 'symmetryChangePercent'

export interface BaselineComparison {
  rmsChangePercent?: number | null
  mdfChangePercent?: number | null
  multiPeakChangePercent?: number | null
  symmetryChangePercent?: number | null
  hasBaseline?: boolean
  baselineVersion?: number
  current?: Record<string, number | undefined>
  baseline?: Record<string, number | undefined>
}

// ---- Fatigue timeline --------------------------------------------------------
export interface FatigueTimelinePoint {
  timestamp: number
  elapsedSecond: number
  stage: FatigueStage
  fatigueProbability: number
  riskScore: number
}
export interface FatigueTimeline {
  points: FatigueTimelinePoint[]
}

// ---- Risk ----------------------------------------------------------------------
export interface RiskFactor {
  name: 'FATIGUE_PROBABILITY' | 'MULTI_PEAK_RATIO' | 'SITTING_DURATION' | 'BASELINE_DEVIATION' | string
  value: number
  weight: number
  normalized?: number
  contribution?: number
}
export interface RiskLatest {
  riskScore: number
  riskLevel: RiskLevel
  timestamp: number
  factors: RiskFactor[]
}
export interface RiskTimelinePoint {
  timestamp: number
  elapsedSecond?: number
  riskScore: number
  riskLevel?: RiskLevel
}
/** GET /sessions/{id}/risk/forecast — Pangu forecast; shown only when available (configured + validated). */
export interface RiskForecast {
  available: boolean
  reason?: 'DISABLED' | 'NOT_VALIDATED' | 'INSUFFICIENT_HISTORY' | 'ALREADY_HIGH' | 'SERVICE_ERROR'
  provider: 'PANGU_PREDICT'
  model?: string
  minutesToHigh?: number | null
  beyondHorizon?: boolean
  horizonMinutes?: number
  maeMinutes?: number | null
  sourceType?: string
  needMinutes?: number
}
export interface RiskEvent {
  riskEventId: ID
  sessionId?: ID
  level?: RiskLevel
  riskLevel?: RiskLevel
  riskScore?: number
  code?: string
  title?: string
  message?: string
  status?: string
  startTime?: string
  endTime?: string
  createdAt?: string
  timestamp?: number
  elapsedSecond?: number
  factors?: RiskFactor[]
  interventionId?: ID | null
}

// ---- Intervention ---------------------------------------------------------------
export type InterventionStatus = 'SUGGESTED' | 'PENDING' | 'IN_PROGRESS' | 'STARTED' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | string
export interface Intervention {
  interventionId: ID
  sessionId?: ID
  riskEventId?: ID | null
  type: string
  title: string
  content: string
  durationMinutes?: number
  status: InterventionStatus
  source?: 'AUTO' | 'MANUAL' | string
  createdAt?: string
  startTime?: string | null
  endTime?: string | null
  startedAt?: string | null
  completedAt?: string | null
}
export interface InterventionCreateRequest {
  type: string
  title: string
  content: string
  durationMinutes: number
}
export interface InterventionSnapshot {
  riskScore?: number
  fatigueProbability?: number
  rmsChangePercent?: number
  symmetryIndex?: number
  [k: string]: number | undefined
}
export interface InterventionComparison {
  before: InterventionSnapshot
  after: InterventionSnapshot
  improvement: InterventionSnapshot
  beforeWindows?: number
  afterWindows?: number
  afterSource?: 'AFTER_COMPLETION_60S' | 'LATEST_AVAILABLE' | 'NONE' | string
}

// ---- Report -----------------------------------------------------------------------
export interface SessionReport {
  sessionId: ID
  durationSeconds: number
  averageRisk: number
  maxRisk: number
  averageFatigueProbability: number
  highRiskDurationSeconds: number
  fatigueStartSecond?: number | null
  keyFindings: string[]
  interventionSummary: unknown[]
  startTime?: string
  endTime?: string
}
export interface AiReport {
  text: string
  generatedBy: string
  disclaimer?: string
}
export interface DailyReport {
  date?: string
  userId?: ID
  sessionCount?: number
  totalDurationSeconds?: number
  averageRisk?: number
  maxRisk?: number
  averageFatigueProbability?: number
  highRiskEvents?: number
  interventionCount?: number
  sessions?: SessionDetail[]
  [k: string]: unknown
}
export interface TrendPoint {
  date: string
  sessionCount?: number
  totalDurationSeconds?: number
  averageRisk?: number
  maxRisk?: number
  averageFatigueProbability?: number
  highRiskEvents?: number
  [k: string]: unknown
}
export interface TrendReport {
  range?: string
  points: TrendPoint[]
}

// ---- Replay -------------------------------------------------------------------------
export type ReplayStatus = 'RUNNING' | 'PAUSED' | 'STOPPED' | 'FINISHED' | string
export interface Replay {
  replayId: ID
  sessionId: ID
  speed: number
  status: ReplayStatus
  positionSecond?: number
}

// ---- Research --------------------------------------------------------------------------
export interface Experiment {
  experimentId: ID
  name: string
  protocol: string
  description?: string
  datasetVersion?: string
  createdAt?: string
  subjects?: Subject[]
  sessions?: SessionDetail[]
  models?: ModelInfo[]
  evaluation?: Partial<Evaluation> | null
  evaluations?: Partial<Evaluation>[]
  subjectCount?: number
  sessionCount?: number
}
export interface ExperimentInput {
  name: string
  protocol: string
  description: string
  datasetVersion: string
}
export interface Dataset {
  datasetId: ID
  name?: string
  version?: string
  datasetVersion?: string
  path?: string
  sampleCount?: number
  windowCount?: number
  windows?: number
  subjects?: number
  labelDistribution?: Record<string, number>
  dataSource?: DataSource
  description?: string
  createdAt?: string
}
export interface ResearchOverview {
  subjectCount?: number
  sessionCount?: number
  windowCount?: number
  experimentCount?: number
  datasetCount?: number
  modelCount?: number
  labelDistribution?: Record<string, number>
  dataSource?: DataSource
  [k: string]: unknown
}
export interface EvaluationFold {
  fold: number
  accuracy?: number
  f1?: number
  score?: number
}
export interface Evaluation {
  accuracy: number
  precision: number
  recall: number
  f1: number
  auc: number
  confusionMatrix: number[][] // [[TN, FP], [FN, TP]]
  folds: EvaluationFold[]
  dataSource: DataSource
  modelVersion?: string
  evaluatedAt?: string
  status?: string
}
export interface EvaluateRequest {
  folds: number
  useSmote: boolean
}
export interface AblationCombination {
  code: string // e.g. "A2+B2+C2"
  truePositive: number | null // TPR (fatigue recall)
  trueNegative: number | null // TNR (non-fatigue recall)
  accuracy: number | null
  available: boolean
}
export interface Ablation {
  combinations: AblationCombination[]
  dataSource?: DataSource
  modelVersion?: string
}
export interface FeatureRow {
  [k: string]: unknown
  features?: FeatureSet
  windowStartMs?: number
  windowEndMs?: number
  timestamp?: number
  label?: FatigueLabel
  fatigueProbability?: number
}

// ---- Model center ------------------------------------------------------------------------
export interface ModelMetrics {
  accuracy?: number
  precision?: number
  recall?: number
  f1?: number
  auc?: number
  [k: string]: number | undefined
}
export interface ModelInfo {
  modelId: ID
  name: string
  version: string
  framework: string
  task?: string
  architecture?: string
  fusion?: string
  modelPath?: string
  datasetVersion?: string
  dataSource?: DataSource
  windowSize?: number | string
  metrics?: ModelMetrics
  production?: boolean
  isProduction?: boolean
  status?: string
  createdAt?: string
  trainedAt?: string
}
export interface ModelRegisterRequest {
  name: string
  version: string
  framework: string
  task: string
  modelPath: string
  datasetVersion: string
  metrics: ModelMetrics
}
export interface ModelCompareItem {
  [k: string]: unknown
  accuracy?: number
  precision?: number
  recall?: number
  f1?: number
  auc?: number
  metrics?: ModelMetrics
  modelId: ID
  version?: string
  name?: string
  dataSource?: DataSource
}

// ---- Knowledge --------------------------------------------------------------------------------
export interface KnowledgeSource {
  documentId?: string
  title: string
  chunk: string
  score?: number
  /** "tool": data the health agent queried (documentId "tool:<name>"), otherwise a knowledge-base chunk */
  type?: string
}
export interface AgentToolCall {
  name: string
  title: string
  summary: string
}
export interface CoachVideo {
  type: string
  url: string
  source: 'OBS' | 'URL' | string
  provider?: string
}
export interface ChatRequest {
  conversationId: ID | null
  question: string
  sessionId: ID | null
  includeSessionContext: boolean
}
export interface ChatResult {
  conversationId: ID
  answer: string
  sources: KnowledgeSource[]
  disclaimer?: string
  generatedBy?: string
  toolCalls?: AgentToolCall[]
}
export interface ConversationMessage {
  role: 'user' | 'assistant'
  content: string
  sources?: KnowledgeSource[]
  generatedBy?: string
  createdAt?: string
}
export interface Conversation {
  conversationId: ID
  title?: string
  createdAt?: string
  updatedAt?: string
  messageCount?: number
  messages?: ConversationMessage[]
}
export interface KnowledgeDocument {
  documentId: ID
  title: string
  status?: string
  chunkCount?: number
  createdAt?: string
  source?: string
}

// ---- System ---------------------------------------------------------------------------------------
export interface SystemHealth {
  java: ServiceState
  mysql: ServiceState
  redis: ServiceState
  pythonAi: ServiceState
  knowledge: ServiceState
  [k: string]: ServiceState
}
export type SystemInfo = Record<string, unknown>
export interface DashboardSummary {
  onlineDevices: number
  runningSessions: number
  todaySessions: number
  todayHighRiskEvents: number
  latestSession?: {
    sessionId: ID
    riskScore?: number | null
    riskLevel?: RiskLevel | null
    fatigueProbability?: number | null
    status?: SessionStatus
  } | null
  productionModel?: string | null
  services?: Partial<SystemHealth>
}

// ---- WebSocket ------------------------------------------------------------------------------------
export interface WsEnvelope<T extends string, D> {
  type: T
  sessionId: ID
  timestamp?: number
  data: D
}
export interface EmgFrameData {
  samplingRate: number
  channels: Channels
}
export interface AiResultData {
  label: FatigueLabel
  fatigueProbability: number
  confidence: number
  modelVersion: string
  windowStartMs?: number
  windowEndMs?: number
  elapsedSecond?: number
  stage?: FatigueStage
  lowConfidence?: boolean
}
export type FeatureUpdateData = FeatureSet
export interface RiskUpdateData {
  riskScore: number
  riskLevel: RiskLevel
}
export type SignalQualityData = SignalQuality
export interface AuditLog {
  auditId: ID
  actorId?: ID
  actorName?: string
  actorRole?: Role | string
  action: 'VIEW' | 'SET_PRODUCTION' | 'ROLLBACK' | string
  targetType?: 'SESSION' | 'USER' | 'MODEL' | string
  targetId?: ID | null
  targetUserId?: ID | null
  createdAt?: string
}

export interface AppNotification {
  notificationId: ID
  type: 'RISK' | 'SESSION_FINISHED' | string
  level?: RiskLevel | 'INFO' | string
  title: string
  message?: string
  sessionId?: ID | null
  read: boolean
  repeatCount?: number
  updatedAt?: string
  createdAt?: string
}

export interface AlertData {
  level: RiskLevel | 'INFO' | 'WARN' | string
  code: string
  title: string
  message: string
  interventionId?: ID | null
  riskEventId?: ID | null
}
export interface SessionStatusData {
  status: SessionStatus
}
export interface ReplayFrameData {
  replayId: ID
  speed: number
  positionSecond: number
  channels: Channels
  samplingRate?: number
  fatigueProbability?: number
  riskScore?: number
  riskLevel?: RiskLevel
  status?: ReplayStatus
}

export type WsMessage =
  | WsEnvelope<'EMG_FRAME', EmgFrameData>
  | WsEnvelope<'AI_RESULT', AiResultData>
  | WsEnvelope<'FEATURE_UPDATE', FeatureUpdateData>
  | WsEnvelope<'RISK_UPDATE', RiskUpdateData>
  | WsEnvelope<'SIGNAL_QUALITY', SignalQualityData>
  | WsEnvelope<'ALERT', AlertData>
  | WsEnvelope<'SESSION_STATUS', SessionStatusData>
  | WsEnvelope<'REPLAY_FRAME', ReplayFrameData>
