import { WardrobeItem } from '../data/WardrobeStore';
import { prepareWardrobeForV2 } from '../domain/wardrobe-v2';
import { V2ComparisonPair, comparableV2Pairs } from '../domain/personalization-v2';
import { GarmentComparison } from '../domain/layered-types';
import { ChoiceChip } from './common/ChoiceChip';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_TEXT,
  UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD, UI_COLOR_BORDER, UI_CARD_PADDING,
  UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_FONT_AUX, UI_FONT_CAPTION, UI_FONT_SECTION_TITLE
} from '../ui/UiTokens';

@Component
export struct GarmentCompareCard {
  @Prop items: WardrobeItem[] = [];
  @Prop compareCount: number = 0;
  @State private expanded: boolean = false;
  @State private pairIndex: number = 0;
  @State private warmer: 'first' | 'second' | 'similar' = 'similar';
  @State private strength: 'slight' | 'clear' = 'slight';
  @State private confirmed: boolean = false;
  onRecord: (compare: GarmentComparison) => void = (_compare: GarmentComparison) => {};
  onUndo: () => void = () => {};

  private pairs(): V2ComparisonPair[] {
    return comparableV2Pairs(prepareWardrobeForV2(this.items).garments);
  }
  private selected(): V2ComparisonPair | null {
    const all = this.pairs();
    return all.length ? all[this.pairIndex % all.length] : null;
  }
  build() {
    Column({space:11}) {
      Row({space:10}) {
        Column({space:4}) {
          Text('衣物使用感受').fontSize(12).letterSpacing(1).fontColor(UI_COLOR_PRIMARY)
          Text('衣物保暖对比').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Text('只比较同一穿衣层级 · 已记录 '+this.compareCount+' 次')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Button(this.expanded?'收起':'比较').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_PRIMARY_DARK)
          .backgroundColor(UI_COLOR_PRIMARY_SOFT).borderRadius(UI_CONTROL_RADIUS)
          .onClick(()=>this.expanded=!this.expanded)
      }.width('100%')
      if (this.expanded) {
        if (this.selected()===null) {
          Text('需要至少两件相同部位、相同穿衣层级且可用的衣物，才能做可靠的对比。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        } else {
          Row({space:8}) {
            Text(this.selected()!.firstName+'  /  '+this.selected()!.secondName)
              .fontSize(15).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).layoutWeight(1)
            Button('换一组').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_PRIMARY_DARK)
              .backgroundColor(UI_COLOR_PRIMARY_SOFT).borderRadius(UI_CONTROL_RADIUS)
              .onClick(()=>{this.pairIndex++;this.confirmed=false;})
          }.width('100%')
          Text('相似条件下，哪件更暖？').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT)
          Flex({wrap:FlexWrap.Wrap}) {
            ChoiceChip({label:'第一件更暖',selected:this.warmer==='first',onChoose:()=>this.warmer='first'})
            ChoiceChip({label:'第二件更暖',selected:this.warmer==='second',onChoose:()=>this.warmer='second'})
            ChoiceChip({label:'差不多',selected:this.warmer==='similar',onChoose:()=>this.warmer='similar'})
          }.width('100%')
          Text('差异程度').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT)
          Flex({wrap:FlexWrap.Wrap}) {
            ChoiceChip({label:'略有差异',selected:this.strength==='slight',onChoose:()=>this.strength='slight'})
            ChoiceChip({label:'差异明显',selected:this.strength==='clear',onChoose:()=>this.strength='clear'})
          }.width('100%')
          Button(this.confirmed?'✓ 确认仅交换这件衣物、其余条件相近':'○ 两次穿着环境与其他衣物基本相同')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_PRIMARY_DARK).backgroundColor('#EDF1ED')
            .borderRadius(UI_CONTROL_RADIUS).width('100%')
            .onClick(()=>this.confirmed=!this.confirmed)
          Button('保存衣物比较').enabled(this.confirmed).opacity(this.confirmed?1:0.5)
            .fontSize(UI_FONT_AUX).fontColor('#FFFFFF').backgroundColor(UI_COLOR_PRIMARY)
            .borderRadius(UI_CONTROL_RADIUS).width('100%').height(44)
            .onClick(()=>{
              const pair = this.selected();
              if(pair!==null){
                this.onRecord({firstId:pair.firstId,secondId:pair.secondId,
                  warmer:this.warmer,strength:this.strength,comparableConditions:this.confirmed});
                this.confirmed=false;
              }
            })
        }
        if(this.compareCount>0){
          Button('撤销最近一次比较').fontSize(UI_FONT_CAPTION)
            .fontColor(UI_COLOR_PRIMARY_DARK).backgroundColor('#F2F1ED')
            .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onUndo())
        }
        Text('比较结果只用于改善相对保暖估算，不会修改衣柜照片或原始衣物属性。')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      }
    }.padding(UI_CARD_PADDING).width('100%').backgroundColor(UI_COLOR_CARD)
      .borderRadius(UI_MAIN_RADIUS).border({width:1,color:UI_COLOR_BORDER})
  }
}
