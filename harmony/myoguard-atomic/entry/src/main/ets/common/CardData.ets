import { formBindingData, formProvider } from '@kit.FormKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { DashboardSummary, Intervention, isOpenIntervention, MyoGuardApi } from './Api';
import { Store } from './Store';
import { minutesText, riskColor, riskText, INK_MUTED } from './Theme';

// Fields bound by @LocalStorageProp in widget/pages/RiskCard.ets. All strings so the card stays logic-free.
export class CardData {
  title: string = 'MyoGuard';
  score: string = '—';
  levelText: string = '未登录';
  meta: string = '打开元服务登录';
  color: string = INK_MUTED;
  openIntervention: string = '0';
  // Preset question sent when the card's「问 AI」button is tapped; picked from the current state.
  aiQuestion: string = '我这周的状态怎么样？';
  updatedAt: string = '';
}

function clock(): string {
  const d = new Date();
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm} 更新`;
}

export function cardFromState(summary: DashboardSummary | null, interventions: Intervention[]): CardData {
  const c = new CardData();
  c.updatedAt = clock();
  const s = summary === null ? null : summary.latestSession;
  if (s === null || s.status !== 'RUNNING') {
    c.score = '—';
    c.levelText = '未在监测';
    c.meta = summary === null ? '连接失败，稍后重试' : `今日 ${summary.todaySessions} 次监测`;
    return c;
  }
  c.score = s.riskScore === null ? '—' : Math.round(s.riskScore).toString();
  c.levelText = riskText(s.riskLevel);
  c.color = riskColor(s.riskLevel);
  c.meta = `已监测 ${minutesText(s.durationSeconds)}`;
  const open = interventions.filter((i: Intervention) => isOpenIntervention(i));
  c.openIntervention = open.length > 0 ? '1' : '0';
  c.aiQuestion = open.length > 0 || s.riskLevel === 'HIGH' ? '我现在应该做什么？' : '我现在的腰肌状态怎么样？';
  if (open.length > 0) {
    c.meta = open[0].title;
  }
  return c;
}

// Used by the FormExtensionAbility, which only lives ~10 s per lifecycle call: one or two short requests.
export async function loadCardData(store: Store): Promise<CardData> {
  if (store.token().length === 0) {
    const c = new CardData();
    c.updatedAt = clock();
    return c;
  }
  const api = new MyoGuardApi(store.baseUrl(), store.token());
  try {
    const summary = await api.dashboard();
    let interventions: Intervention[] = [];
    const s = summary.latestSession;
    if (s !== null && s.status === 'RUNNING') {
      interventions = await api.interventions(s.sessionId);
    }
    return cardFromState(summary, interventions);
  } catch (e) {
    return cardFromState(null, []);
  }
}

export function pushToForms(store: Store, data: CardData): void {
  const binding = formBindingData.createFormBindingData(data);
  store.formIds().forEach((formId: string) => {
    formProvider.updateForm(formId, binding).catch((err: BusinessError) => {
      // 16501001: the form id no longer exists (card removed from the desktop); forget it.
      if (err.code === 16501001) {
        store.removeFormId(formId);
      }
    });
  });
}
