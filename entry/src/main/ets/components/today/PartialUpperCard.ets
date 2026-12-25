import { PartialUpperPlan, PartialUpperScene } from '../../domain/partial-upper';
import { WardrobeItem } from '../../data/WardrobeStore';
import { UI_COLOR_PRIMARY_DARK, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD,
  UI_FONT_AUX, UI_FONT_CAPTION, UI_CARD_RADIUS } from '../../ui/UiTokens';

function clockChina(iso: string): string {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? new Date(parsed + 8 * 3600000).toISOString().slice(11, 16) : '--:--';
}
@Component
export struct PartialUpperCard {
  @Prop plan: PartialUpperPlan | null = null;
  @Prop wardrobeItems: WardrobeItem[] = [];
  onOpenWardrobe: () => void = () => {};
  private label(id: string): string {
    const found = this.wardrobeItems.find((g: WardrobeItem) => g.id === id);
    return found ? found.name : '已删除衣物';
  }
  @Builder
  private sceneRow(scene: PartialUpperScene) {
    Column({space:6}) {
      Row({space:8}) {
        Text(clockChina(scene.startTime)).fontSize(15).fontWeight(FontWeight.Bold)
          .fontColor(UI_COLOR_PRIMARY_DARK)
        Text(scene.label).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT).layoutWeight(1)
      }.width('100%')
      Text(scene.warning || scene.wornIds.map((id:string)=>this.label(id)).join(' + '))
        .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT).width('100%')
    }.padding(11).backgroundColor('#F8FAF6').borderRadius(12).width('100%')
  }
  build() {
    if (this.plan !== null) {
      Column({space:12}) {
        Row({space:8}) {
          Text('上装局部参考').fontSize(18).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).layoutWeight(1)
          Text('非完整穿搭').fontSize(12).fontColor('#886B46')
            .padding({left:8,right:8,top:5,bottom:5}).backgroundColor('#F7EFD9').borderRadius(12)
        }.width('100%')
        Text('衣柜尚缺 '+this.plan.missingZones.join('、')+'。以下只比较已有上装的相对保暖，不代表完整穿搭，也不提供可执行的全天换衣时间线。')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        ForEach(this.plan.scenes,(scene:PartialUpperScene)=>{this.sceneRow(scene)},
          (scene:PartialUpperScene)=>scene.sceneId)
        Button('补充衣柜，生成完整方案').fontSize(UI_FONT_AUX).height(42).width('100%')
          .fontColor('#FFFFFF').backgroundColor('#547E70').borderRadius(13)
          .onClick(()=>this.onOpenWardrobe())
      }.padding(15).backgroundColor(UI_COLOR_CARD).borderRadius(UI_CARD_RADIUS)
        .border({width:1,color:'#DFE7DB'}).width('100%')
    }
  }
}
