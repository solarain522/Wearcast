import { LocalState, Feedback, Garment, SceneAdjustment } from '../../domain/models';
import { blankState } from '../../data/LocalStore';
import { CLOTHES } from '../../domain/config';
import { ChoiceChip } from '../common/ChoiceChip';
import { PageHeader } from '../common/PageHeader';
import { SectionHeader } from '../common/SectionHeader';
import { SettingRow } from '../common/SettingRow';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_TEXT,
  UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD, UI_COLOR_BORDER, UI_COLOR_DANGER_BG,
  UI_COLOR_DANGER, UI_SECTION_GAP, UI_CARD_PADDING, UI_MAIN_RADIUS,
  UI_CONTROL_RADIUS, UI_FONT_AUX, UI_FONT_CAPTION
} from '../../ui/UiTokens';

// Profile UI is stateless with respect to persisted profile data. All edits are callbacks.
@Component
export struct ProfileOverview {
  @Prop state:LocalState=blankState();
  @Prop regionLabel:string='';
  @Prop locationBusy:boolean=false;
  @Prop mode:string='live';
  @State private clearConfirm:boolean=false;
  onOpenRegion:()=>void=()=>{};
  onLocate:()=>void=()=>{};
  onThermalChange:(value:'coldSensitive'|'neutral'|'heatSensitive')=>void=(_value:'coldSensitive'|'neutral'|'heatSensitive')=>{};
  onCarryChange:(value:'minimal'|'normal')=>void=(_value:'minimal'|'normal')=>{};
  onToggleExclude:(id:string)=>void=(_id:string)=>{};
  onRemoveCalibration:(key:string)=>void=(_key:string)=>{};
  onChangeMode:(next:string)=>void=(_next:string)=>{};
  onClearAll:()=>void=()=>{};
  private feedbackHistory():Feedback[] {return this.state.feedback.slice().reverse().slice(0,5);}
  private historyDate(f:Feedback):string {
    const snap=this.state.snapshots.find(s=>s.id===f.recommendationId);
    return snap?snap.response.targetDate:f.recordedAt.slice(0,10);
  }
  private historyPlan(f:Feedback):string {
    const snap=this.state.snapshots.find(s=>s.id===f.recommendationId);
    if(!snap||!snap.response.outfit)return '当日方案记录不可用';
    return snap.response.outfit.base.concat(snap.response.outfit.outer,snap.response.outfit.bottoms,snap.response.outfit.footwear).map(g=>g.label).join(' · ');
  }
  private historyFeeling(f:Feedback):string {return f.feeling==='cold'?'偏冷':(f.feeling==='hot'?'偏热':'刚好');}
  private historyFollowed(f:Feedback):string {return f.followed==='yes'?'基本照穿':(f.followed==='partly'?'部分照穿':'未照穿');}
  private historyAdjustment(f:Feedback):string {
    const a=this.state.adjustments.find(x=>x.evidenceFeedbackIds.includes(f.id));
    if(!a)return '继续积累相似场景反馈';
    return '已用于相似场景 '+(a.delta>0?'增加':'减少')+' 1 个保暖档位';
  }
  private thermalLabel(v:string):string {return v==='coldSensitive'?'比较怕冷':(v==='heatSensitive'?'比较怕热':'适中');}
  private carryLabel(v:string):string {return v==='minimal'?'尽量轻便':'普通';}

  @Builder
  private historyRow(f:Feedback) {
    Column({space:7}) {
      Row() {
        Text(this.historyDate(f)).fontSize(UI_FONT_AUX).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK).layoutWeight(1)
        Text(this.historyFeeling(f)).fontSize(UI_FONT_CAPTION).fontWeight(FontWeight.Medium)
          .fontColor(f.feeling==='comfortable'?UI_COLOR_PRIMARY_DARK:(f.feeling==='cold'?'#46677B':'#9A5B3F'))
          .padding({left:8,right:8,top:4,bottom:4}).backgroundColor('#F3F5F1').borderRadius(10)
      }.width('100%')
      Text(this.historyPlan(f)).fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).maxLines(2).width('100%')
      Text('实际：'+this.historyFollowed(f)+' · '+this.historyFeeling(f)).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      Text('后续：'+this.historyAdjustment(f)).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_PRIMARY_DARK).width('100%')
    }.padding({top:12,bottom:12}).width('100%')
  }

  @Builder
  private historySection() {
    Column({space:0}) {
      SectionHeader({title:'穿搭历史与体感回看',hint:'最近 '+this.feedbackHistory().length+' 条'})
      if(this.feedbackHistory().length===0) {
        Text('完成一次穿着反馈后，这里会把“当天方案 → 实际体感 → 后续调整”串起来。')
          .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).padding({top:12,bottom:6}).width('100%')
      } else {
        ForEach(this.feedbackHistory(),(f:Feedback,index:number)=>{
          if(index>0){Divider().color(UI_COLOR_BORDER)}
          this.historyRow(f)
        },(f:Feedback)=>f.id)
      }
    }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
      .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#F5F7F3',1.0]]})
      .border({width:1,color:UI_COLOR_BORDER})
  }

  build() {
      Column({space:UI_SECTION_GAP}) {
        PageHeader({title:'我的',subtitle:'个人偏好与应用设置',eyebrow:'PREFERENCES'})

        Column({space:0}) {
          SectionHeader({title:'个人设置'})
          SettingRow({label:'所在地区',value:this.regionLabel,onChoose:()=>this.onOpenRegion()})
          Divider().color(UI_COLOR_BORDER)
          SettingRow({label:'冷热倾向',value:this.thermalLabel(this.state.profile!.thermalPreference),actionable:false})
          Flex({wrap:FlexWrap.Wrap}) {
            ChoiceChip({label:'比较怕冷', selected:this.state.profile!.thermalPreference==='coldSensitive', onChoose:()=>this.onThermalChange('coldSensitive')})
            ChoiceChip({label:'适中', selected:this.state.profile!.thermalPreference==='neutral', onChoose:()=>this.onThermalChange('neutral')})
            ChoiceChip({label:'比较怕热', selected:this.state.profile!.thermalPreference==='heatSensitive', onChoose:()=>this.onThermalChange('heatSensitive')})
          }.width('100%').padding({bottom:4})
          Divider().color(UI_COLOR_BORDER)
          SettingRow({label:'携带偏好',value:this.carryLabel(this.state.profile!.carryPreference),actionable:false})
          Flex({wrap:FlexWrap.Wrap}) {
            ChoiceChip({label:'普通', selected:this.state.profile!.carryPreference==='normal', onChoose:()=>this.onCarryChange('normal')})
            ChoiceChip({label:'尽量轻便', selected:this.state.profile!.carryPreference==='minimal', onChoose:()=>this.onCarryChange('minimal')})
          }.width('100%').padding({bottom:4})
          if(this.state.profile!.carryPreference==='minimal') {
            Text('优先少带衣物，必要时为保暖和防护预留额外空间。')
              .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          }
          Divider().color(UI_COLOR_BORDER)
          Row() {
            Button(this.locationBusy?'定位中…':'使用当前位置').height(42).layoutWeight(1).enabled(!this.locationBusy)
              .backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK).borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onLocate())
          }.width('100%').padding({top:12,bottom:4})
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

        Column({space:10}) {
          SectionHeader({title:'不推荐的衣物',hint:this.state.profile!.excludedCategories.length+' 项'})
          Text('长期不想收到哪些衣物类别，可以在这里排除。').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Flex({wrap:FlexWrap.Wrap}) {
            ForEach(CLOTHES,(g: Garment)=>{
              ChoiceChip({label:(this.state.profile!.excludedCategories.includes(g.categoryId)?'✓ ':'')+g.label, selected:this.state.profile!.excludedCategories.includes(g.categoryId), onChoose:()=>this.onToggleExclude(g.categoryId)})
            },(g: Garment)=>g.categoryId)
          }.width('100%')
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

        Column({space:10}) {
          SectionHeader({title:'个性化',hint:'基于你的反馈'})
          SettingRow({label:'已记录反馈',value:this.state.feedback.length+' 条',actionable:false})
          SettingRow({label:'历史方案',value:this.state.snapshots.length+' 份',actionable:false})
          if(this.state.adjustments.length===0) {
            Text('暂时没有已确认的场景修正。').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          }
          ForEach(this.state.adjustments,(a: SceneAdjustment)=>{
            Row() {
              Text('场景 '+a.sceneKey+'：'+(a.delta>0?'+':'')+a.delta).fontSize(UI_FONT_AUX).layoutWeight(1)
              Button('撤销').fontSize(UI_FONT_CAPTION).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
                .onClick(()=>this.onRemoveCalibration(a.sceneKey))
            }.width('100%')
          },(a: SceneAdjustment)=>a.sceneKey)
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

        this.historySection()

        Column({space:10}) {
          SectionHeader({title:'数据与隐私'})
          Text('天气数据来源：Open-Meteo（CC BY 4.0）；发布或商用前仍需核实许可要求。')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Text('个人资料、行程、穿着反馈和衣柜照片默认保存在本机。天气查询及主动定位会使用对应网络或系统服务；只有你主动选择“AI 识别”并确认上传时，所选衣物照片才会发往天气服务端及第三方视觉模型处理。识别结果需你确认后才写入衣柜。')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

        Column({space:10}) {
          SectionHeader({title:'天气数据模式'})
          Text(this.mode==='live'?'当前显示在线天气数据。':'当前为模拟天气，仅用于功能体验，不可作为真实穿搭依据。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Button(this.mode==='live'?'进入演示模式':'退出演示，返回实况')
            .height(44).backgroundColor(this.mode==='live'?'#786A5D':UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%')
            .onClick(()=>this.onChangeMode(this.mode==='live'?'demo':'live'))
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

        Column({space:10}) {
          SectionHeader({title:'本地数据管理'})
          if(this.clearConfirm) {
            Text('将清除实况和演示模式下的全部本地资料、反馈、衣柜记录与照片，且无法恢复。')
              .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_DANGER).width('100%')
            Button('确认彻底清除').height(44).backgroundColor(UI_COLOR_DANGER).width('100%').onClick(()=>this.onClearAll())
            Button('取消').height(42).backgroundColor('#EFEFEF').fontColor(UI_COLOR_TEXT_SECONDARY).width('100%').onClick(()=>this.clearConfirm=false)
          } else {
            Button('清除本机全部资料').height(44).backgroundColor(UI_COLOR_DANGER_BG).fontColor(UI_COLOR_DANGER).width('100%')
              .onClick(()=>this.clearConfirm=true)
          }
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})
      }.width('100%')
  }
}
