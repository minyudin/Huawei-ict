import { common } from '@kit.AbilityKit';
import { Intervention, isOpenIntervention, MyoGuardApi } from '../common/Api';
import { Store } from '../common/Store';
import { INK, INK_MUTED, PAPER, RISK_RED, RULE, TEAL_DEEP } from '../common/Theme';

class RouteParams {
  sessionId: string = '';
}

@Entry
@Component
struct InterventionPage {
  @State iv: Intervention | null = null;
  @State remaining: number = 0;
  @State done: boolean = false;
  @State error: string = '';
  @State busy: boolean = false;
  private api: MyoGuardApi | null = null;
  private sessionId: string = '';
  private timer: number = -1;

  aboutToAppear(): void {
    const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext;
    const store = new Store(ctx);
    this.api = new MyoGuardApi(store.baseUrl(), store.token());
    const params = this.getUIContext().getRouter().getParams() as RouteParams;
    this.sessionId = params?.sessionId ?? '';
    this.load();
  }

  aboutToDisappear(): void {
    this.stopTimer();
  }

  private async load(): Promise<void> {
    try {
      const all = await (this.api as MyoGuardApi).interventions(this.sessionId);
      const open = all.filter((i: Intervention) => isOpenIntervention(i));
      this.iv = open.length > 0 ? open[0] : null;
      if (this.iv !== null) {
        this.remaining = Math.round((this.iv.durationMinutes ?? 2) * 60);
      }
    } catch (e) {
      this.error = `加载干预失败：${(e as Error).message}`;
    }
  }

  private stopTimer(): void {
    if (this.timer >= 0) {
      clearInterval(this.timer);
      this.timer = -1;
    }
  }

  private async start(): Promise<void> {
    if (this.iv === null) {
      return;
    }
    this.busy = true;
    try {
      this.iv = await (this.api as MyoGuardApi).startIntervention(this.iv.interventionId);
      this.timer = setInterval(() => {
        if (this.remaining > 0) {
          this.remaining -= 1;
        } else {
          this.stopTimer();
        }
      }, 1000);
    } catch (e) {
      this.error = `开始失败：${(e as Error).message}`;
    } finally {
      this.busy = false;
    }
  }

  private async complete(): Promise<void> {
    if (this.iv === null) {
      return;
    }
    this.busy = true;
    try {
      await (this.api as MyoGuardApi).completeIntervention(this.iv.interventionId);
      this.stopTimer();
      this.done = true;
    } catch (e) {
      this.error = `完成失败：${(e as Error).message}`;
    } finally {
      this.busy = false;
    }
  }

  private clock(): string {
    const m = Math.floor(this.remaining / 60).toString().padStart(2, '0');
    const s = (this.remaining % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  build() {
    Column() {
      Text('返回').fontSize(14).fontColor(TEAL_DEEP).onClick(() => { this.getUIContext().getRouter().back(); })

      if (this.done) {
        Text('干预已完成').fontSize(22).fontColor(INK).margin({ top: 48 })
        Text('后端会对比干预前后的风险，结果可在工作台的会话复盘中查看').fontSize(13).fontColor(INK_MUTED).margin({ top: 8 })
      } else if (this.iv === null) {
        Text(this.error.length > 0 ? '' : '当前没有待执行的干预').fontSize(18).fontColor(INK).margin({ top: 48 })
      } else {
        Text('干预动作').fontSize(13).fontColor(INK_MUTED).margin({ top: 32 })
        Text(this.iv.title).fontSize(24).fontColor(INK).margin({ top: 6 })
        Text(this.iv.content).fontSize(15).fontColor(INK).opacity(0.8).lineHeight(24).margin({ top: 16 })
        Divider().color(RULE).margin({ top: 24, bottom: 24 })
        Text(this.clock()).fontSize(56).fontColor(TEAL_DEEP).width('100%').textAlign(TextAlign.Center)
        Blank()
        if (this.iv.status === 'IN_PROGRESS' || this.iv.status === 'STARTED') {
          Button(this.busy ? '提交中…' : '完成').width('100%').backgroundColor(TEAL_DEEP).enabled(!this.busy)
            .onClick(() => { this.complete(); })
        } else {
          Button(this.busy ? '提交中…' : '开始').width('100%').backgroundColor(TEAL_DEEP).enabled(!this.busy)
            .onClick(() => { this.start(); })
        }
      }
      if (this.error.length > 0) {
        Text(this.error).fontSize(12).fontColor(RISK_RED).margin({ top: 12 })
      }
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .height('100%')
    .padding({ left: 24, right: 24, top: 48, bottom: 32 })
    .backgroundColor(PAPER)
  }
}
