// Brand colours from docs/HANDOFF.md §3.1: risk uses the teal ramp, only HIGH uses the soft red.
export const INK: string = '#141414';
export const INK_MUTED: string = '#8A8780';
export const PAPER: string = '#FBFAF7';
export const RULE: string = '#E6E2D9';
export const TEAL: string = '#50B9AF';
export const TEAL_DEEP: string = '#2F7F78';
export const TEAL_LIGHT: string = '#94D4C6';
export const RISK_RED: string = '#B8625C';

export function riskColor(level: string | null): string {
  if (level === 'HIGH') {
    return RISK_RED;
  }
  if (level === 'MEDIUM') {
    return TEAL_DEEP;
  }
  if (level === 'LOW') {
    return TEAL;
  }
  return INK_MUTED;
}

export function riskText(level: string | null): string {
  if (level === 'HIGH') {
    return '高风险';
  }
  if (level === 'MEDIUM') {
    return '中风险';
  }
  if (level === 'LOW') {
    return '低风险';
  }
  return '暂无数据';
}

const STAGE_TEXT: Record<string, string> = {
  'NORMAL': '非疲劳',
  'STABLE': '稳定',
  'MILD_FATIGUE': '轻度疲劳',
  'FATIGUE_ACCUMULATION': '疲劳累积',
  'HIGH_RISK': '高风险',
  'RECOVERY': '恢复'
};

export function stageText(stage: string | null): string {
  if (stage === null) {
    return '—';
  }
  const t: string | undefined = STAGE_TEXT[stage];
  return t === undefined ? stage : t;
}

export function minutesText(seconds: number | null): string {
  if (seconds === null || seconds < 0) {
    return '—';
  }
  return `${Math.floor(seconds / 60)} 分钟`;
}
