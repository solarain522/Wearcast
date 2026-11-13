import { RoutineSegment } from '../../domain/models';
import { ChoiceChip } from '../common/ChoiceChip';
import { QuickActivityCard } from './QuickActivityCard';
import { QuickEnvironment, QuickActivity, QuickClimate } from '../../domain/personalization-v2';
import { PageHeader } from '../common/PageHeader';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_TEXT,
  UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD, UI_COLOR_BORDER, UI_COLOR_DANGER,
  UI_SECTION_GAP, UI_CARD_RADIUS, UI_MAIN_RADIUS, UI_CONTROL_RADIUS,
  UI_FONT_SECTION_TITLE, UI_FONT_AUX, UI_FONT_CAPTION, UI_SHADOW_SOFT_COLOR
} from '../../ui/UiTokens';

export interface RhythmBlock { key:string; label:string; start:string; end:string; duration:number; active:boolean }

// Presentation-only schedule screen. Index owns persistence and navigation.
@Component
export struct ScheduleOverview {
  @Prop planMode:string='today';
  @Prop segments:RoutineSegment[]=[];
  @Prop blocks:RhythmBlock[]=[];
  @Prop startTime:string='--:--';
  @Prop endTime:string='--:--';
  @Prop timeZoneHint:string='';
  onModeChange:(mode:string)=>void=(_mode:string)=>{};
  onEdit:(index:number)=>void=(_index:number)=>{};
  onRemove:(index:number)=>void=(_index:number)=>{};
  onSave:()=>void=()=>{};
  onAddQuick:(e:QuickEnvironment,a:QuickActivity,c:QuickClimate)=>void=
    (_e:QuickEnvironment,_a:QuickActivity,_c:QuickClimate)=>{};
  private environmentLabel(v:string):string {return v==='indoor'?'室内':(v==='outdoor'?'室外':'室内外混合');}
  private transportLabel(v:string):string {
    if(v==='walk')return '步行';if(v==='cycle')return '骑车';if(v==='transit')return '公交';if(v==='car')return '驾车';return '无交通';
  }

  build() {
      Column({space:UI_SECTION_GAP}) {
        PageHeader({title:'安排',subtitle:'让穿衣建议理解你今天怎么过',eyebrow:'DAY PLAN'})
        Flex({wrap:FlexWrap.Wrap}) {
          ChoiceChip({label:'今天', selected:this.planMode==='today', onChoose:()=>this.onModeChange('today')})
          ChoiceChip({label:'常用安排', selected:this.planMode==='routine', onChoose:()=>this.onModeChange('routine')})
        }.width('100%')
        Text(this.planMode==='today'?'今天的修改只影响今天，不会覆盖常用安排。':'常用安排会在没有单独编辑今天时作为默认活动输入。')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Text(this.timeZoneHint).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        if(this.planMode==='today') {
          QuickActivityCard({onAdd:(e:QuickEnvironment,a:QuickActivity,c:QuickClimate)=>this.onAddQuick(e,a,c)})
        }

        if(this.segments.length>0) {
          Column({space:10}) {
            Row() {
              Text('DAY RHYTHM').fontSize(9).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY).layoutWeight(1)
              Text(this.segments.length+' 段活动 · 按真实时间比例').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
            }.width('100%')
            Row({space:2}) {
              ForEach(this.blocks,(block:RhythmBlock)=>{
                Column()
                  .height(block.active?10:4)
                  .borderRadius(5)
                  .backgroundColor(block.active?UI_COLOR_PRIMARY:'#DCE4E0')
                  .opacity(block.active?0.88:0.52)
                  .layoutWeight(block.duration)
              },(block:RhythmBlock)=>block.key)
            }.height(14).width('100%').alignItems(VerticalAlign.Center)
            Row() {
              Text(this.startTime).fontSize(10).fontColor(UI_COLOR_TEXT_SECONDARY).layoutWeight(1)
              Text(this.endTime).fontSize(10).fontColor(UI_COLOR_TEXT_SECONDARY).layoutWeight(1).textAlign(TextAlign.End)
            }.width('100%')
          }.padding({left:16,right:16,top:14,bottom:13}).borderRadius(UI_CARD_RADIUS).width('100%')
            .linearGradient({angle:12,colors:[['#FBF8F0',0.0],['#EEF4F1',1.0]]})
            .border({width:1,color:UI_COLOR_BORDER}).shadow({radius:12,color:UI_SHADOW_SOFT_COLOR,offsetY:3})
        }

        if(!this.segments.length) {
          Column({space:9}) {
            Text('今天还没有安排').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).width('100%')
            Text('没有活动时，Wearcast 只给一般日间参考；添加活动后，才会计算通勤、室内外和穿脱时间。')
              .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            Button('添加第一个活动').height(44).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onEdit(-1))
          }.padding(20).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')
        } else {
          Column({space:0}) {
            ForEach(this.segments,(segment:RoutineSegment,index:number)=>{
              if(index>0) { Divider().color(UI_COLOR_BORDER).margin({left:72}) }
              Row({space:12}) {
                Column({space:3}) {
                  Text(segment.startHHmm).fontSize(UI_FONT_AUX).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
                  Text(segment.endHHmm).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
                }.width(58).alignItems(HorizontalAlign.Start)
                Column({space:5}) {
                  Row() {
                    Text(segment.label).fontWeight(FontWeight.Bold).fontSize(16).fontColor(UI_COLOR_TEXT).layoutWeight(1)
                    Button('编辑').fontSize(UI_FONT_CAPTION).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
                      .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onEdit(index))
                  }.width('100%')
                  Text(this.environmentLabel(segment.environment)+' · '+this.transportLabel(segment.transport)+(segment.environment!=='indoor'?' · 室外约 '+segment.outdoorMinutes+' 分钟':''))
                    .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
                  Row() {
                    Text(segment.dressCode==='smartCasual'?'稍正式场合':'日常场合').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).layoutWeight(1)
                    Button('删除').fontSize(UI_FONT_CAPTION).backgroundColor('#F5E8E3').fontColor(UI_COLOR_DANGER)
                      .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onRemove(index))
                  }.width('100%')
                }.layoutWeight(1).alignItems(HorizontalAlign.Start)
              }.width('100%').padding({top:15,bottom:15})
            },(segment:RoutineSegment)=>segment.id)
          }.padding({left:16,right:16}).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')
          if(this.segments.length<3) {
            Button('＋ 添加活动').height(44).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
              .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onEdit(-1))
          }
        }
        Button('完成并重新推荐').height(50).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onSave())
      }.width('100%')
  }
}
