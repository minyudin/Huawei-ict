import { common } from '@kit.AbilityKit';
import { AgentToolCall, ChatResult, KnowledgeSource, MyoGuardApi } from '../common/Api';
import { Store } from '../common/Store';
import { INK, INK_MUTED, PAPER, RISK_RED, RULE, TEAL_DEEP } from '../common/Theme';

// Same quick questions as the web assistant (frontend/src/components/workspace/AssistantColumn.tsx).
const SESSION_QUICK: string[] = ['这次会话的风险为什么升高？', '我现在应该做什么？', '左右两侧有差异吗？'];
const GENERAL_QUICK: string[] = ['为什么今天风险比昨天高？', '我这周的状态怎么样？', '给我一个今天的活动计划'];

class RouteParams {
  sessionId: string = '';
  question: string = '';
}

@Observed
class ChatMessage {
  role: string;
  text: string;
  tools: string;
  meta: string;

  constructor(role: string, text: string, tools: string, meta: string) {
    this.role = role;
    this.text = text;
    this.tools = tools;
    this.meta = meta;
  }
}

@Entry
@Component
struct AssistantPage {
  @State messages: ChatMessage[] = [];
  @State input: string = '';
  @State busy: boolean = false;
  @State error: string = '';
  private api: MyoGuardApi | null = null;
  private sessionId: string = '';
  private conversationId: string = '';
  private scroller: Scroller = new Scroller();

  aboutToAppear(): void {
    const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext;
    const store = new Store(ctx);
    this.api = new MyoGuardApi(store.baseUrl(), store.token());
    const params = this.getUIContext().getRouter().getParams() as RouteParams;
    this.sessionId = params?.sessionId ?? '';
    const q = params?.question ?? '';
    if (q.length > 0) {
      this.ask(q);
    }
  }

  private async ask(question: string): Promise<void> {
    const text = question.trim();
    if (text.length === 0 || this.busy) {
      return;
    }
    this.input = '';
    this.error = '';
    this.messages.push(new ChatMessage('user', text, '', ''));
    this.busy = true;
    try {
      const r: ChatResult = await (this.api as MyoGuardApi).chat(this.conversationId, text, this.sessionId);
      this.conversationId = r.conversationId;
      const tools = (r.toolCalls ?? []).map((t: AgentToolCall) => t.title).join('、');
      const docs = (r.sources ?? []).filter((s: KnowledgeSource) =>
        s.type !== 'tool' && !(s.documentId ?? '').startsWith('tool:')).length;
      const meta: string[] = [];
      if (docs > 0) {
        meta.push(`引用 ${docs} 条知识库内容`);
      }
      if (r.generatedBy !== undefined && r.generatedBy !== null) {
        meta.push(r.generatedBy);
      }
      if (r.disclaimer !== undefined && r.disclaimer !== null) {
        meta.push(r.disclaimer);
      }
      this.messages.push(new ChatMessage('assistant', r.answer, tools, meta.join(' · ')));
    } catch (e) {
      this.error = `提问失败：${(e as Error).message}`;
    } finally {
      this.busy = false;
      this.scroller.scrollEdge(Edge.Bottom);
    }
  }

  @Builder
  bubble(m: ChatMessage) {
    Column() {
      if (m.role === 'assistant' && m.tools.length > 0) {
        Text(`查询了：${m.tools}`).fontSize(11).fontColor(TEAL_DEEP).margin({ bottom: 4 })
      }
      Text(m.text).fontSize(15).fontColor(INK).lineHeight(22)
      if (m.meta.length > 0) {
        Text(m.meta).fontSize(11).fontColor(INK_MUTED).margin({ top: 6 })
      }
    }
    .alignItems(HorizontalAlign.Start)
    .padding(12)
    .borderRadius(12)
    .backgroundColor(m.role === 'user' ? '#EAF5F3' : '#FFFFFF')
    .border({ width: m.role === 'user' ? 0 : 1, color: RULE, radius: 12 })
    .margin({ top: 8, left: m.role === 'user' ? 48 : 0, right: m.role === 'user' ? 0 : 24 })
  }

  build() {
    Column() {
      Row() {
        Text('返回').fontSize(14).fontColor(TEAL_DEEP).onClick(() => { this.getUIContext().getRouter().back(); })
        Blank()
        Text('健康助手').fontSize(16).fontColor(INK)
        Blank()
        Text('新对话').fontSize(14).fontColor(TEAL_DEEP).onClick(() => {
          this.conversationId = '';
          this.messages = [];
          this.error = '';
        })
      }
      .width('100%')

      Scroll(this.scroller) {
        Column() {
          if (this.messages.length === 0) {
            Text(this.sessionId.length > 0 ? '会结合当前监测数据回答' : '当前没有进行中的监测，只按知识库回答')
              .fontSize(13).fontColor(INK_MUTED).margin({ top: 24, bottom: 12 })
            ForEach(this.sessionId.length > 0 ? SESSION_QUICK : GENERAL_QUICK, (q: string) => {
              Text(q)
                .fontSize(14)
                .fontColor(TEAL_DEEP)
                .padding({ left: 12, right: 12, top: 8, bottom: 8 })
                .border({ width: 1, color: RULE, radius: 16 })
                .margin({ top: 8 })
                .onClick(() => { this.ask(q); })
            }, (q: string) => q)
          }
          ForEach(this.messages, (m: ChatMessage, i: number) => {
            this.bubble(m)
          }, (m: ChatMessage, i: number) => `${i}`)
          if (this.busy) {
            Text('正在思考…').fontSize(13).fontColor(INK_MUTED).margin({ top: 12 })
          }
          if (this.error.length > 0) {
            Text(this.error).fontSize(12).fontColor(RISK_RED).margin({ top: 12 })
          }
        }
        .alignItems(HorizontalAlign.Start)
        .width('100%')
      }
      .layoutWeight(1)
      .align(Alignment.Top)
      .scrollBar(BarState.Off)
      .margin({ top: 8 })

      Row({ space: 8 }) {
        TextInput({ text: this.input, placeholder: '问问腰肌健康助手' })
          .layoutWeight(1)
          .enterKeyType(EnterKeyType.Send)
          .onChange((v: string) => { this.input = v; })
          .onSubmit(() => { this.ask(this.input); })
        Button('发送')
          .backgroundColor(TEAL_DEEP)
          .enabled(!this.busy && this.input.trim().length > 0)
          .onClick(() => { this.ask(this.input); })
      }
      .width('100%')
      .margin({ top: 8 })

      Text('回答仅供参考，不作为临床诊断依据').fontSize(10).fontColor(INK_MUTED).margin({ top: 6 })
    }
    .width('100%')
    .height('100%')
    .padding({ left: 20, right: 20, top: 48, bottom: 24 })
    .backgroundColor(PAPER)
  }
}
