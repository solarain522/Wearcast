import { WardrobeItem, wardrobePhotoUri } from '../../data/WardrobeStore';
import { LayeredOutfitPlan, PlannedScene } from '../../domain/layered-types';
import { V2AlternativeChoice } from '../../domain/layered-alternatives';
import { SectionHeader } from '../common/SectionHeader';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT,
  UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY, UI_COLOR_CARD, UI_COLOR_BORDER,
  UI_FONT_BODY, UI_FONT_AUX, UI_FONT_CAPTION, UI_MAIN_RADIUS,
  UI_CONTROL_RADIUS, UI_SHADOW_SOFT_COLOR
} from '../../ui/UiTokens';

function chinaClock(iso:string):string {
  const instant=Date.parse(iso);
  if(!Number.isFinite(instant))return '--:--';
  return new Date(instant+8*3600000).toISOString().slice(11,16);
}

// The actual V2 result is never reinterpreted as a V1 Outfit: all garment
// labels and photos are resolved by stable IDs from WardrobeStore.
@Component
export struct LayeredPlanCard {
  @Prop plan:LayeredOutfitPlan|null=null;
  @Prop wardrobeItems:WardrobeItem[]=[];
  @Prop weatherSource:string='daily';
  @Prop alternatives:V2AlternativeChoice[]=[];
  @Prop alternativesOpen:boolean=false;
  @Prop excludedItemId:string='';
  @State private noticesExpanded:boolean=false;
  onToggleAlternatives:()=>void=()=>{};
  onChooseAlternative:(id:string)=>void=(_id:string)=>{};
  onRestoreOriginal:()=>void=()=>{};
  onEditSchedule:()=>void=()=>{};
  onOpenWardrobe:()=>void=()=>{};
  onRefresh:()=>void=()=>{};

  private actualItems(ids:string[]):WardrobeItem[] {
    const result:WardrobeItem[]=[];
    for(let i=0;i<ids.length;i++) {
      const match=this.wardrobeItems.find((w:WardrobeItem)=>w.id===ids[i]);
      if(match)result.push(match);
    }
    return result;
  }
  private garmentName(id:string):string {
    const item=this.wardrobeItems.find((w:WardrobeItem)=>w.id===id);
    return item?item.name:'已删除衣物';
  }
  private roleName(item:WardrobeItem):string {
    if(item.category==='accessory')return '随身配饰';
    if(item.layerRole==='skin')return '贴身层';
    if(item.layerRole==='base')return '基础层';
    if(item.layerRole==='mid')return '保暖中间层';
    if(item.layerRole==='insulation')return '保暖层';
    if(item.layerRole==='shell'||item.layerRole==='lowerShell')return '防护外层';
    if(item.category==='top')return '上装';
    if(item.category==='outer')return '外套';
    if(item.category==='bottom')return '下装';
    return '鞋履';
  }
  private changes():PlannedScene[] {
    if(!this.plan)return [];
    const changes:PlannedScene[]=[];
    for(let i=1;i<this.plan.timeline.length;i++) {
      const step=this.plan.timeline[i];
      if(step.putOnIds.length>0||step.takeOffIds.length>0)changes.push(step);
    }
    return changes;
  }
  private upcomingChange():PlannedScene|null {
    const now=Date.now();
    for(const step of this.changes()) {
      const time=Date.parse(step.startTime);
      if(Number.isFinite(time)&&time>now)return step;
    }
    return null;
  }
  private actionText(step:PlannedScene):string {
    const phrases:string[]=[];
    const remove=this.actualItems(step.takeOffIds).map((w:WardrobeItem)=>w.name);
    const add=this.actualItems(step.putOnIds).map((w:WardrobeItem)=>w.name);
    if(remove.length>0)phrases.push('脱下 '+remove.join('、'));
    if(add.length>0)phrases.push('穿上 '+add.join('、'));
    return phrases.length>0?phrases.join(' · '):'保持当前穿搭';
  }
  private importantNotes():string[] {
    if(!this.plan)return [];
    const out:string[]=[];
    for(const note of this.plan.warnings) {
      if(note.indexOf('经验')>=0||note.indexOf('压力测试')>=0)continue;
      out.push(note);
    }
    return out;
  }

  @Builder
  private garmentRow(item:WardrobeItem) {
    Row({space:12}) {
      Stack({alignContent:Alignment.Center}) {
        Column({space:4}) {
          Text('◇').fontSize(18).fontColor(UI_COLOR_PRIMARY)
          Text(this.roleName(item)).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.justifyContent(FlexAlign.Center).height('100%').width('100%')
        if(item.photoPath) {
          Image(wardrobePhotoUri(item.photoPath)).objectFit(ImageFit.Cover)
            .width('100%').height('100%')
        }
      }.width(78).height(80).backgroundColor('#E7EEE8').borderRadius(13).clip(true)
      Column({space:4}) {
        Text(this.roleName(item)).fontSize(12).fontColor(UI_COLOR_PRIMARY_DARK).width('100%')
        Text(item.name).fontSize(16).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
          .maxLines(2).width('100%')
        Text(item.warmth+(item.color?' · '+item.color:''))
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
    }.width('100%').padding(9).backgroundColor('#FAFCF9').borderRadius(15)
      .border({width:1,color:'#E5EBE5'})
  }

  @Builder
  private scheduleStep(step:PlannedScene,index:number) {
    Row({space:12}) {
      Column({space:3}) {
        Text(chinaClock(step.startTime)).fontSize(16).fontWeight(FontWeight.Bold)
          .fontColor(UI_COLOR_PRIMARY_DARK)
        Text(step.scene).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          .maxLines(2)
      }.width(82).alignItems(HorizontalAlign.Start)
      Column({space:8}) {
        Row({space:8}) {
          Column().width(7).height(7).borderRadius(4).backgroundColor(index===0?UI_COLOR_PRIMARY:'#BD966D')
          Text(this.actionText(step)).fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium)
            .fontColor(UI_COLOR_TEXT).layoutWeight(1)
        }.width('100%').alignItems(VerticalAlign.Top)
        Text(step.reason).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          .width('100%')
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
    }.width('100%').padding({top:12,bottom:12})
  }

  build() {
    if(this.plan!==null) {
      Column({space:16}) {
        Column({space:7}) {
          Row() {
            Text('今日穿搭 · 你的衣柜').fontSize(12).fontWeight(FontWeight.Medium)
              .fontColor(UI_COLOR_PRIMARY_DARK).layoutWeight(1)
            Text(this.plan.status==='limited'?'需留意':'全天规划').fontSize(12).fontWeight(FontWeight.Medium)
              .fontColor(UI_COLOR_PRIMARY_DARK).padding({left:10,right:10,top:6,bottom:6})
              .backgroundColor('#DCEAE2').borderRadius(13)
          }.width('100%')
          Text('今天这样穿').fontSize(23).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
            .width('100%')
          Text('根据你的真实衣柜、活动与'+(this.weatherSource==='forecast'?'逐小时预报':'天气数据')+'规划')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        }.alignItems(HorizontalAlign.Start).width('100%')

        if(this.plan.guidance && this.plan.guidance.length>0) {
          Column({space:6}) {
            ForEach(this.plan.guidance,(tip:string)=>{
              Text(tip).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_PRIMARY_DARK).width('100%')
            },(tip:string)=>tip)
          }.padding(12).backgroundColor('#E5EFE7').borderRadius(14).width('100%')
        }
        if(this.upcomingChange()!==null) {
          Row({space:12}) {
            Column({space:5}) {
              Text('下一次穿脱').fontSize(12).fontColor(UI_COLOR_PRIMARY_DARK)
              Text(chinaClock(this.upcomingChange()!.startTime)).fontSize(19)
                .fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
            }.width(80).alignItems(HorizontalAlign.Start)
            Text(this.actionText(this.upcomingChange()!)).fontSize(UI_FONT_BODY)
              .fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
              .layoutWeight(1).maxLines(3)
          }.padding(14).backgroundColor('#E5EFE7').borderRadius(16)
            .border({width:1,color:'#D1E2D6'}).width('100%')
        }

        Column({space:10}) {
          SectionHeader({title:'出门穿着',hint:'来自你的衣柜',accent:true})
          ForEach(this.actualItems(this.plan.initialWornIds),(item:WardrobeItem)=>{
            this.garmentRow(item)
          },(item:WardrobeItem)=>item.id)
        }.width('100%')

        Column({space:9}) {
          Row({space:8}) {
            Text('＋').fontSize(18).fontWeight(FontWeight.Bold).fontColor('#9D7447')
            Text('随身携带').fontSize(16).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
              .layoutWeight(1)
          }.width('100%')
          if(this.plan.initialCarriedIds.length>0) {
            ForEach(this.actualItems(this.plan.initialCarriedIds),(item:WardrobeItem)=>{
              Row({space:9}) {
                Text('·').fontSize(20).fontWeight(FontWeight.Bold).fontColor('#A67D51')
                Text(item.name).fontSize(UI_FONT_BODY).fontColor(UI_COLOR_TEXT)
                  .layoutWeight(1)
                Text(this.roleName(item)).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
              }.width('100%')
            },(item:WardrobeItem)=>item.id)
          } else {
            Text('不需要额外携带衣物').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY)
          }
        }.padding(14).backgroundColor('#F8F1E8').borderRadius(16)
          .border({width:1,color:'#EBDFC8'}).width('100%')

        Column({space:10}) {
          SectionHeader({title:'全天穿脱节奏',hint:'北京时间 UTC+8',accent:true})
          if(this.plan.timeline.length>0) {
            Row({space:12}) {
              Text(chinaClock(this.plan.timeline[0].startTime)).fontSize(16)
                .fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK).width(82)
              Text('从这里开始，穿好出门搭配').fontSize(UI_FONT_BODY)
                .fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).layoutWeight(1)
            }.width('100%').padding({top:4,bottom:8})
          }
          if(this.changes().length===0) {
            Text(this.plan.timeline.some((step:PlannedScene)=>step.comfort.mixed!==undefined)?
              '混合活动按实际进出室内的时间调整，不设固定穿脱时刻。':'剩余活动不需要额外穿脱；保持上面的搭配即可。')
              .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          } else {
            ForEach(this.changes(),(step:PlannedScene,index:number)=>{
              this.scheduleStep(step,index)
            },(step:PlannedScene)=>step.sceneId)
          }
        }.padding(15).backgroundColor(UI_COLOR_CARD).borderRadius(17)
          .border({width:1,color:UI_COLOR_BORDER}).width('100%')

        Column({space:9}) {
          Row({space:9}) {
            Text('换一套试试').fontSize(16).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).layoutWeight(1)
            if(this.excludedItemId!=='') {
              Button('恢复首选').fontSize(12).fontColor(UI_COLOR_PRIMARY_DARK)
                .backgroundColor('#E8F0EA').height(34).borderRadius(11)
                .onClick(()=>this.onRestoreOriginal())
            }
          }.width('100%')
          Text('备选方案会重新优化整天的穿脱和携带，不是随意替换一件衣服。')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          Button(this.alternativesOpen?'收起备选':'查看可行备选')
            .height(39).fontSize(UI_FONT_AUX).width('100%')
            .backgroundColor('#EDF2ED').fontColor(UI_COLOR_PRIMARY_DARK).borderRadius(13)
            .onClick(()=>this.onToggleAlternatives())
          if(this.alternativesOpen) {
            if(this.alternatives.length===0) {
              Text('当前衣柜和活动条件下没有找到其他完整可执行的组合。')
                .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
            } else {
              ForEach(this.alternatives,(alternative:V2AlternativeChoice)=>{
                Row({space:8}) {
                  Column({space:5}) {
                    Text('不穿 '+this.garmentName(alternative.excludedId)).fontSize(UI_FONT_AUX)
                      .fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
                    Text('改为 '+alternative.replacementIds.map((id:string)=>this.garmentName(id)).join('、'))
                      .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).maxLines(3)
                  }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                  Button('采用').fontSize(12).height(36).backgroundColor(UI_COLOR_PRIMARY)
                    .borderRadius(12).onClick(()=>this.onChooseAlternative(alternative.excludedId))
                }.padding(10).backgroundColor('#FAFCF8').borderRadius(12).width('100%')
              },(alternative:V2AlternativeChoice)=>alternative.excludedId)
            }
          }
        }.padding(13).backgroundColor(UI_COLOR_CARD).borderRadius(16)
          .border({width:1,color:UI_COLOR_BORDER}).width('100%')

        if(this.importantNotes().length>0) {
          Column({space:8}) {
            Row({space:8}) {
              Text('推荐前请留意').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium)
                .fontColor(UI_COLOR_PRIMARY_DARK).layoutWeight(1)
              Button(this.noticesExpanded?'收起':'查看全部 · '+this.importantNotes().length)
                .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_PRIMARY_DARK)
                .backgroundColor(UI_COLOR_PRIMARY_SOFT).borderRadius(11)
                .onClick(()=>this.noticesExpanded=!this.noticesExpanded)
            }.width('100%')
            ForEach(this.importantNotes().slice(0,this.noticesExpanded?this.importantNotes().length:1),(note:string)=>{
              Text('· '+note).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            },(note:string,index:number)=>index.toString())
          }.padding(13).backgroundColor('#F4F7F1').borderRadius(14).width('100%')
        }
        Row({space:9}) {
          Button('调整安排').layoutWeight(1).height(44).fontSize(UI_FONT_BODY)
            .backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS)
            .onClick(()=>this.onEditSchedule())
          Button('管理衣柜').layoutWeight(1).height(44).fontSize(UI_FONT_BODY)
            .backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
            .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.onOpenWardrobe())
        }.width('100%')
        Text('舒适度为经验估算，实际冷热感受因人而异。')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      }.padding(18).width('100%').borderRadius(UI_MAIN_RADIUS)
        .linearGradient({angle:20,colors:[['#EFF5F0',0.0],['#FBF8F1',1.0]]})
        .border({width:1,color:'#DCE6DD'})
        .shadow({radius:16,color:UI_SHADOW_SOFT_COLOR,offsetY:4})
    }
  }
}
