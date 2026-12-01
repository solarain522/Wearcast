import { WardrobeItem, wardrobePhotoUri } from '../../data/WardrobeStore';
import { LayeredOutfitPlan } from '../../domain/layered-types';
import { LayeredPlanCard } from './LayeredPlanCard';
import { PartialUpperCard } from './PartialUpperCard';
import { PartialUpperPlan } from '../../domain/partial-upper';
import { V2AlternativeChoice } from '../../domain/layered-alternatives';
import { V2FeedbackCard } from './V2FeedbackCard';
import { BodyRegion, ThermalSensation } from '../../domain/layered-types';
import { matchWardrobe, WardrobeMatchSlot } from '../../domain/wardrobe-match';
import { Recommendation, TimelineItem, Conflict, Warning, Reason } from '../../domain/models';
import { garment } from '../../domain/config';
import { CalibrationCandidate } from '../../domain/calibration';
import { ChoiceChip } from '../common/ChoiceChip';
import { SectionHeader } from '../common/SectionHeader';
import { WeatherHero } from './WeatherHero';
import { TimelineSection } from './TimelineSection';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_WASH,
  UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD, UI_COLOR_BORDER,
  UI_COLOR_WARNING_BG, UI_COLOR_WARNING_TEXT, UI_COLOR_DANGER, UI_COLOR_OUTFIT_SURFACE,
  UI_COLOR_WARDROBE_SURFACE, UI_SECTION_GAP, UI_CARD_PADDING, UI_CARD_RADIUS,
  UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_FONT_LOOK_TITLE, UI_FONT_SECTION_TITLE,
  UI_FONT_BODY, UI_FONT_AUX, UI_FONT_CAPTION, UI_MOTION_MEDIUM,
  UI_SHADOW_SOFT_COLOR, UI_COLOR_OUTFIT_ACCENT
} from '../../ui/UiTokens';

export interface FeedbackChoice { recommendationId:string; segmentId:string; label:string }
export interface WardrobeSelection { slotKey:string; itemId:string }
function reportTime(iso:string):string {return iso.length>=16?iso.slice(11,16):iso;}
function allGarments(r:Recommendation):string[] {
  if(!r.outfit)return [];
  return r.outfit.base.concat(r.outfit.outer,r.outfit.bottoms,r.outfit.footwear).map(x=>x.categoryId);
}

// Rendering-only home screen. Data loading and persisted edits live in Index.
@Component
export struct TodayOverview {
  @Prop current:Recommendation|null=null;
  @Prop layeredPlan:LayeredOutfitPlan|null=null;
  @Prop layeredPartial:PartialUpperPlan|null=null;
  @Prop layeredAlternatives:V2AlternativeChoice[]=[];
  @Prop layeredAlternativesOpen:boolean=false;
  @Prop layeredExcludedItemId:string='';
  @Prop layeredReason:string='';
  @Prop layeredWeatherSource:string='';
  @Prop v2FeedbackCount:number=0;
  @Prop v2AuditText:string='';
  @Prop v2EligibleSceneId:string='';
  @Prop v2EligibleSceneLabel:string='';
  @Prop loading:boolean=false;
  @Prop dateLabel:string='';
  @Prop regionLabel:string='';
  @Prop temperature:string='--°';
  @Prop rangeLabel:string='';
  @Prop mood:string='';
  @Prop weatherHint:string='';
  @Prop metaLabel:string='';
  @Prop rainMetric:string='--';
  @Prop humidityMetric:string='--';
  @Prop gustMetric:string='--';
  @Prop uvMetric:string='--';
  @Prop surfaceColor:string='';
  @Prop carryLabel:string='';
  @Prop signalLabel:string='';
  @Prop wardrobeItems:WardrobeItem[]=[];
  @Prop wardrobeSelections:WardrobeSelection[]=[];
  @Prop wardrobeMessage:string='';
  @Prop outfitDetailsOpen:boolean=false;
  @Prop alternateOpen:boolean=false;
  @Prop temporaryExcludes:string[]=[];
  @Prop showReasons:boolean=false;
  @Prop candidates:CalibrationCandidate[]=[];
  @Prop feedbackOptions:FeedbackChoice[]=[];
  @Prop feedbackOpen:boolean=false;
  @Prop chosenFeedbackRecommendation:string='';
  @Prop chosenFeedbackSegment:string='';
  @Prop followed:'yes'|'partly'|'no'='yes';
  @Prop feeling:'cold'|'comfortable'|'hot'='comfortable';
  @State private outfitGridColumns:string='1fr 1fr';
  onV2Feeling:(r:BodyRegion|'overall',s:ThermalSensation,c:boolean)=>void=
    (_r:BodyRegion|'overall',_s:ThermalSensation,_c:boolean)=>{};
  onV2UndoFeeling:()=>void=()=>{};
  onToggleV2Alternatives:()=>void=()=>{};
  onChooseV2Alternative:(id:string)=>void=(_id:string)=>{};
  onRestoreV2Original:()=>void=()=>{};
  onRefresh:()=>void=()=>{};
  onOpenDashboard:()=>void=()=>{};
  onOpenTab:(index:number)=>void=(_index:number)=>{};
  onPlanToday:()=>void=()=>{};
  onToggleDetails:()=>void=()=>{};
  onNextWardrobeItem:(slot:WardrobeMatchSlot)=>void=(_slot:WardrobeMatchSlot)=>{};
  onToggleAlternative:()=>void=()=>{};
  onTryAlternative:(id:string)=>void=(_id:string)=>{};
  onClearAlternative:()=>void=()=>{};
  onToggleReasons:()=>void=()=>{};
  onApplyCalibration:(candidate:CalibrationCandidate)=>void=(_candidate:CalibrationCandidate)=>{};
  onDismissCalibration:()=>void=()=>{};
  onToggleFeedback:()=>void=()=>{};
  onChooseFeedback:(recommendationId:string,segmentId:string)=>void=(_r:string,_s:string)=>{};
  onFollowed:(value:'yes'|'partly'|'no')=>void=(_value:'yes'|'partly'|'no')=>{};
  onFeeling:(value:'cold'|'comfortable'|'hot')=>void=(_value:'cold'|'comfortable'|'hot')=>{};
  onRecordFeedback:()=>void=()=>{};
  private wardrobeSlots():WardrobeMatchSlot[] {
    return matchWardrobe(this.current?this.current.outfit:null,this.wardrobeItems);
  }
  private selectedWardrobeItem(slot:WardrobeMatchSlot):WardrobeItem|null {
    if(slot.candidateIds.length===0)return null;
    const saved=this.wardrobeSelections.find((choice:WardrobeSelection)=>choice.slotKey===slot.key);
    const id=saved && slot.candidateIds.includes(saved.itemId)?saved.itemId:slot.candidateIds[0];
    return this.wardrobeItems.find((item:WardrobeItem)=>item.id===id)||null;
  }
  private compactOutfitSlots():WardrobeMatchSlot[] {
    const matched=this.wardrobeSlots();
    const roles:string[]=['上装','外套','下装','鞋履'];
    const out:WardrobeMatchSlot[]=[];
    for(let i=0;i<roles.length;i++){
      const found=matched.find((slot:WardrobeMatchSlot)=>slot.role===roles[i]);
      if(found)out.push(found);
      else out.push({key:'empty-'+i,role:roles[i],targetLabel:roles[i]==='外套'?'无需外套':'未推荐',targetCategoryId:'',requiredAttributes:[],candidateIds:[]});
    }
    return out;
  }
  private nextTimelineItem():TimelineItem|null {
    if(!this.current)return null;
    const now=Date.now();
    for(let i=0;i<this.current.timeline.length;i++){
      if(Date.parse(this.current.timeline[i].start)>=now)return this.current.timeline[i];
    }
    return null;
  }
  private carryText():string {
    if(!this.current||this.current.carry.length===0)return '今天无需额外携带';
    return this.current.carry.map(g=>g.label).join('、');
  }

  @Builder
  private compactOutfitTile(slot:WardrobeMatchSlot) {
    Column({space:7}) {
      Stack({alignContent:Alignment.Center}) {
        Column({space:4}) {
          Text(slot.targetCategoryId===''?'—':slot.role).fontSize(12).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK)
          Text(slot.targetLabel).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).maxLines(2).textAlign(TextAlign.Center)
        }.justifyContent(FlexAlign.Center).width('100%').height('100%')
          .linearGradient({angle:18,colors:[[UI_COLOR_WARDROBE_SURFACE,0.0],['#F4F7F3',1.0]]})
        if(this.selectedWardrobeItem(slot)!==null && this.selectedWardrobeItem(slot)!.photoPath) {
          Image(wardrobePhotoUri(this.selectedWardrobeItem(slot)!.photoPath))
            .objectFit(ImageFit.Cover).width('100%').height('100%')
        }
      }.width('100%').height(112).borderRadius(15).clip(true).border({width:1,color:'#DFE6E1'})
      Text(slot.role).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%').textAlign(TextAlign.Center)
      Text(this.selectedWardrobeItem(slot)!==null?this.selectedWardrobeItem(slot)!.name:slot.targetLabel)
        .fontSize(13).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).maxLines(2).textOverflow({overflow:TextOverflow.Ellipsis})
        .width('100%').textAlign(TextAlign.Center)
    }.width('100%').onClick(()=>this.onToggleDetails())
  }

  @Builder
  private compactOutfitSet() {
    Column({space:12}) {
      Grid() {
        ForEach(this.compactOutfitSlots(),(slot:WardrobeMatchSlot)=>{
          GridItem(){ this.compactOutfitTile(slot) }
        },(slot:WardrobeMatchSlot)=>slot.key)
      }.columnsTemplate(this.outfitGridColumns).columnsGap(10).rowsGap(12).width('100%')
        .onAreaChange((_oldArea:Area,newArea:Area)=>{
          const width=Number(newArea.width);
          const columns=width>=460?'1fr 1fr 1fr 1fr':'1fr 1fr';
          if(columns!==this.outfitGridColumns)this.outfitGridColumns=columns;
        })
      Row({space:8}) {
        Column().width(5).height(5).borderRadius(3).backgroundColor(UI_COLOR_PRIMARY)
        Text('随身带什么').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
        Text(this.carryLabel).fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).layoutWeight(1)
      }.width('100%')
      Row({space:8}) {
        Column().width(5).height(5).borderRadius(3).backgroundColor('#C58A55')
        Text('环境重点').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
        Text(this.signalLabel).fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).layoutWeight(1)
      }.width('100%')
      Button(this.outfitDetailsOpen?'收起单品详情':'查看单品详情')
        .height(38).fontSize(UI_FONT_CAPTION).backgroundColor('#F7F7F2').fontColor(UI_COLOR_PRIMARY_DARK)
        .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onToggleDetails())
    }.width('100%')
  }

  @Builder
  private nextAdjustmentCard() {
    Column({space:8}) {
      Row() {
        Text('下一次穿脱').fontSize(12).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY).layoutWeight(1)
        Text('下一次增减').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
      }.width('100%')
      if(this.nextTimelineItem()!==null) {
        Row({space:14}) {
          Text(reportTime(this.nextTimelineItem()!.start)).fontSize(24).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
          Column({space:4}) {
            Text(this.nextTimelineItem()!.actions.join('、')).fontSize(UI_FONT_BODY).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).width('100%')
            Text(this.nextTimelineItem()!.note).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        }.width('100%')
      } else {
        Text('后续暂无额外增减提醒，按当前方案继续即可。').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      }
    }.padding({left:17,right:17,top:14,bottom:14}).width('100%').borderRadius(UI_CARD_RADIUS)
      .linearGradient({angle:18,colors:[['#EDF4F1',0.0],['#FBF7EE',1.0]]})
      .border({width:1,color:'#DDE7E2'}).shadow({radius:10,color:UI_SHADOW_SOFT_COLOR,offsetY:3})
  }

  @Builder
  private wardrobeOutfitCard(slot:WardrobeMatchSlot) {
    Column({space:12}) {
      Row() {
        Column({space:3}) {
          Text(slot.role).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Text(slot.targetLabel).fontSize(17).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).width('100%')
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        if(slot.candidateIds.length>1) {
          Button('换一件 · '+slot.candidateIds.length).fontSize(UI_FONT_CAPTION)
            .backgroundColor(UI_COLOR_CARD).fontColor(UI_COLOR_PRIMARY_DARK).borderRadius(UI_CONTROL_RADIUS)
            .onClick(()=>this.onNextWardrobeItem(slot))
        }
      }.width('100%')
      if(this.selectedWardrobeItem(slot)!==null) {
        Row({space:14}) {
          if(this.selectedWardrobeItem(slot)!.photoPath) {
            Image(wardrobePhotoUri(this.selectedWardrobeItem(slot)!.photoPath))
              .objectFit(ImageFit.Cover).width(104).height(120).borderRadius(16)
          } else {
            Column({space:4}) {
              Text('◇').fontSize(22).fontColor(UI_COLOR_PRIMARY)
              Text('暂无照片').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
            }.justifyContent(FlexAlign.Center).width(104).height(120)
              .backgroundColor(UI_COLOR_CARD).borderRadius(16)
          }
          Column({space:7}) {
            Text(this.selectedWardrobeItem(slot)!.name).fontSize(17).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).width('100%')
            Text(this.selectedWardrobeItem(slot)!.warmth+
              (this.selectedWardrobeItem(slot)!.color?' · '+this.selectedWardrobeItem(slot)!.color:''))
              .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            if(slot.requiredAttributes.length>0) {
              Text(slot.requiredAttributes.join(' · ')).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_PRIMARY_DARK)
                .padding({left:9,right:9,top:5,bottom:5}).backgroundColor('#DDE8E3').borderRadius(12)
            }
          }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        }.width('100%')
      } else {
        Column({space:5}) {
          Text('衣柜里暂时没有匹配单品').fontColor(UI_COLOR_TEXT).fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).width('100%')
          Text(slot.requiredAttributes.length>0?'需要：'+slot.requiredAttributes.join('、'):'可以先按通用方案选择。')
            .fontColor(UI_COLOR_TEXT_SECONDARY).fontSize(UI_FONT_CAPTION).width('100%')
        }.padding({top:6,bottom:2}).width('100%')
      }
    }.padding(16).borderRadius(UI_CARD_RADIUS).width('100%')
      .linearGradient({angle:18,repeating:true,colors:[[UI_COLOR_WARDROBE_SURFACE,0.0],[UI_COLOR_WARDROBE_SURFACE,0.11],['#F6F8F4',0.12]]})
      .border({width:1,color:'#DDE6E1'}).shadow({radius:12,color:UI_SHADOW_SOFT_COLOR,offsetY:3})
  }

  @Builder
  private wardrobeOutfit() {
    Column({space:12}) {
      SectionHeader({title:'你的衣柜实物',hint:'按穿着层级匹配 · 可换一件',accent:true})
      if(this.wardrobeMessage!=='') {
        Text(this.wardrobeMessage).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_DANGER).width('100%')
      }
      if(this.wardrobeItems.length===0) {
        Column({space:9}) {
          Text('把建议变成你真正拥有的衣服').fontSize(16).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).width('100%')
          Text('添加衣物后，Wearcast 会按类别、厚度和功能标签从衣柜中优先挑选可直接穿的单品。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Button('去添加第一件衣物').height(42).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
            .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onOpenTab(2))
        }.padding(16).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')
      } else {
        ForEach(this.wardrobeSlots(),(slot:WardrobeMatchSlot)=>{
          this.wardrobeOutfitCard(slot)
        },(slot:WardrobeMatchSlot)=>slot.key)
        Row() {
          Text('匹配以你的实际穿着体验为准').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).layoutWeight(1)
          Button('管理衣柜').fontSize(UI_FONT_CAPTION).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
            .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onOpenTab(2))
        }.width('100%')
      }
    }.width('100%')
  }

  @Builder
  private today() {
    Column({space:UI_SECTION_GAP}) {
      WeatherHero({
        dateLabel:this.dateLabel,
        regionLabel:this.regionLabel,
        temperature:this.temperature,
        range:this.rangeLabel,
        mood:this.mood,
        hint:this.weatherHint,
        meta:this.metaLabel,
        rainMetric:this.rainMetric,
        humidityMetric:this.humidityMetric,
        gustMetric:this.gustMetric,
        uvMetric:this.uvMetric,
        surfaceColor:this.surfaceColor,
        loading:this.loading,
        onRefresh:()=>this.onRefresh(),
        onOpenDashboard:()=>this.onOpenDashboard()
      })

      if(this.loading && !this.current && this.layeredPlan===null) {
        Column({space:6}) {
          Text('正在整理今天的天气与穿衣建议').fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
          Text('天气、活动和个人偏好会一起参与推荐。').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})
      }

      // A complete plan built from the user's saved garments takes priority.
      // V1 templates remain the fallback when the real wardrobe cannot form a full plan.
      if(this.layeredPlan!==null) {
        LayeredPlanCard({
          plan:this.layeredPlan,wardrobeItems:this.wardrobeItems,
          weatherSource:this.layeredWeatherSource,
          alternatives:this.layeredAlternatives,alternativesOpen:this.layeredAlternativesOpen,
          excludedItemId:this.layeredExcludedItemId,
          onToggleAlternatives:()=>this.onToggleV2Alternatives(),
          onChooseAlternative:(id:string)=>this.onChooseV2Alternative(id),
          onRestoreOriginal:()=>this.onRestoreV2Original(),
          onEditSchedule:()=>this.onPlanToday(),onOpenWardrobe:()=>this.onOpenTab(2),
          onRefresh:()=>this.onRefresh()
        })
        V2FeedbackCard({samples:this.v2FeedbackCount,auditText:this.v2AuditText,eligibleSceneId:this.v2EligibleSceneId,
          eligibleSceneLabel:this.v2EligibleSceneLabel,canUndo:this.v2FeedbackCount>0,
          onRecord:(r:BodyRegion|'overall',v:ThermalSensation,c:boolean)=>this.onV2Feeling(r,v,c),
          onUndo:()=>this.onV2UndoFeeling()})
      } else if(this.current) {
        if(this.layeredPartial!==null) {
          PartialUpperCard({plan:this.layeredPartial,wardrobeItems:this.wardrobeItems,
            onOpenWardrobe:()=>this.onOpenTab(2)})
        }
        if(this.layeredReason!=='' && this.current.status!=='unavailable' && this.current.status!=='conflict') {
          Row({space:9}) {
            Text('参考').fontSize(12).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
              .padding({left:8,right:8,top:5,bottom:5})
              .backgroundColor(UI_COLOR_PRIMARY_SOFT).borderRadius(10)
            Column({space:3}) {
              Text('当前使用基础穿衣建议').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium)
                .fontColor(UI_COLOR_TEXT).width('100%')
              Text(this.layeredReason).fontSize(UI_FONT_CAPTION)
                .fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          }.padding(13).backgroundColor('#F5F7F3').borderRadius(14)
            .border({width:1,color:UI_COLOR_BORDER}).width('100%')
        }
        if(this.current.status==='unavailable'||this.current.status==='conflict') {
          Column({space:10}) {
            Text(this.layeredReason!==''?'当前衣柜暂时无法生成完整穿搭':
              (this.current.status==='conflict'?'今天的条件暂时冲突':
              (this.current.warnings.some((w:Warning)=>w.code==='NO_REMAINING_SEGMENTS')?'今天安排的活动已结束':'暂时无法生成新的穿衣建议')))
              .fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).width('100%')
            if(this.layeredReason!=='') {
              Text(this.layeredReason).fontSize(UI_FONT_AUX).width('100%')
            } else {
              ForEach(this.current.conflicts,(c: Conflict)=>{Text(c.text).fontSize(UI_FONT_AUX).width('100%')},(c: Conflict)=>c.code)
            }
            ForEach(this.current.warnings,(w: Warning)=>{Text(w.text).fontSize(UI_FONT_AUX).width('100%')},(w: Warning)=>w.code)
            Button(this.current.warnings.some((w:Warning)=>w.code==='NO_REMAINING_SEGMENTS')?'添加未来活动':'去调整今天的安排').height(44).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onOpenTab(1))
          }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).backgroundColor(UI_COLOR_WARNING_BG).width('100%')
        } else if(this.current.outfit) {
          Column({space:14}) {
            Text('TODAY\'S LOOK').fontSize(UI_FONT_CAPTION).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY).width('100%')
            Row() {
              Text(this.current.status==='limited'?'今天这样穿 · 参考':'今天这样穿')
                .fontSize(UI_FONT_LOOK_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).layoutWeight(1)
              Text(this.current.status==='limited'?'需留意':'已生成')
                .fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
                .padding({left:9,right:9,top:5,bottom:5}).backgroundColor('#F7F7F2').borderRadius(12)
            }.width('100%').alignItems(VerticalAlign.Center)
            Text('一眼看清整套搭配；有照片优先显示你的真实单品。')
              .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            this.wardrobeOutfit()
            Row({space:10}) {
              Button('调整安排').layoutWeight(1).height(44).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS)
                .onClick(()=>{this.onPlanToday();})
              Button('换个建议').layoutWeight(1).height(44).backgroundColor(UI_COLOR_CARD).fontColor(UI_COLOR_PRIMARY_DARK)
                .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onToggleAlternative())
            }.width('100%')
            if(this.temporaryExcludes.length) {
              Button('恢复原方案').fontSize(UI_FONT_AUX).backgroundColor('#F7F7F2').fontColor(UI_COLOR_TEXT_SECONDARY)
                .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onClearAlternative())
            }
            if(this.alternateOpen) {
              Column({space:8}) {
                Text('这次不想穿什么？').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).width('100%')
                Text('只影响本次建议，不修改长期偏好。').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
                ForEach(allGarments(this.current),(id:string)=>{
                  Button('排除 '+garment(id).label).width('100%').backgroundColor('#F6E8DC')
                    .fontColor('#634938').fontSize(UI_FONT_AUX).borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onTryAlternative(id))
                },(id:string)=>id)
              }.padding({top:4}).width('100%')
                .transition(TransitionEffect.OPACITY.animation({duration:UI_MOTION_MEDIUM}).combine(TransitionEffect.translate({y:10})))
            }
          }.padding({left:20,right:20,top:20,bottom:20}).borderRadius(UI_MAIN_RADIUS).width('100%')
            .linearGradient({angle:24,repeating:true,colors:[[UI_COLOR_OUTFIT_SURFACE,0.0],[UI_COLOR_OUTFIT_SURFACE,0.10],[UI_COLOR_OUTFIT_ACCENT,0.105],['#F5F1EA',0.115]]})
            .border({width:1,color:'#E6DED1'}).shadow({radius:18,color:UI_SHADOW_SOFT_COLOR,offsetY:5})

          this.nextAdjustmentCard()

          if(this.current.timeline.length) {
            TimelineSection({items:this.current.timeline})
          } else {
            Column({space:7}) {
              SectionHeader({title:'今天的穿脱节奏',hint:'尚未设置活动',accent:true})
              Text('当前是一般日间参考。去“安排”添加活动后，这里会按时段说明什么时候穿、什么时候脱。')
                .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            }.width('100%')
          }

          Column({space:10}) {
            Row() {
              Column({space:3}) {
                Text('推荐依据').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).width('100%')
                Text('天气 × 活动 × 你的偏好').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
              }.layoutWeight(1).alignItems(HorizontalAlign.Start)
              Button(this.showReasons?'收起':'为什么？').fontSize(UI_FONT_CAPTION).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
                .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onToggleReasons())
            }.width('100%')
            ForEach(this.current.reasons.slice(0,this.showReasons?this.current.reasons.length:2),(r: Reason)=>{
              Row({space:8}) {
                Text('—').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_PRIMARY)
                Text(r.text).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).layoutWeight(1)
              }.width('100%')
            },(r: Reason)=>r.code)
          }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

          if(this.candidates.length) {
            Column({space:8}) {
              Text('Wearcast 发现了稳定的体感偏好').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).width('100%')
              Text('最近 3 个不同日期的同类场景反馈方向一致，可在这类场景微调一个保暖档位。')
                .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
              Row({space:8}) {
                Button('接受 '+(this.candidates[0].delta>0?'增加':'减少')+'一档').layoutWeight(1).backgroundColor(UI_COLOR_PRIMARY)
                  .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onApplyCalibration(this.candidates[0]))
                Button('暂不调整').layoutWeight(1).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
                  .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onDismissCalibration())
              }.width('100%')
            }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_PRIMARY_WASH).borderRadius(UI_CARD_RADIUS).width('100%')
          }
        }
        ForEach(this.current.warnings,(w: Warning)=>{
          Text('提示 · '+w.text).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_WARNING_TEXT)
            .backgroundColor(UI_COLOR_WARNING_BG).padding(12).borderRadius(UI_CONTROL_RADIUS).width('100%')
        },(w: Warning)=>w.code)
      } else if(!this.loading) {
        Column({space:10}) {
          Text('暂时没有可用天气').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).width('100%')
          Text('请检查网络或天气服务地址；也可以使用明确标记的演示模式。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Button('重新获取').height(44).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>this.onRefresh())
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})
      }

      if(this.layeredPlan===null && this.feedbackOptions.length>0) {
        Column({space:9}) {
          Row() {
            Column({space:3}) {
              Text('今天穿着感觉怎么样？').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).width('100%')
              Text('一句体感，帮助下次更像你。').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            Button(this.feedbackOpen?'收起':'记录体感').fontSize(UI_FONT_AUX).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS)
              .onClick(()=>this.onToggleFeedback())
          }.width('100%')
          if(this.feedbackOpen) { this.feedbackForm() }
        }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:20,colors:[['#F5EEE4',0.0],['#E9E3D9',0.62],['#E3ECE7',1.0]]})
          .border({width:1,color:'#E5DDD2'}).shadow({radius:14,color:UI_SHADOW_SOFT_COLOR,offsetY:4})
      }
    }.width('100%')
  }

  @Builder
  private feedbackForm() {
    Column({space:12}) {
      Text('哪一段活动？').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ForEach(this.feedbackOptions,(c:FeedbackChoice)=>{
          ChoiceChip({label:c.label, selected:this.chosenFeedbackRecommendation===c.recommendationId&&this.chosenFeedbackSegment===c.segmentId, onChoose:()=>{
            this.onChooseFeedback(c.recommendationId,c.segmentId);
          }})
        },(c:FeedbackChoice)=>c.recommendationId+'-'+c.segmentId)
      }.width('100%')
      Text('是否大致照穿？').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ChoiceChip({label:'是', selected:this.followed==='yes', onChoose:()=>this.onFollowed('yes')})
        ChoiceChip({label:'部分', selected:this.followed==='partly', onChoose:()=>this.onFollowed('partly')})
        ChoiceChip({label:'没有', selected:this.followed==='no', onChoose:()=>this.onFollowed('no')})
      }.width('100%')
      Text('实际体感').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ChoiceChip({label:'偏冷', selected:this.feeling==='cold', onChoose:()=>this.onFeeling('cold')})
        ChoiceChip({label:'合适', selected:this.feeling==='comfortable', onChoose:()=>this.onFeeling('comfortable')})
        ChoiceChip({label:'偏热', selected:this.feeling==='hot', onChoose:()=>this.onFeeling('hot')})
      }.width('100%')
      Button('保存反馈').height(44).enabled(this.chosenFeedbackSegment!=='').backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%')
        .onClick(()=>this.onRecordFeedback())
    }.padding({top:8}).width('100%')
      .transition(TransitionEffect.OPACITY.animation({duration:UI_MOTION_MEDIUM}).combine(TransitionEffect.translate({y:10})))
  }

  build() {
    this.today()
  }
}
