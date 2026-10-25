// Desktop service widget (2*2 and 2*4). Data comes from EntryFormAbility / pages/Index via formProvider.updateForm.
let storage = new LocalStorage();

@Entry(storage)
@Component
struct RiskCard {
  @LocalStorageProp('title') title: string = 'MyoGuard';
  @LocalStorageProp('score') score: string = '—';
  @LocalStorageProp('levelText') levelText: string = '未登录';
  @LocalStorageProp('meta') meta: string = '打开元服务登录';
  @LocalStorageProp('color') color: string = '#8A8780';
  @LocalStorageProp('openIntervention') openIntervention: string = '0';
  @LocalStorageProp('aiQuestion') aiQuestion: string = '我这周的状态怎么样？';
  @LocalStorageProp('updatedAt') updatedAt: string = '';

  build() {
    Column() {
      Row() {
        Text(this.title).fontSize(12).fontColor('#141414').opacity(0.6)
        Blank()
        Text('刷新')
          .fontSize(11)
          .fontColor('#2F7F78')
          .onClick(() => {
            postCardAction(this, { action: 'message', params: { action: 'refresh' } });
          })
      }
      .width('100%')

      Row() {
        Text(this.score).fontSize(34).fontWeight(FontWeight.Medium).fontColor(this.color)
        Text(this.levelText).fontSize(13).fontColor(this.color).margin({ left: 6, bottom: 6 })
      }
      .alignItems(VerticalAlign.Bottom)
      .margin({ top: 6 })

      Text(this.meta)
        .fontSize(12)
        .fontColor('#141414')
        .opacity(0.75)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .margin({ top: 2 })

      Blank()

      Row() {
        if (this.openIntervention === '1') {
          Text('去干预')
            .fontSize(12)
            .fontColor('#FFFFFF')
            .backgroundColor('#50B9AF')
            .borderRadius(12)
            .padding({ left: 10, right: 10, top: 4, bottom: 4 })
            .onClick(() => {
              postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: { target: 'intervention' } });
            })
        }
        Text('问 AI')
          .fontSize(12)
          .fontColor('#2F7F78')
          .border({ width: 1, color: '#94D4C6', radius: 12 })
          .padding({ left: 10, right: 10, top: 3, bottom: 3 })
          .margin({ left: this.openIntervention === '1' ? 6 : 0 })
          .onClick(() => {
            postCardAction(this, {
              action: 'router',
              abilityName: 'EntryAbility',
              params: { target: 'assistant', question: this.aiQuestion }
            });
          })
        Blank()
        Text(this.updatedAt).fontSize(10).fontColor('#141414').opacity(0.4)
      }
      .width('100%')
    }
    .width('100%')
    .height('100%')
    .padding(12)
    .alignItems(HorizontalAlign.Start)
    .backgroundColor('#FBFAF7')
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: { target: 'risk' } });
    })
  }
}
