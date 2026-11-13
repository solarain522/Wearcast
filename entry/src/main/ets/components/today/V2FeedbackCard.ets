import { BodyRegion, ThermalSensation } from '../../domain/layered-types';
import { ChoiceChip } from '../common/ChoiceChip';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_TEXT,
  UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD, UI_COLOR_BORDER, UI_CARD_PADDING,
  UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_FONT_AUX, UI_FONT_CAPTION, UI_FONT_SECTION_TITLE
} from '../../ui/UiTokens';

/** Feedback is for actually worn V2 plans only; UI never repurposes V1 ratings. */
@Component
export struct V2FeedbackCard {
  @Prop samples: number = 0;
  @Prop auditText: string = '';
  @Prop eligibleSceneId: string = '';
  @Prop eligibleSceneLabel: string = '';
  @Prop canUndo: boolean = false;
  @State private expanded: boolean = false;
  @State private region: BodyRegion | 'overall' = 'overall';
  @State private sensation: ThermalSensation = 'comfortable';
  @State private actuallyWorn: boolean = false;
  onRecord: (region: BodyRegion | 'overall', sensation: ThermalSensation, confirmed: boolean) => void =
    (_r: BodyRegion | 'overall', _s: ThermalSensation, _c: boolean) => {};
  onUndo: () => void = () => {};

  build() {
    Column({space:12}) {
      Row({space:10}) {
        Column({space:4}) {
          Text('穿着体验').fontSize(12).letterSpacing(1.1).fontColor(UI_COLOR_PRIMARY)
          Text('记录实际穿着感受').fontSize(UI_FONT_SECTION_TITLE)
            .fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Text('只有你主动提交的感受才会用于改善推荐 · 已有 '+this.samples+' 条记录')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          if(this.auditText!=='') {
            Text(this.auditText).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          }
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Button(this.expanded?'收起':'记录')
          .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_PRIMARY_DARK)
          .backgroundColor(UI_COLOR_PRIMARY_SOFT).borderRadius(UI_CONTROL_RADIUS)
          .onClick(()=>this.expanded=!this.expanded)
      }.width('100%')
      if (this.expanded) {
        Text(this.eligibleSceneId ? '参考时段：'+this.eligibleSceneLabel : '当前不在已规划活动时段内，请在活动进行时记录真实穿着感受')
          .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Text('哪个部位？').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
        Flex({wrap:FlexWrap.Wrap}) {
          ChoiceChip({label:'整体',selected:this.region==='overall',onChoose:()=>this.region='overall'})
          ChoiceChip({label:'躯干',selected:this.region==='torso',onChoose:()=>this.region='torso'})
          ChoiceChip({label:'手臂',selected:this.region==='arms',onChoose:()=>this.region='arms'})
          ChoiceChip({label:'腿部',selected:this.region==='legs',onChoose:()=>this.region='legs'})
          ChoiceChip({label:'脚部',selected:this.region==='feet',onChoose:()=>this.region='feet'})
        }.width('100%')
        Text('穿着时的真实感觉').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
        Flex({wrap:FlexWrap.Wrap}) {
          ChoiceChip({label:'很冷',selected:this.sensation==='tooCold',onChoose:()=>this.sensation='tooCold'})
          ChoiceChip({label:'稍冷',selected:this.sensation==='slightlyCold',onChoose:()=>this.sensation='slightlyCold'})
          ChoiceChip({label:'刚好',selected:this.sensation==='comfortable',onChoose:()=>this.sensation='comfortable'})
          ChoiceChip({label:'稍热',selected:this.sensation==='slightlyHot',onChoose:()=>this.sensation='slightlyHot'})
          ChoiceChip({label:'很热',selected:this.sensation==='tooHot',onChoose:()=>this.sensation='tooHot'})
        }.width('100%')
        Row({space:10}) {
          Button(this.actuallyWorn?'✓ 已按推荐穿着':'○ 我实际穿了这套方案')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_PRIMARY_DARK)
            .backgroundColor(this.actuallyWorn?UI_COLOR_PRIMARY_SOFT:'#F2F1ED')
            .borderRadius(UI_CONTROL_RADIUS)
            .onClick(()=>this.actuallyWorn=!this.actuallyWorn)
        }.width('100%')
        Button('提交真实反馈')
          .enabled(this.actuallyWorn&&this.eligibleSceneId!=='')
          .opacity(this.actuallyWorn&&this.eligibleSceneId!==''?1:0.5)
          .fontSize(UI_FONT_AUX).fontColor('#FFFFFF')
          .backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS)
          .width('100%').height(44)
          .onClick(()=>{
            this.onRecord(this.region,this.sensation,this.actuallyWorn);
            this.actuallyWorn=false;
          })
        if (this.canUndo) {
          Button('撤销最近一条冷热反馈')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_PRIMARY_DARK)
            .backgroundColor('#F2F1ED').borderRadius(UI_CONTROL_RADIUS).width('100%')
            .onClick(()=>this.onUndo())
        }
        Text('相对保暖偏好只用于未来推荐，不代表临床体温或客观衣物保暖测量。')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      }
    }.padding(UI_CARD_PADDING).width('100%').backgroundColor(UI_COLOR_CARD)
      .borderRadius(UI_MAIN_RADIUS).border({width:1,color:UI_COLOR_BORDER})
  }
}
