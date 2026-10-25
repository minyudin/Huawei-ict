import { common } from '@kit.AbilityKit';
import { ApiError, DashboardSummary, Intervention, isOpenIntervention, MyoGuardApi, Realtime } from '../common/Api';
import { cardFromState, pushToForms } from '../common/CardData';
import { DEFAULT_BASE_URL, Store } from '../common/Store';
import { INK, INK_MUTED, minutesText, PAPER, RISK_RED, RULE, riskColor, riskText, stageText, TEAL, TEAL_DEEP } from '../common/Theme';
import { promptAction } from '@kit.ArkUI';

const POLL_MS: number = 3000;

class InterventionParams {
  sessionId: string = '';
}

class AssistantParams {
  sessionId: string = '';
  question: string = '';
}

@Entry
@Component
struct Index {
  @State loggedIn: boolean = false;
  @State baseUrl: string = DEFAULT_BASE_URL;
  @State username: string = 'demo';
  @State password: string = '';
  @State nickname: string = '';
  @State error: string = '';
  @State busy: boolean = false;
  @State summary: DashboardSummary | null = null;
  @State rt: Realtime | null = null;
  @State openIvs: Intervention[] = [];
  @StorageLink('myoguard.launchTarget') launchTarget: string = 'risk';
  @StorageLink('myoguard.launchQuestion') launchQuestion: string = '';
  private store: Store | null = null;
  private timer: number = -1;
  private lastLevel: string = '';
  private notifiedIvId: string = '';

  aboutToAppear(): void {
    const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext;
    this.store = new Store(ctx);
    this.baseUrl = this.store.baseUrl();
    this.nickname = this.store.nickname();
    this.loggedIn = this.store.token().length > 0;
    if (this.loggedIn) {
      this.startPolling();
    }
  }

  aboutToDisappear(): void {
    this.stopPolling();
  }

  onPageShow(): void {
    if (this.loggedIn && this.timer < 0) {
      this.startPolling();
    }
  }

  onPageHide(): void {
    this.stopPolling();
  }

  private api(): MyoGuardApi {
    const s = this.store as Store;
    return new MyoGuardApi(s.baseUrl(), s.token());
  }

  private startPolling(): void {
    this.poll();
    this.timer = setInterval(() => this.poll(), POLL_MS);
  }

  private stopPolling(): void {
    if (this.timer >= 0) {
      clearInterval(this.timer);
      this.timer = -1;
    }
  }

  private async poll(): Promise<void> {
    try {
      const api = this.api();
      const summary = await api.dashboard();
      this.summary = summary;
      const s = summary.latestSession;
      if (s !== null && s.status === 'RUNNING') {
        this.rt = await api.realtime(s.sessionId);
        const all = await api.interventions(s.sessionId);
        this.openIvs = all.filter((i: Intervention) => isOpenIntervention(i));
      } else {
        this.rt = null;
        this.openIvs = [];
      }
      this.error = '';
      this.remind();
      pushToForms(this.store as Store, cardFromState(summary, this.openIvs));
      this.handleLaunchTarget();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await this.logout();
        this.error = '登录已过期，请重新登录';
        return;
      }
      this.error = `连接网关失败：${(e as Error).message}`;
    }
  }

  // In-app reminder when risk turns HIGH or the backend raises a new intervention.
  private remind(): void {
    const level = this.rt?.riskLevel ?? '';
    const iv = this.openIvs.length > 0 ? this.openIvs[0] : null;
    if (iv !== null && iv.status === 'SUGGESTED' && iv.interventionId !== this.notifiedIvId) {
      this.notifiedIvId = iv.interventionId;
      this.getUIContext().getPromptAction().showDialog({
        title: level === 'HIGH' ? '腰肌高风险' : '建议干预',
        message: `${iv.title}\n${iv.content}`,
        buttons: [{ text: '稍后', color: INK_MUTED }, { text: '去干预', color: TEAL_DEEP }]
      }).then((r: promptAction.ShowDialogSuccessResponse) => {
        if (r.index === 1) {
          this.openIntervention();
        }
      }).catch(() => {});
    } else if (level === 'HIGH' && this.lastLevel !== 'HIGH') {
      this.getUIContext().getPromptAction().showToast({ message: '腰肌风险已升至高风险，建议起身活动' });
    }
    this.lastLevel = level;
  }

  private handleLaunchTarget(): void {
    if (this.launchTarget === 'intervention') {
      this.launchTarget = 'risk';
      if (this.openIvs.length > 0) {
        this.openIntervention();
      }
    } else if (this.launchTarget === 'assistant') {
      this.launchTarget = 'risk';
      const q = this.launchQuestion;
      this.launchQuestion = '';
      this.openAssistant(q);
    }
  }

  private openAssistant(question: string): void {
    const s = this.summary?.latestSession;
    const params = new AssistantParams();
    params.sessionId = s !== null && s !== undefined && s.status === 'RUNNING' ? s.sessionId : '';
    params.question = question;
    this.getUIContext().getRouter().pushUrl({ url: 'pages/Assistant', params: params });
  }

  private openIntervention(): void {
    const s = this.summary?.latestSession;
    if (s === null || s === undefined) {
      return;
    }
    const params = new InterventionParams();
    params.sessionId = s.sessionId;
    this.getUIContext().getRouter().pushUrl({ url: 'pages/Intervention', params: params });
  }

  private async login(): Promise<void> {
    this.busy = true;
    this.error = '';
    try {
      const url = this.baseUrl.trim();
      const res = await new MyoGuardApi(url, '').login(this.username.trim(), this.password);
      await (this.store as Store).saveLogin(url, res.token, res.user.userId, res.user.nickname ?? res.user.username);
      this.nickname = (this.store as Store).nickname();
      this.password = '';
      this.loggedIn = true;
      this.startPolling();
    } catch (e) {
      this.error = `登录失败：${(e as Error).message}`;
    } finally {
      this.busy = false;
    }
  }

  private async logout(): Promise<void> {
    this.stopPolling();
    await (this.store as Store).clearLogin();
    this.loggedIn = false;
    this.summary = null;
    this.rt = null;
    this.openIvs = [];
    pushToForms(this.store as Store, cardFromState(null, []));
  }

  private async startSession(): Promise<void> {
    this.busy = true;
    try {
      await this.api().startSimulatedSession((this.store as Store).userId());
      await this.poll();
    } catch (e) {
      this.error = `开始监测失败：${(e as Error).message}`;
    } finally {
      this.busy = false;
    }
  }

  private async finishSession(): Promise<void> {
    const s = this.summary?.latestSession;
    if (s === null || s === undefined) {
      return;
    }
    this.busy = true;
    try {
      await this.api().finishSession(s.sessionId);
      await this.poll();
    } catch (e) {
      this.error = `结束监测失败：${(e as Error).message}`;
    } finally {
      this.busy = false;
    }
  }

  @Builder
  metric(label: string, value: string) {
    Column() {
      Text(label).fontSize(12).fontColor(INK_MUTED)
      Text(value).fontSize(18).fontColor(INK).margin({ top: 4 })
    }
    .alignItems(HorizontalAlign.Start)
    .layoutWeight(1)
  }

  @Builder
  loginView() {
    Column({ space: 12 }) {
      Text('登录 MyoGuard').fontSize(22).fontColor(INK)
      Text('使用工作台同一账号').fontSize(13).fontColor(INK_MUTED)
      TextInput({ text: this.baseUrl, placeholder: '网关地址，如 http://<host>/api/v1' })
        .onChange((v: string) => { this.baseUrl = v; })
      TextInput({ text: this.username, placeholder: '用户名' })
        .onChange((v: string) => { this.username = v; })
      TextInput({ text: this.password, placeholder: '密码' })
        .type(InputType.Password)
        .onChange((v: string) => { this.password = v; })
      Button(this.busy ? '登录中…' : '登录')
        .width('100%')
        .backgroundColor(TEAL_DEEP)
        .enabled(!this.busy)
        .onClick(() => { this.login(); })
    }
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  riskView() {
    Column() {
      Row() {
        Text(this.nickname.length > 0 ? `${this.nickname}，你好` : 'MyoGuard').fontSize(14).fontColor(INK_MUTED)
        Blank()
        Text('问 AI').fontSize(13).fontColor(TEAL_DEEP).margin({ right: 16 }).onClick(() => { this.openAssistant(''); })
        Text('退出').fontSize(13).fontColor(TEAL_DEEP).onClick(() => { this.logout(); })
      }
      .width('100%')

      if (this.rt !== null) {
        Text('当前风险').fontSize(13).fontColor(INK_MUTED).margin({ top: 24 })
        Row() {
          Text(this.rt.riskScore === null ? '—' : Math.round(this.rt.riskScore).toString())
            .fontSize(64)
            .fontWeight(FontWeight.Medium)
            .fontColor(riskColor(this.rt.riskLevel))
          Text(riskText(this.rt.riskLevel))
            .fontSize(18)
            .fontColor(riskColor(this.rt.riskLevel))
            .margin({ left: 8, bottom: 12 })
        }
        .alignItems(VerticalAlign.Bottom)

        Divider().color(RULE).margin({ top: 16, bottom: 16 })
        Row() {
          this.metric('疲劳阶段', stageText(this.rt.stage))
          this.metric('已监测（仿真时间）', minutesText(this.rt.elapsedSeconds))
        }
        .width('100%')
        Row() {
          this.metric('疲劳概率', this.rt.fatigueProbability === null ? '—' : `${Math.round(this.rt.fatigueProbability * 100)}%`)
          this.metric('信号质量', this.rt.signalQuality === null ? '—' : `${Math.round(this.rt.signalQuality * 100)}%`)
        }
        .width('100%')
        .margin({ top: 16 })

        if (this.openIvs.length > 0) {
          Column() {
            Text('建议干预').fontSize(12).fontColor(INK_MUTED)
            Text(this.openIvs[0].title).fontSize(16).fontColor(INK).margin({ top: 4 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(14)
          .margin({ top: 24 })
          .border({ width: 1, color: this.rt.riskLevel === 'HIGH' ? RISK_RED : TEAL, radius: 12 })
          .onClick(() => { this.openIntervention(); })
        }

        Blank()
        Button(this.busy ? '处理中…' : '结束监测')
          .width('100%')
          .backgroundColor(PAPER)
          .fontColor(INK)
          .border({ width: 1, color: RULE })
          .enabled(!this.busy)
          .onClick(() => { this.finishSession(); })
      } else {
        Text('当前没有进行中的监测').fontSize(18).fontColor(INK).margin({ top: 48 })
        Text(this.summary === null ? '正在连接网关…' : `今日已完成 ${this.summary.todaySessions} 次监测`)
          .fontSize(13)
          .fontColor(INK_MUTED)
          .margin({ top: 8 })
        Blank()
        Button(this.busy ? '启动中…' : '开始仿真监测')
          .width('100%')
          .backgroundColor(TEAL_DEEP)
          .enabled(!this.busy && this.summary !== null)
          .onClick(() => { this.startSession(); })
        Text('无硬件时使用仿真数据源，与工作台「一键仿真监测」相同')
          .fontSize(11)
          .fontColor(INK_MUTED)
          .margin({ top: 8 })
      }
    }
    .alignItems(HorizontalAlign.Start)
    .height('100%')
  }

  build() {
    Column() {
      if (this.loggedIn) {
        this.riskView()
      } else {
        this.loginView()
      }
      if (this.error.length > 0) {
        Text(this.error).fontSize(12).fontColor(RISK_RED).margin({ top: 12 })
      }
    }
    .width('100%')
    .height('100%')
    .padding({ left: 24, right: 24, top: 48, bottom: 32 })
    .backgroundColor(PAPER)
  }
}
