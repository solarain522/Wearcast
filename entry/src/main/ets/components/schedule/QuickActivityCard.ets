import { QuickActivity, QuickClimate, QuickEnvironment } from '../../domain/personalization-v2';
import { ChoiceChip } from '../common/ChoiceChip';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_TEXT,
  UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD, UI_COLOR_BORDER, UI_CARD_PADDING,
  UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_FONT_AUX, UI_FONT_CAPTION, UI_FONT_SECTION_TITLE
} from '../../ui/UiTokens';

/** Explicit single-environment quick activity; never guesses mixed transition times. */
@Component
export struct QuickActivityCard {
  @State private expanded: boolean = false;
  @State private environment: QuickEnvironment = 'indoor';
  @State private activity: QuickActivity = 'light';
  @State private climate: QuickClimate = 'neutral';
  onAdd: (environment: QuickEnvironment, activity: QuickActivity, climate: QuickClimate) => void =
    (_env: QuickEnvironment, _activity: QuickActivity, _climate: QuickClimate) => {};

  build() {
    Column({space:10}) {
      Row({space:10}) {
        Column({space:4}) {
          Text('QUICK PLAN').fontSize(10).letterSpacing(1.1).fontColor(UI_COLOR_PRIMARY)
          Text('快速填写今日状态').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Text('自动寻找今天未占用的未来时间段，可在添加后编辑')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Button(this.expanded?'收起':'填写').fontSize(UI_FONT_AUX)
          .fontColor(UI_COLOR_PRIMARY_DARK).backgroundColor(UI_COLOR_PRIMARY_SOFT)
          .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.expanded=!this.expanded)
      }.width('100%')
      if (this.expanded) {
        Text('活动环境').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT)
        Flex({wrap:FlexWrap.Wrap}) {
          ChoiceChip({label:'室内',selected:this.environment==='indoor',onChoose:()=>this.environment='indoor'})
          ChoiceChip({label:'室外',selected:this.environment==='outdoor',onChoose:()=>this.environment='outdoor'})
        }.width('100%')
        Text('活动强度').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT)
        Flex({wrap:FlexWrap.Wrap}) {
          ChoiceChip({label:'久坐',selected:this.activity==='sedentary',onChoose:()=>this.activity='sedentary'})
          ChoiceChip({label:'轻度',selected:this.activity==='light',onChoose:()=>this.activity='light'})
          ChoiceChip({label:'中等',selected:this.activity==='moderate',onChoose:()=>this.activity='moderate'})
        }.width('100%')
        if (this.environment==='indoor') {
          Text('室内冷热情况').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT)
          Flex({wrap:FlexWrap.Wrap}) {
            ChoiceChip({label:'偏冷',selected:this.climate==='cool',onChoose:()=>this.climate='cool'})
            ChoiceChip({label:'舒适',selected:this.climate==='neutral',onChoose:()=>this.climate='neutral'})
            ChoiceChip({label:'偏暖',selected:this.climate==='warm',onChoose:()=>this.climate='warm'})
            ChoiceChip({label:'不知道',selected:this.climate==='unknown',onChoose:()=>this.climate='unknown'})
          }.width('100%')
        }
        Button('添加一段今日活动').height(44).width('100%')
          .fontColor('#FFFFFF').backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS)
          .onClick(()=>{this.onAdd(this.environment,this.activity,this.climate);})
        Text('不会覆盖已有安排；需跨室内外时请分别添加两个时段。')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      }
    }.padding(UI_CARD_PADDING).width('100%').backgroundColor(UI_COLOR_CARD)
      .borderRadius(UI_MAIN_RADIUS).border({width:1,color:UI_COLOR_BORDER})
  }
}
