import { common } from '@kit.AbilityKit';
import { LocalStore, blankState } from '../data/LocalStore';
import { WardrobePage } from '../components/WardrobePage';
import { WardrobeStore, WardrobeItem, wardrobePhotoUri } from '../data/WardrobeStore';
import { matchWardrobe, WardrobeMatchSlot } from '../domain/wardrobe-match';
import { WeatherClient, API_BASE_URL } from '../data/WeatherClient';
import { RegionClient, RegionOption } from '../data/RegionClient';
import { detectAdministrativeArea, LocationCandidate } from '../data/LocationService';
import { demoWeather } from '../data/DemoWeather';
import { LocalState, Profile, RecommendRequest, Recommendation, WeatherEnvelope, RoutineSegment, Segment, Feedback, Conflict, Warning, Reason, TimelineItem, Garment, SceneAdjustment, QuickBlock, QuickStatus, HourlyWeather } from '../domain/models';
import { SCHEMA_VERSION, CLOTHES, garment } from '../domain/config';
import { chinaNowDate, expandRoutine, validateSegments, toChinaDate } from '../domain/validation';
import { recommend } from '../domain/recommend';
import { proposeCalibration, upsertFeedback, acceptCalibration, CalibrationCandidate } from '../domain/calibration';
import { makeQuickBlocks, toggleQuickStatus, buildQuickPlanRequest, suggestIndoorAdjustments, ConditionalIndoorTip } from '../domain/quick-scenes';
import { LayeredOutfitPlan, PlannedScene, BodyRegion, ThermalFeedback, StressScenarioResult, PlannerPreference, PlanRequest, PlanScene, Zone } from '../domain/layered-types';
import { adaptV1ToLayered } from '../domain/layered-adapter';
import { planLayeredOutfit } from '../domain/outfit-planner';
import { planPartialUpper, PartialUpperPlan, PartialUpperScene } from '../domain/partial-upper';
import { findZoneAlternatives, ZoneOutfitAlternative } from '../domain/outfit-options';
import { upgradeWardrobe } from '../domain/layering';
import { applyThermalFeedback } from '../domain/calibrate-comfort';

interface CityOption { id:string;name:string;region:string }
interface FeedbackChoice { recommendationId:string; segmentId:string; label:string }
interface WardrobeSelection { slotKey:string; itemId:string }
interface OutfitRegion {zone:Zone; label:string; hint:string}
const OUTFIT_REGIONS:OutfitRegion[]=[
  {zone:'upper',label:'上半身',hint:'贴身层 → 中间层 → 保暖外层'},
  {zone:'lower',label:'下半身',hint:'打底层 → 长裤 / 裙装 → 防护层'},
  {zone:'feet',label:'鞋履',hint:'鞋子及对应防护'}
];
interface QuickChoiceOption {id:QuickStatus;label:string}
const QUICK_ENV:QuickChoiceOption[]=[{id:'indoor',label:'在室内'},{id:'outdoor',label:'在室外'},
  {id:'coolIndoor',label:'室内空调偏冷'},{id:'warmIndoor',label:'室内偏暖'}];
const QUICK_ACTION:QuickChoiceOption[]=[{id:'sit',label:'久坐 / 静坐'},{id:'walk',label:'步行 / 通勤'},
  {id:'cycle',label:'骑行'},{id:'active',label:'运动 / 较活跃'},{id:'formal',label:'需要稍正式'}];
const QUICK_CHANGE:QuickChoiceOption[]=[{id:'noChange',label:'不方便穿脱'},
  {id:'privateChange',label:'可以私下换衣'}];
const CITY_LIST:CityOption[]=[
  {id:'cn-beijing',name:'北京',region:'北京'},{id:'cn-shanghai',name:'上海',region:'上海'},
  {id:'cn-hangzhou',name:'杭州',region:'浙江'},{id:'cn-xian',name:'西安',region:'陕西'},
  {id:'cn-nanjing',name:'南京',region:'江苏'},{id:'cn-guangzhou',name:'广州',region:'广东'}
];
function defaultProfile(city:string,thermal:'coldSensitive'|'neutral'|'heatSensitive',label:string):Profile {
  return {schemaVersion:1,revision:1,cityId:city,cityLabel:label,thermalPreference:thermal,excludedCategories:[],carryPreference:'normal'};
}
function emptyRoutine():RoutineSegment {
  return {id:'seg-'+Date.now(),label:'新活动',startHHmm:'08:00',endHHmm:'09:00',environment:'mixed',
    outdoorMinutes:20,activity:'light',transport:'walk',indoorClimate:'unknown',dressCode:'casual'};
}
function reportTime(iso:string):string {return iso.length>=16?iso.slice(11,16):iso;}
function chinaClock(iso:string):string {return new Date(Date.parse(iso)+8*3600000).toISOString().slice(11,16);}
function allGarments(r:Recommendation):string[] {
  if(!r.outfit)return [];
  return r.outfit.base.concat(r.outfit.outer,r.outfit.bottoms,r.outfit.footwear).map(x=>x.categoryId);
}
@Component
struct ChoiceChip {
  @Prop label: string = '';
  @Prop selected: boolean = false;
  onChoose: () => void = () => {};
  build() {
    Button(this.label)
      .fontSize(13).fontColor(this.selected?'#FFFFFF':'#255D59')
      .backgroundColor(this.selected?'#28766F':'#E8F1EF')
      .borderRadius(16).padding({left:13,right:13,top:8,bottom:8})
      .margin({right:7,bottom:7}).onClick(()=>this.onChoose())
  }
}
@Entry
@Component
struct Index {
  private store:LocalStore | null=null;
  private client:WeatherClient=new WeatherClient();
  private regionClient:RegionClient=new RegionClient();
  private sequence:number=0;
  private regionSequence:number=0;
  private wardrobeStore:WardrobeStore|null=null;
  private wardrobeLoadSequence:number=0;
  @State private state:LocalState=blankState();
  @State private current:Recommendation|null=null;
  @State private loading:boolean=true;
  @State private initializing:boolean=true;
  @State private mode:string='live';
  @State private tab:number=0;
  @State private notice:string='';
  @State private chosenCity:string='cn-xian';
  @State private chosenCityLabel:string='陕西 · 西安';
  @State private regionPickerOpen:boolean=false;
  @State private regionQuery:string='';
  @State private regionProvinces:RegionOption[]=[];
  @State private regionCities:RegionOption[]=[];
  @State private regionCounties:RegionOption[]=[];
  @State private regionResults:RegionOption[]=[];
  @State private regionSelectedProvince:string='';
  @State private regionSelectedCity:string='';
  @State private regionProvinceIndex:number=0;
  @State private regionCityIndex:number=0;
  @State private regionCountyIndex:number=0;
  @State private regionCandidate:RegionOption|null=null;
  @State private regionBusy:boolean=false;
  @State private regionCatalogStatus:string='';
  @State private locationBusy:boolean=false;
  @State private chosenThermal:'coldSensitive'|'neutral'|'heatSensitive'='neutral';
  @State private feedbackOpen:boolean=false;
  @State private chosenFeedbackSegment:string='';
  @State private chosenFeedbackRecommendation:string='';
  @State private followed:'yes'|'partly'|'no'='yes';
  @State private feeling:'cold'|'comfortable'|'hot'='comfortable';
  @State private showReasons:boolean=false;
  @State private alternateOpen:boolean=false;
  @State private temporaryExcludes:string[]=[];
  @State private planMode:string='today';
  @State private editorOpen:boolean=false;
  @State private editorIndex:number=-1;
  @State private editing:RoutineSegment=emptyRoutine();
  @State private wardrobeItems:WardrobeItem[]=[];
  @State private wardrobeSelections:WardrobeSelection[]=[];
  @State private wardrobeMessage:string='';
  @State private clearConfirm:boolean=false;
  @State private candidates:CalibrationCandidate[]=[];
  @State private quickPromptOpen:boolean=false;
  @State private quickDraft:QuickBlock[]=[];
  @State private layered:LayeredOutfitPlan|null=null;
  @State private layeredWarnings:string[]=[];
  @State private layeredSource:string='';
  @State private partialUpper:PartialUpperPlan|null=null;
  @State private showV1Fallback:boolean=false;
  @State private partialFromQuick:boolean=false;
  @State private layeredExcludes:string[]=[];
  @State private layeredRequiredIds:string[]=[];
  @State private swapTargetId:string='';
  @State private swapMessage:string='';
  @State private otherPlansZone:string='';
  @State private otherPlans:ZoneOutfitAlternative[]=[];
  @State private pinnedKitIds:string[]=[];
  // The rendered kit is a top-level ArkUI state array. Name and photo both come
  // from the same WardrobeItem, never from an independently cached label.
  @State private displayedKitIds:string[]=[];
  @State private outfitRevision:number=0;
  private lastPlanRequest:PlanRequest|null=null;
  @State private indoorTips:ConditionalIndoorTip[]=[];
  @State private showLayeredValidation:boolean=false;
  @State private layeredFeedbackOpen:boolean=false;
  @State private layeredFeedbackSceneId:string='';
  @State private layeredFeeling: 'tooCold' | 'slightlyCold' | 'comfortable' | 'slightlyHot' | 'tooHot' = 'comfortable';
  @State private layeredRegion:BodyRegion|'overall'='overall';
  @State private layeredWornConfirmed:boolean=false;

  aboutToAppear():void {this.initialize();}
  onPageShow():void {
    if(!this.loading && !this.quickPromptOpen && this.state.profile && this.state.promptSeenDate!==chinaNowDate()) {
      this.refresh().then(()=>{if(!this.quickPromptOpen)this.openQuickPrompt();});
    }
  }
  private async initialize():Promise<void> {
    const context=this.getUIContext().getHostContext() as common.UIAbilityContext;
    this.store=new LocalStore(context);
    this.wardrobeStore=new WardrobeStore(context);
    await this.loadWardrobeForToday();
    try {
      this.state=await this.store.load('live');
      if(this.state.profile) {
        this.chosenCity=this.state.profile.cityId;
        this.chosenCityLabel=this.state.profile.cityLabel || CITY_LIST.find(x=>x.id===this.chosenCity)?.name || this.chosenCity;
        this.chosenThermal=this.state.profile.thermalPreference;
        await this.refresh();
        if(this.state.promptSeenDate!==chinaNowDate())this.openQuickPrompt();
      }
    } catch(_e) {this.notice='本地记录读取失败，可重新设置资料';}
    this.loading=false;this.initializing=false;
  }
  // Loading on return from the wardrobe tab keeps edits in sync without
  // requiring the wardrobe editor to share mutable state with the today page.
  private async loadWardrobeForToday():Promise<void> {
    const ticket=++this.wardrobeLoadSequence;
    const mode=this.mode;
    if(!this.wardrobeStore)return;
    try {
      const result=await this.wardrobeStore.load(mode);
      if(ticket!==this.wardrobeLoadSequence || mode!==this.mode)return;
      this.wardrobeItems=result;
      this.wardrobeSelections=this.wardrobeSelections.filter((choice:WardrobeSelection)=>
        result.some((item:WardrobeItem)=>item.id===choice.itemId));
      this.wardrobeMessage='';
      const weather=this.cachedWeatherForToday();
      if(weather)this.rebuildLayered(weather);
      else this.publishOutfit(this.activeKitIds());
    } catch(_e) {
      if(ticket===this.wardrobeLoadSequence)this.wardrobeMessage='读取衣柜失败，返回衣柜页重试';
    }
  }
  private async openTab(next:number):Promise<void> {
    this.tab=next;
    if(next===0)await this.loadWardrobeForToday();
  }
  private wardrobeSlots():WardrobeMatchSlot[] {
    return matchWardrobe(this.current?this.current.outfit:null,this.wardrobeItems);
  }
  private selectedWardrobeItem(slot:WardrobeMatchSlot):WardrobeItem|null {
    if(slot.candidateIds.length===0)return null;
    const saved=this.wardrobeSelections.find((choice:WardrobeSelection)=>choice.slotKey===slot.key);
    const id=saved && slot.candidateIds.includes(saved.itemId)?saved.itemId:slot.candidateIds[0];
    return this.wardrobeItems.find((item:WardrobeItem)=>item.id===id)||null;
  }
  private nextWardrobeItem(slot:WardrobeMatchSlot):void {
    if(slot.candidateIds.length<2)return;
    const current=this.selectedWardrobeItem(slot);
    const index=current?slot.candidateIds.indexOf(current.id):-1;
    const nextId=slot.candidateIds[(index+1)%slot.candidateIds.length];
    this.wardrobeSelections=this.wardrobeSelections.filter((choice:WardrobeSelection)=>choice.slotKey!==slot.key)
      .concat([{slotKey:slot.key,itemId:nextId}]);
  }
  private copyState():LocalState {
    return JSON.parse(JSON.stringify(this.state)) as LocalState;
  }
  private async persist(next:LocalState):Promise<void> {
    this.state=next;
    if(this.store) {
      try {await this.store.save(this.mode,next);}catch(_e){this.notice='本地保存失败，请检查设备存储空间';}
    }
  }
  private cachedWeatherForToday():WeatherEnvelope|null {
    const today=chinaNowDate();
    return this.state.weatherCache.find(w=>w.cityId===this.state.profile?.cityId &&
      w.sourceMode===this.mode && w.hourly.some(h=>toChinaDate(h.time)===today)) || null;
  }
  private usingQuickToday():boolean {
    const date=chinaNowDate();
    return this.state.todayInputDate===date && this.state.todayInput==='quick' &&
      this.state.quickDate===date && (this.state.quickBlocks||[]).length>0;
  }
  private openQuickPrompt():void {
    const date=chinaNowDate();
    if(this.state.promptSeenDate!==date){this.layeredExcludes=[];this.layeredRequiredIds=[];this.pinnedKitIds=[];}
    const previous=this.state.quickDate===date ? (this.state.quickBlocks||[]) : [];
    this.quickDraft=previous.length?JSON.parse(JSON.stringify(previous)) as QuickBlock[]:
      makeQuickBlocks(date,this.cachedWeatherForToday());
    this.quickPromptOpen=true;
  }
  private toggleQuick(blockId:string,choice:QuickStatus):void {
    this.quickDraft=this.quickDraft.map((b:QuickBlock)=>b.id===blockId?toggleQuickStatus(b,choice):b);
  }
  private availableLayeredScenes():PlannedScene[] {
    return this.layered?this.layered.timeline.filter((x:PlannedScene)=>Date.parse(x.startTime)<=Date.now()):[];
  }
  private async saveLayeredFeedback():Promise<void> {
    if(!this.layeredWornConfirmed || !this.availableLayeredScenes().some((x:PlannedScene)=>
      x.sceneId===this.layeredFeedbackSceneId) || !this.state.profile)return;
    const preference: PlannerPreference = {thermalBias:this.state.profile.thermalPreference,
      carryCapacityUnits:this.state.plannerCarryUnits??5,
      actionCost:this.state.plannerActionCost??0.3,
      calibration:this.state.layeredCalibration};
    const updated=applyThermalFeedback(preference,{sensation:this.layeredFeeling,region:this.layeredRegion});
    const s=this.copyState();s.layeredCalibration=updated.calibration;s.inputRevision++;
    await this.persist(s);
    this.layeredFeedbackOpen=false;this.layeredWornConfirmed=false;
    this.notice='体感已纳入分层穿搭偏好（相对权重调整，可在「我的」重置）';
    const weather=this.cachedWeatherForToday();if(weather)this.rebuildLayered(weather);
  }
  private async clearLayeredCalibration():Promise<void> {
    const s=this.copyState();s.layeredCalibration=undefined;s.inputRevision++;
    await this.persist(s);
    this.notice='分层体感校准已重置';
    const weather=this.cachedWeatherForToday();if(weather)this.rebuildLayered(weather);
  }
  private async savePlannerOption(key:string,value:number):Promise<void> {
    const s=this.copyState();
    if(key==='carry')s.plannerCarryUnits=value;
    else s.plannerActionCost=value;
    s.inputRevision++;
    await this.persist(s);
    const weather=this.cachedWeatherForToday();
    if(weather)this.rebuildLayered(weather);
  }
  private async skipQuickPrompt():Promise<void> {
    const s=this.copyState();s.promptSeenDate=chinaNowDate();
    await this.persist(s);this.quickPromptOpen=false;
  }
  private async finishQuickPrompt():Promise<void> {
    if(!this.quickDraft.some((b:QuickBlock)=>b.statuses.length>0)) {
      await this.skipQuickPrompt();return;
    }
    const date=chinaNowDate(),s=this.copyState();
    s.promptSeenDate=date;s.quickDate=date;s.quickBlocks=this.quickDraft;
    s.todayInputDate=date;s.todayInput='quick';s.inputRevision++;
    this.pinnedKitIds=[];this.layeredRequiredIds=[];this.layeredExcludes=[];
    await this.persist(s);this.quickPromptOpen=false;this.tab=0;
    const weather=this.cachedWeatherForToday();
    if(weather)this.rebuildLayered(weather);
    await this.refresh();
  }
  private itemName(id:string):string {
    return this.wardrobeItems.find((x:WardrobeItem)=>x.id===id)?.name || id;
  }
  private names(ids:string[]):string {
    return ids.map((id:string)=>this.itemName(id)).join('、') || '无';
  }
  private categoryForItem(id:string):string {
    const item=this.wardrobeItems.find((x:WardrobeItem)=>x.id===id);
    if(!item)return '衣物';
    if(item.category==='outer')return '外套';
    if(item.category==='top')return '上装';
    if(item.category==='bottom')return '下装';
    if(item.category==='shoes')return '鞋履';
    return '配饰';
  }
  private activeKitIds():string[] {
    if(this.layered&&this.layered.status!=='unavailable')return this.layered.wardrobeItemIds;
    return this.partialUpper?this.partialUpper.kitIds:[];
  }
  private kitForZone(ids:string[],zone:Zone):string[] {
    const garments=upgradeWardrobe(this.wardrobeItems);
    return ids.filter(id=>garments.some(g=>g.id===id&&g.zone===zone));
  }
  private sameKit(a:string[],b:string[]):boolean {
    return a.length===b.length&&a.every(id=>b.includes(id));
  }
  private publishOutfit(ids:string[]):void {
    // Force ForEach to rebuild its children after a real outfit change.
    this.displayedKitIds=ids.slice();
    this.outfitRevision=this.outfitRevision+1;
  }
  private wardrobeForZone(zone:Zone):WardrobeItem[] {
    const ids=this.kitForZone(this.displayedKitIds,zone);
    const result:WardrobeItem[]=[];
    for(const id of ids) {
      const garment=this.wardrobeItems.find((item:WardrobeItem)=>item.id===id);
      if(garment)result.push(garment);
    }
    return result;
  }
  private swapCandidates(id:string):WardrobeItem[] {
    const catalog=upgradeWardrobe(this.wardrobeItems);
    const old=catalog.find(g=>g.id===id);
    if(!old)return [];
    const worn=new Set(this.displayedKitIds);
    const candidates=catalog.filter(g=>g.id!==id&&!worn.has(g.id)&&g.status==='ready'&&
      g.zone===old.zone&&(g.role===old.role ||
        (old.subtypeId!==undefined&&old.subtypeId!==''&&g.subtypeId===old.subtypeId))&&
      !this.layeredExcludes.includes(g.id));
    return this.wardrobeItems.filter((item:WardrobeItem)=>candidates.some(g=>g.id===item.id));
  }
  // First calculate the precise chosen kit. Only publish it if it is feasible.
  // This avoids a second, unconstrained optimizer run silently choosing the old clothes.
  private commitPinnedKit(ids:string[]):boolean {
    const base=this.lastPlanRequest;
    if(!base || !ids.length || new Set(ids).size!==ids.length) {
      this.swapMessage='无法切换：当前没有可验证的全天衣物方案。';return false;
    }
    const expected=new Set(ids);
    if(ids.some(id=>!base.garments.some(g=>g.id===id&&g.status==='ready'))) {
      this.swapMessage='无法切换：目标衣物已不在可用衣柜中。';return false;
    }
    const excluded=(base.excludedIds||[]).filter(id=>!expected.has(id));
    const request:PlanRequest={schemaVersion:2,garments:base.garments,scenes:base.scenes,
      preference:base.preference,excludedIds:excluded,requiredIds:[],lockedKitIds:ids.slice(),
      garmentCalibration:base.garmentCalibration};
    // A complete outfit must remain complete. Partial wardrobe mode is retained
    // only when the current view is already a partial outfit.
    const wasFull=this.layered!==null&&this.layered.status!=='unavailable';
    if(wasFull) {
      const candidate=planLayeredOutfit(request);
      if(candidate.status==='unavailable'||!this.sameKit(candidate.wardrobeItemIds,ids)) {
        this.swapMessage='无法采用所选组合：'+(candidate.warnings.join('；')||'全天穿脱或叠穿条件不满足')+'。已保留原方案。';
        return false;
      }
      this.layered=candidate;
      this.partialUpper=null;
      this.layeredWarnings=candidate.warnings.slice();
      this.indoorTips=this.usingQuickToday()?
        suggestIndoorAdjustments(request,candidate,this.state.quickBlocks||[]):[];
    } else {
      const candidate=planPartialUpper(request);
      if(candidate===null||!this.sameKit(candidate.kitIds,ids)) {
        this.swapMessage='无法采用所选组合：当前衣柜的叠穿或携带条件无法满足，原方案已保留。';
        return false;
      }
      this.layered=null;
      this.partialUpper=candidate;
      this.indoorTips=[];
    }
    this.pinnedKitIds=ids.slice();
    this.layeredExcludes=excluded;
    this.layeredRequiredIds=[];
    this.lastPlanRequest=request;
    this.publishOutfit(ids);
    this.swapTargetId='';
    this.otherPlansZone='';
    this.otherPlans=[];
    return true;
  }
  private replaceLayered(fromId:string,toId:string):void {
    if(!this.swapCandidates(fromId).some((item:WardrobeItem)=>item.id===toId)) {
      this.swapMessage='候选单品已变化，请刷新备选项后重试。';return;
    }
    const before=this.displayedKitIds.slice();
    const target=before.filter(id=>id!==fromId).concat(toId);
    if(this.commitPinnedKit(target)) {
      this.swapMessage='已将「'+this.itemName(fromId)+'」替换为「'+this.itemName(toId)+
        '」，照片、名称及全天穿脱方案已同步更新。';
    }
  }
  private toggleOtherPlans(zone:Zone):void {
    if(this.otherPlansZone===zone){this.otherPlansZone='';this.otherPlans=[];return;}
    this.otherPlansZone=zone;
    this.otherPlans=[];
    const req=this.lastPlanRequest;
    if(!req)return;
    const full=this.layered!==null&&this.layered.status!=='unavailable';
    this.otherPlans=findZoneAlternatives(req,this.displayedKitIds,zone,full,3);
  }
  private applyOtherPlan(option:ZoneOutfitAlternative):void {
    if(option.zone!==this.otherPlansZone ||
      !this.otherPlans.some((candidate:ZoneOutfitAlternative)=>
        candidate.zone===option.zone&&this.sameKit(candidate.kitIds,option.kitIds))) {
      this.swapMessage='备选方案已过期，请重新打开本区域的搭配思路。';return;
    }
    const before=this.displayedKitIds.slice();
    if(this.sameKit(before,option.kitIds)) {
      this.swapMessage='该方案与当前穿搭相同，请选择另一套。';return;
    }
    if(this.commitPinnedKit(option.kitIds)) {
      this.swapMessage='已采用「'+option.styleLabel+'」；本次仅更换'+
        (option.zone==='upper'?'上半身':option.zone==='lower'?'下半身':'鞋履')+
        '衣物，照片、名称与穿脱安排已更新。';
    }
  }
  private indoorGuidanceText(id:string):string {
    const tip=this.indoorTips.find((x:ConditionalIndoorTip)=>x.blockId===id);
    if(tip) return '进入室内时可脱：'+this.names(tip.removeIds)+
      '；再次外出前穿回（按室温 '+tip.indoorTemperatureC+'℃ 估计）';
    const block=(this.state.quickBlocks||[]).find((b:QuickBlock)=>b.id===id);
    if(block && block.statuses.includes('indoor') &&
      (block.statuses.includes('outdoor')||block.statuses.includes('walk')||block.statuses.includes('cycle')))
      return block.statuses.includes('noChange')?'这一时段标记为不便穿脱，保持当前方案':
        '这段时间室内外都可能出现，暂无能进一步降低模型不适评分的安全穿脱动作；可根据实际体感调整';
    return '';
  }
  private genericUpperRequest(weather:WeatherEnvelope):PlanRequest|null {
    if(!this.state.profile)return null;
    // Forecast samples are reference weather points, never fabricated itinerary.
    const today=chinaNowDate();
    const future=weather.hourly.filter(h=>toChinaDate(h.time)===today &&
      Date.parse(h.time)>Date.now() && h.temperatureC!==null && Number.isFinite(h.temperatureC));
    const hours=[8,13,19];
    const picks:HourlyWeather[]=[];
    for(const hour of hours) {
      const target=Date.parse(today+'T'+String(hour).padStart(2,'0')+':00:00+08:00');
      const candidates=future.filter(h=>Date.parse(h.time)>=target);
      const selected=(candidates.length?candidates:future).find(h=>!picks.some(p=>p.time===h.time));
      if(selected)picks.push(selected);
    }
    if(!picks.length && future.length)picks.push(future[0]);
    if(!picks.length)return null;
    const scenes:PlanScene[]=[];
    for(const h of picks) {
      const scene:PlanScene={
        id:'forecast-'+h.time,label:'室外天气参考 '+chinaClock(h.time),
        start:h.time,end:new Date(Date.parse(h.time)+3600000).toISOString(),
        environment:'outdoor',temperatureC:h.temperatureC,
        windSpeedMs:h.windSpeedMs,precipitationProbability:h.precipitationProbability,
        activity:'light',changeOpportunity:'none',dressCode:'casual'
      };
      scenes.push(scene);
    }
    return {schemaVersion:2,garments:upgradeWardrobe(this.wardrobeItems),scenes,
      preference:{thermalBias:this.state.profile.thermalPreference,
        carryCapacityUnits:this.state.plannerCarryUnits??5,
        actionCost:this.state.plannerActionCost??0.3,
        calibration:this.state.layeredCalibration},excludedIds:this.layeredExcludes,
      requiredIds:this.layeredRequiredIds,lockedKitIds:this.pinnedKitIds};
  }
  private rebuildLayered(weather:WeatherEnvelope):void {
    this.layered=null;this.partialUpper=null;this.partialFromQuick=false;
    this.indoorTips=[];this.layeredWarnings=[];this.layeredSource='';
    this.lastPlanRequest=null;this.otherPlansZone='';this.otherPlans=[];
    if(!this.state.profile){this.publishOutfit([]);return;}
    if(this.wardrobeItems.length===0) {
      this.layeredWarnings=['请先在「衣柜」添加上装、下装和鞋履，以启用真实单品分层规划'];
      this.publishOutfit([]);return;
    }
    if(this.usingQuickToday()) {
      const built=buildQuickPlanRequest(chinaNowDate(),new Date().toISOString(),
        this.state.quickBlocks||[],weather,this.state.profile,this.wardrobeItems,this.layeredExcludes,
        this.state.plannerCarryUnits,this.state.plannerActionCost,this.state.layeredCalibration);
      this.layeredWarnings=built.warnings;
      if(built.request) {built.request.requiredIds=this.layeredRequiredIds;
        built.request.lockedKitIds=this.pinnedKitIds;
        this.lastPlanRequest=built.request;
        this.layered=planLayeredOutfit(built.request);this.layeredSource='quick';
        this.indoorTips=suggestIndoorAdjustments(built.request,this.layered,this.state.quickBlocks||[]);
        if(this.layered.status==='unavailable') {
          this.partialUpper=planPartialUpper(built.request);
          this.partialFromQuick=true;
        }
      }
    } else {
      const built=adaptV1ToLayered(this.makeRequest(weather),this.wardrobeItems,{
        carryCapacityUnits:this.state.plannerCarryUnits,
        actionCost:this.state.plannerActionCost
      });
      this.layeredWarnings=built.warnings;
      if(built.request) {built.request.excludedIds=this.layeredExcludes;
        built.request.requiredIds=this.layeredRequiredIds;
        built.request.lockedKitIds=this.pinnedKitIds;
        this.lastPlanRequest=built.request;
        built.request.preference.calibration=this.state.layeredCalibration;
        this.layered=planLayeredOutfit(built.request);this.layeredSource='schedule';
        if(this.layered.status==='unavailable'){
          this.partialUpper=planPartialUpper(built.request);this.partialFromQuick=true;
        }
      }
    }
    if(this.layered)this.layeredWarnings=this.layeredWarnings.concat(this.layered.warnings);
    if((!this.layered || this.layered.status==='unavailable') && !this.partialUpper) {
      const reference=this.genericUpperRequest(weather);
      if(reference) {
        this.lastPlanRequest=reference;
        const hasAllZones=['upper','lower','feet'].every(zone=>
          reference.garments.some(g=>g.zone===zone&&g.status==='ready'&&
            !(reference.excludedIds||[]).includes(g.id)));
        if(hasAllZones && !this.usingQuickToday()) {
          const candidate=planLayeredOutfit(reference);
          if(candidate.status!=='unavailable') {
            this.layered=candidate;
            this.layeredSource='reference';
            this.layeredWarnings=['未提供活动：按室外天气参考时刻选衣，未推断室内温度或真实穿脱时间'].concat(candidate.warnings);
          }
        }
        if(!this.layered || this.layered.status==='unavailable')this.partialUpper=planPartialUpper(reference);
      }
    }
    this.publishOutfit(this.activeKitIds());
  }
  private excludeLayered(id:string):void {
    this.layeredExcludes=this.layeredExcludes.includes(id)?this.layeredExcludes.filter(x=>x!==id):
      this.layeredExcludes.concat(id);
    this.layeredRequiredIds=this.layeredRequiredIds.filter(x=>x!==id);
    this.pinnedKitIds=[];
    this.swapTargetId='';this.swapMessage='';
    const weather=this.cachedWeatherForToday();if(weather)this.rebuildLayered(weather);
  }
  private clearLayeredExcludes():void {
    this.layeredExcludes=[];this.layeredRequiredIds=[];this.pinnedKitIds=[];this.swapTargetId='';this.swapMessage='';
    const weather=this.cachedWeatherForToday();if(weather)this.rebuildLayered(weather);
  }
  private makeRequest(weather:WeatherEnvelope):RecommendRequest {
    const date=chinaNowDate();
    const segments:Segment[]=this.usingQuickToday()?[]:this.state.dailyDate===date&&this.state.dailySegments!==null?
      this.state.dailySegments:expandRoutine(date,this.state.routine);
    return {schemaVersion:SCHEMA_VERSION,inputRevision:this.state.inputRevision,
      context:{targetDate:date,now:new Date().toISOString(),timeZone:'Asia/Shanghai',cityId:this.state.profile!.cityId},
      profile:this.state.profile!,itinerary:{mode:segments.length?'personalized':'general',segments},
      today:{excludedCategories:this.temporaryExcludes,goal:this.state.profile!.carryPreference==='minimal'?'lightCarry':'comfort'},
      weather,sceneAdjustments:this.state.adjustments};
  }
  private async applyWeather(w:WeatherEnvelope):Promise<void> {
    if(!this.state.profile || this.state.profile.cityId!==w.cityId || (this.mode==='live'&&w.sourceMode!=='live'))return;
    if(this.mode==='demo' && w.sourceMode!=='demo')return;
    const req=this.makeRequest(w);
    const r=recommend(req);
    this.current=r;
    const s=this.copyState();
    const snapshots=s.snapshots.filter(x=>x.id!==r.id);
    snapshots.push({schemaVersion:1,id:r.id,request:req,response:r,createdAt:req.context.now});
    const cached=s.weatherCache.filter(x=>!(x.cityId===w.cityId&&toChinaDate(x.fetchedAt)===req.context.targetDate));
    cached.push(w);
    s.snapshots=snapshots;s.weatherCache=cached;await this.persist(s);
    this.rebuildLayered(w);
    this.candidates=proposeCalibration(this.state.feedback,this.state.snapshots,this.state.profile!,this.state.adjustments,new Date().toISOString());
  }
  private async refresh():Promise<void> {
    if(!this.state.profile)return;
    const city=this.state.profile.cityId,date=chinaNowDate(),ticket=++this.sequence;
    this.loading=true;this.notice='';
    if(this.mode==='demo') {
      await this.applyWeather(demoWeather(city,date,new Date().toISOString()));
      this.loading=false;return;
    }
    const cache=this.state.weatherCache.find(x=>x.cityId===city&&x.sourceMode==='live'&&
      x.hourly.some(h=>toChinaDate(h.time)===date));
    if(cache)await this.applyWeather(cache);
    try {
      const w=await this.client.read(city,date);
      if(ticket===this.sequence&&this.mode==='live'&&this.state.profile?.cityId===city) await this.applyWeather(w);
    } catch(_e) {
      if(ticket===this.sequence) {
        this.notice=API_BASE_URL.includes('YOUR-HTTPS-SERVER')?'请先在 WeatherClient.ets 配置可访问的 HTTPS 天气代理地址':
          '天气获取失败。已保留可用缓存；可点击刷新重试';
        if(!cache)this.current=null;
      }
    } finally {if(ticket===this.sequence)this.loading=false;}
  }
  private async finishOnboard():Promise<void> {
    const s=this.copyState();s.inputRevision++;
    s.profile=defaultProfile(this.chosenCity,this.chosenThermal,this.chosenCityLabel);
    await this.persist(s);
    await this.refresh();
    if(this.state.promptSeenDate!==chinaNowDate())this.openQuickPrompt();
  }
  private async updateProfile(city:string,thermal:'coldSensitive'|'neutral'|'heatSensitive',carry:'minimal'|'normal',excluded:string[],regionLabel:string=''):Promise<void> {
    if(!this.state.profile)return;
    const p=JSON.parse(JSON.stringify(this.state.profile)) as Profile;
    const cityChanged=p.cityId!==city;const carryChanged=p.carryPreference!==carry;
    p.revision++;p.cityId=city;if(regionLabel)p.cityLabel=regionLabel;p.thermalPreference=thermal;p.carryPreference=carry;p.excludedCategories=excluded;
    this.temporaryExcludes=[];this.layeredExcludes=[];this.layeredRequiredIds=[];this.pinnedKitIds=[];
    const s=this.copyState();s.profile=p;s.inputRevision++;
    if(carryChanged)s.plannerCarryUnits=carry==='minimal'?2.2:5;
    if(cityChanged) {
      s.quickDate='';s.quickBlocks=[];s.promptSeenDate='';
      s.todayInputDate='';s.todayInput='schedule';
    }
    await this.persist(s);
    await this.refresh();
    if(cityChanged)this.openQuickPrompt();
  }
  // Three independent TextPicker wheels, with server-backed cascading options.
  // Only the selected province and city are requested; the nationwide catalog
  // stays on the backend, so opening the picker does not download every county.
  private async openRegionPicker():Promise<void> {
    this.regionPickerOpen=true;
    this.regionCandidate=null;this.regionQuery='';this.regionResults=[];
    this.regionProvinces=[];this.regionCities=[];this.regionCounties=[];
    this.regionProvinceIndex=0;this.regionCityIndex=0;this.regionCountyIndex=0;
    this.regionSelectedProvince='';this.regionSelectedCity='';
    this.regionCatalogStatus='';
    await this.fetchProvinces();
  }
  private async fetchProvinces():Promise<void> {
    const ticket=++this.regionSequence;
    this.regionBusy=true;
    try {
      const result=await this.regionClient.children();
      if(ticket!==this.regionSequence)return;
      this.regionProvinces=result.items;
      this.regionCatalogStatus=result.catalogMode==='national'?
        '全国地区字典已加载，共 '+result.regionCount+' 条':
        '当前服务仅包含六个示例城市，请先导入全国数据并部署';
      if(result.items.length>0){
        // Reopen near the saved province/municipality instead of always starting at Beijing.
        const savedId=this.state.profile?.cityId || this.chosenCity;
        const savedLabel=this.state.profile?.cityLabel || this.chosenCityLabel;
        const savedIndex=result.items.findIndex((r:RegionOption)=>
          (savedId.length===6 && /^\d{6}$/.test(savedId) && savedId.slice(0,2)===r.id.slice(0,2)) ||
          (savedLabel.indexOf(r.name)>=0));
        const index=savedIndex>=0?savedIndex:0;
        await this.pickProvince(result.items[index],index,savedId);
      }
    }catch(_e){if(ticket===this.regionSequence)this.notice='地区列表获取失败，请检查网络并重试';}
    finally{if(ticket===this.regionSequence)this.regionBusy=false;}
  }
  private async pickProvince(r:RegionOption,index:number,preferredId:string=''):Promise<void> {
    const ticket=++this.regionSequence;
    this.regionProvinceIndex=index;
    this.regionCityIndex=0;this.regionCountyIndex=0;
    this.regionSelectedProvince=r.id;this.regionSelectedCity='';
    this.regionCities=[];this.regionCounties=[];this.regionResults=[];
    this.regionCandidate=null;
    if(r.level==='city'){
      // Fallback mode: the backend only has six city-level options.
      this.regionCandidate=r;this.regionBusy=false;return;
    }
    this.regionBusy=true;
    try {
      const result=await this.regionClient.children(r.id);
      if(ticket!==this.regionSequence)return;
      this.regionCities=result.items;
      if(result.items.length>0){
        const savedLabel=this.state.profile?.cityLabel || this.chosenCityLabel;
        const cityIndex=preferredId.length===6?result.items.findIndex((c:RegionOption)=>
          c.id===preferredId || c.id.slice(0,4)===preferredId.slice(0,4)):-1;
        const labelIndex=cityIndex<0 && preferredId!==''?
          result.items.findIndex((c:RegionOption)=>savedLabel.indexOf(c.name)>=0):-1;
        const indexToUse=cityIndex>=0?cityIndex:(labelIndex>=0?labelIndex:0);
        await this.pickCity(result.items[indexToUse],indexToUse,preferredId);
      }else{
        this.regionCandidate=r;
      }
    }catch(_e){if(ticket===this.regionSequence)this.notice='加载城市失败，请重试';}
    finally{if(ticket===this.regionSequence)this.regionBusy=false;}
  }
  private async pickCity(r:RegionOption,index:number,preferredId:string=''):Promise<void> {
    const ticket=++this.regionSequence;
    this.regionCityIndex=index;
    this.regionCountyIndex=0;
    this.regionSelectedCity=r.id;
    this.regionCandidate=null;
    this.regionCounties=[];
    this.regionBusy=true;
    try {
      const result=await this.regionClient.children(r.id);
      if(ticket!==this.regionSequence)return;
      this.regionCounties=result.items;
      if(result.items.length>0){
        const savedIndex=preferredId!==''?result.items.findIndex((c:RegionOption)=>c.id===preferredId):-1;
        this.regionCountyIndex=savedIndex>=0?savedIndex:0;
        this.regionCandidate=result.items[this.regionCountyIndex];
      }else{
        // District list can legitimately be absent for a city-level place.
        this.regionCandidate=r;
      }
    }catch(_e){
      if(ticket===this.regionSequence){this.regionCandidate=r;this.notice='加载区县失败，请重试';}
    }
    finally{if(ticket===this.regionSequence)this.regionBusy=false;}
  }
  private onProvinceWheel(index:number):void {
    if(index<0||index>=this.regionProvinces.length)return;
    const target=this.regionProvinces[index];
    if(target.id!==this.regionSelectedProvince)this.pickProvince(target,index);
  }
  private onCityWheel(index:number):void {
    if(index<0||index>=this.regionCities.length)return;
    const target=this.regionCities[index];
    if(target.id!==this.regionSelectedCity)this.pickCity(target,index);
  }
  private onCountyWheel(index:number):void {
    if(index<0||index>=this.regionCounties.length)return;
    this.regionCountyIndex=index;
    this.regionCandidate=this.regionCounties[index];
  }
  private showRegionWheels():void {
    this.regionQuery='';this.regionResults=[];
    this.regionCandidate=this.regionCounties[this.regionCountyIndex] ||
      this.regionCities[this.regionCityIndex] || this.regionProvinces[this.regionProvinceIndex] || null;
  }
  private async searchRegion():Promise<void> {
    const q=this.regionQuery.trim();
    if(q.length<1){this.notice='请输入城市或区县名称';return;}
    this.regionBusy=true;
    try {
      const result=await this.regionClient.search(q);
      this.regionResults=result.items;
      if(result.items.length>0)this.regionCandidate=null;
      if(!result.items.length)this.notice='没有匹配结果，可尝试上级城市名称';
    }catch(_e){this.notice='搜索失败，请检查网络';}
    finally{this.regionBusy=false;}
  }
  private async detectRegion():Promise<void> {
    this.locationBusy=true;this.regionPickerOpen=true;
    try {
      const context=this.getUIContext().getHostContext() as common.UIAbilityContext;
      const found:LocationCandidate=await detectAdministrativeArea(context);
      const term=found.district||found.city;
      const result=await this.regionClient.search(term);
      const matches=result.items.filter(x=>
        (!found.province||x.province.includes(found.province)||found.province.includes(x.province)) &&
        (!found.city||x.city.includes(found.city)||found.city.includes(x.city)));
      this.regionResults=matches.length?matches:result.items;
      this.regionCandidate=matches.length===1?matches[0]:null;
      this.regionQuery=term;
      this.notice=this.regionCandidate?'已识别 '+this.regionCandidate.label+'，请确认后保存':'定位候选可能不唯一，请确认正确的地区';
    }catch(e){this.notice=e instanceof Error?e.message:'定位失败，可使用手动搜索';}
    finally{this.locationBusy=false;}
  }
  private async saveRegionSelection():Promise<void> {
    const choice=this.regionCandidate;
    if(!choice)return;
    if(this.state.profile){
      await this.updateProfile(choice.id,this.state.profile.thermalPreference,this.state.profile.carryPreference,this.state.profile.excludedCategories,choice.label);
    }else{
      this.chosenCity=choice.id;this.chosenCityLabel=choice.label;
    }
    this.regionPickerOpen=false;
    this.regionCandidate=null;
    this.regionResults=[];
    if(this.notice==='')this.notice='已选择 '+choice.label;
  }
  private async changeMode(next:string):Promise<void> {
    if(!this.store || this.mode===next)return;
    this.sequence++;const currentProfile=this.state.profile;
    this.mode=next;this.current=null;this.layered=null;this.layeredExcludes=[];this.layeredRequiredIds=[];this.pinnedKitIds=[];this.temporaryExcludes=[];this.candidates=[];
    let loaded=await this.store.load(next);
    if(next==='demo'&&!loaded.profile&&currentProfile) {
      const copied=JSON.parse(JSON.stringify(currentProfile)) as Profile;
      copied.revision=1;loaded.profile=copied;loaded.inputRevision=1;
    }
    this.state=loaded;
    this.wardrobeSelections=[];
    await this.loadWardrobeForToday();
    if(loaded.profile) {await this.refresh();if(this.state.promptSeenDate!==chinaNowDate())this.openQuickPrompt();}
  }
  private async savePlan():Promise<void> {
    const list=this.currentPlanList();
    const date=chinaNowDate();
    const err=validateSegments(date,expandRoutine(date,list));
    if(err.length){this.notice=err[0];return;}
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=date;s.dailySegments=expandRoutine(date,list);s.todayInputDate=date;s.todayInput='schedule';}
    else s.routine=list;
    await this.persist(s);
    this.notice=this.planMode==='today'?'已保存今天的安排，常用安排未修改':'已保存常用安排';
    this.tab=0;await this.refresh();
  }
  private currentPlanList():RoutineSegment[] {
    const date=chinaNowDate();
    if(this.planMode==='routine')return this.state.routine;
    if(this.state.dailyDate===date&&this.state.dailySegments!==null) return this.state.dailySegments.map((s: Segment): RoutineSegment => ({
      id:s.id,label:s.label,startHHmm:reportTime(s.start),endHHmm:reportTime(s.end),environment:s.environment,
      outdoorMinutes:s.outdoorMinutes,activity:s.activity,transport:s.transport,indoorClimate:s.indoorClimate,dressCode:s.dressCode
    }));
    return this.state.routine;
  }
  private openEditor(index:number):void {
    const all=this.currentPlanList();this.editorIndex=index;
    this.editing=index<0?emptyRoutine():JSON.parse(JSON.stringify(all[index])) as RoutineSegment;
    this.editorOpen=true;this.notice='';
  }
  private editField(field:string,v:string):void {
    const x=JSON.parse(JSON.stringify(this.editing)) as RoutineSegment;
    if(field==='label')x.label=v;
    if(field==='start')x.startHHmm=v;
    if(field==='end')x.endHHmm=v;
    if(field==='outdoor')x.outdoorMinutes=Number(v);
    if(field==='environment'){x.environment=v as 'indoor'|'outdoor'|'mixed';if(v==='indoor')x.outdoorMinutes=0;}
    if(field==='transport')x.transport=v as 'walk'|'cycle'|'transit'|'car'|'none';
    if(field==='climate')x.indoorClimate=v as 'neutral'|'cool'|'warm'|'unknown';
    if(field==='activity')x.activity=v as 'sedentary'|'light'|'moderate';
    if(field==='dress')x.dressCode=v as 'casual'|'smartCasual';
    this.editing=x;
  }
  private async saveEditor():Promise<void> {
    if(!/^\d\d:\d\d$/.test(this.editing.startHHmm)||!/^\d\d:\d\d$/.test(this.editing.endHHmm)) {
      this.notice='时间须为 HH:mm，例如 08:30';return;
    }
    const list=this.currentPlanList().slice();
    if(this.editorIndex<0)list.push(this.editing);else list[this.editorIndex]=this.editing;
    const err=validateSegments(chinaNowDate(),expandRoutine(chinaNowDate(),list));
    if(err.length){this.notice=err[0];return;}
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=chinaNowDate();s.dailySegments=expandRoutine(chinaNowDate(),list);s.todayInputDate=chinaNowDate();s.todayInput='schedule';}
    else s.routine=list;
    await this.persist(s);
    this.editorOpen=false;this.notice='活动已保存';await this.refresh();
  }
  private async removeSegment(index:number):Promise<void> {
    const list=this.currentPlanList().filter((_x,i)=>i!==index);
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=chinaNowDate();s.dailySegments=expandRoutine(chinaNowDate(),list);s.todayInputDate=chinaNowDate();s.todayInput='schedule';}
    else s.routine=list;
    await this.persist(s);
    await this.refresh();
  }
  private async changeExcluded(id:string):Promise<void> {
    const p=this.state.profile!;const next=p.excludedCategories.includes(id)?p.excludedCategories.filter(x=>x!==id):p.excludedCategories.concat(id);
    await this.updateProfile(p.cityId,p.thermalPreference,p.carryPreference,next);
  }
  private async tryAlternative(id:string):Promise<void> {
    if(!this.current)return;
    this.temporaryExcludes=[id];this.alternateOpen=false;
    const w=this.state.weatherCache.filter(x=>x.cityId===this.state.profile!.cityId&&x.sourceMode===this.mode).slice(-1)[0];
    if(w)await this.applyWeather(w);
    this.notice='已临时排除 '+garment(id).label+'；仅影响本次建议';
  }
  private async clearAlternative():Promise<void> {
    this.temporaryExcludes=[];
    const w=this.state.weatherCache.filter(x=>x.cityId===this.state.profile!.cityId&&x.sourceMode===this.mode).slice(-1)[0];
    if(w)await this.applyWeather(w);
    this.notice='已恢复原始排除条件';
  }
  private feedbackChoices():FeedbackChoice[] {
    const choices:FeedbackChoice[]=[];
    const today=chinaNowDate(), now=Date.now();
    const snapshots=this.state.snapshots.slice().reverse();
    for(let i=0;i<snapshots.length;i++){
      const snap=snapshots[i];
      if(snap.response.sourceMode!==this.mode || snap.response.targetDate!==today || snap.response.status==='conflict')continue;
      for(let j=0;j<snap.request.itinerary.segments.length;j++){
        const seg=snap.request.itinerary.segments[j];
        if(Date.parse(seg.start)>now || Date.parse(snap.createdAt)>Date.parse(seg.end))continue;
        if(choices.some(x=>x.segmentId===seg.id))continue;
        choices.push({recommendationId:snap.id,segmentId:seg.id,label:seg.label+' · '+reportTime(seg.start)+'（原方案 '+reportTime(snap.createdAt)+'）'});
      }
    }
    return choices.slice(0,6);
  }
  private async recordFeedback():Promise<void> {
    if(!this.chosenFeedbackSegment||!this.chosenFeedbackRecommendation)return;
    const snap=this.state.snapshots.find(s=>s.id===this.chosenFeedbackRecommendation);
    if(!snap)return;
    const f:Feedback={id:'feedback-'+snap.id+'-'+this.chosenFeedbackSegment,
      recommendationId:snap.id,segmentId:this.chosenFeedbackSegment,recordedAt:new Date().toISOString(),
      followed:this.followed,feeling:this.feeling,sourceMode:this.mode as 'live'|'demo',reason:null};
    try {
      const feedback=upsertFeedback(this.state.feedback,f,snap);
      const s=this.copyState();s.feedback=feedback;
      await this.persist(s);this.feedbackOpen=false;this.notice='体感反馈已记录，可以再次修改';
      this.candidates=proposeCalibration(this.state.feedback,this.state.snapshots,this.state.profile!,this.state.adjustments,new Date().toISOString());
    } catch(e) {this.notice='只能对已开始且有原方案记录的活动提交反馈';}
  }
  private async applyCalibration(c:CalibrationCandidate):Promise<void> {
    const a=acceptCalibration(c,this.state.profile!,this.state.adjustments,new Date().toISOString());
    const s=this.copyState();s.adjustments=a;s.inputRevision++;await this.persist(s);
    this.candidates=[];this.notice='已确认场景修正，可随时在“我的”撤销';await this.refresh();
  }
  private async removeCalibration(key:string):Promise<void> {
    const s=this.copyState();s.adjustments=s.adjustments.filter(x=>x.sceneKey!==key);s.inputRevision++;await this.persist(s);
    await this.refresh();
  }
  private async clearEverything():Promise<void> {
    if(!this.store)return;
    await this.store.clear();
    // '清除本机全部资料'也要清除独立衣柜和照片，避免残留。
    await new WardrobeStore(this.getUIContext().getHostContext() as common.UIAbilityContext).clearAll();
    this.sequence++;
    this.state=blankState();this.current=null;this.mode='live';this.tab=0;this.clearConfirm=false;
    this.wardrobeLoadSequence++;this.wardrobeItems=[];this.wardrobeSelections=[];this.wardrobeMessage='';
    this.candidates=[];this.temporaryExcludes=[];this.layeredExcludes=[];this.layeredRequiredIds=[];this.pinnedKitIds=[];this.layered=null;
    this.quickPromptOpen=false;this.notice='本机数据已清除';
  }
  @Builder
  private noticeBar() {
    if(this.mode==='demo') {
      Text('演示数据｜人工构造天气，不能作为实况使用')
        .width('100%').fontSize(13).fontColor('#813C10').backgroundColor('#FFF0DA').padding(12)
    }
    if(this.notice!=='') {
      Text(this.notice).fontSize(13).fontColor('#8E3A24').backgroundColor('#FFF0E9')
        .padding(10).borderRadius(9).width('100%')
    }
  }
  @Builder
  private onboarding() {
    Scroll() {
      Column({space:16}) {
        Text('欢迎使用 Wearcast').fontSize(28).fontWeight(FontWeight.Bold)
        Text('先用一分钟设置城市和冷热习惯。你可以跳过行程，直接查看一般参考。').fontSize(15).fontColor('#66727A')
        Text('所在地区').fontWeight(FontWeight.Bold)
        Text(this.chosenCityLabel).fontSize(15)
        Button('搜索 / 选择全国省市区县').backgroundColor('#28766F').onClick(()=>this.openRegionPicker())
        Button(this.locationBusy?'正在定位…':'自动定位当前位置').enabled(!this.locationBusy).onClick(()=>this.detectRegion())
        if(this.regionPickerOpen){this.regionPicker()}
        Text('你的冷热倾向').fontWeight(FontWeight.Bold)
        Row() {
          ChoiceChip({label:'比较怕冷', selected:this.chosenThermal==='coldSensitive', onChoose:()=>this.chosenThermal='coldSensitive'})
          ChoiceChip({label:'适中', selected:this.chosenThermal==='neutral', onChoose:()=>this.chosenThermal='neutral'})
          ChoiceChip({label:'比较怕热', selected:this.chosenThermal==='heatSensitive', onChoose:()=>this.chosenThermal='heatSensitive'})
        }
        Text('常用行程稍后在“安排”设置；系统不会自动假设你每天通勤。').fontSize(13).fontColor('#66727A')
        Button('完成设置并查看今天').backgroundColor('#28766F').width('100%').onClick(()=>this.finishOnboard())
      }.padding(22).width('100%')
    }
  }
  @Builder
  private wardrobeOutfitCard(slot:WardrobeMatchSlot) {
    Column({space:8}) {
      Row() {
        Text(slot.role+' · '+slot.targetLabel).fontSize(14).fontWeight(FontWeight.Medium)
        Blank()
        if(slot.candidateIds.length>1) {
          Button('换一件 ('+slot.candidateIds.length+')').fontSize(12)
            .backgroundColor('#E2EFEB').fontColor('#275C56')
            .onClick(()=>this.nextWardrobeItem(slot))
        }
      }.width('100%')
      if(this.selectedWardrobeItem(slot)!==null) {
        Row({space:12}) {
          if(this.selectedWardrobeItem(slot)!.photoPath) {
            Image(wardrobePhotoUri(this.selectedWardrobeItem(slot)!.photoPath))
              .objectFit(ImageFit.Cover).width(84).height(88).borderRadius(10)
          } else {
            Column() { Text('无照片').fontSize(12).fontColor('#78928E') }
              .justifyContent(FlexAlign.Center).width(84).height(88)
              .backgroundColor('#EAF1F0').borderRadius(10)
          }
          Column({space:5}) {
            Text(this.selectedWardrobeItem(slot)!.name).fontSize(16).fontWeight(FontWeight.Medium)
            Text('厚度：'+this.selectedWardrobeItem(slot)!.warmth+
              (this.selectedWardrobeItem(slot)!.color?' · '+this.selectedWardrobeItem(slot)!.color:''))
              .fontSize(12).fontColor('#65767A')
            if(slot.requiredAttributes.length>0) {
              Text('已核对标签：'+slot.requiredAttributes.join('、')).fontSize(12).fontColor('#28766F')
            }
          }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        }.width('100%')
      } else {
        Text('衣柜里尚无符合此项要求的衣物，可参考上方的通用方案。')
          .fontColor('#946A3A').fontSize(13)
        if(slot.requiredAttributes.length>0) {
          Text('此项需明确标注：'+slot.requiredAttributes.join('、')).fontColor('#946A3A').fontSize(12)
        }
      }
    }.padding(12).borderRadius(12).backgroundColor('#F3F8F6').width('100%')
  }
  @Builder
  private wardrobeOutfit() {
    Column({space:12}) {
      Row() {
        Text('我的衣柜搭配').fontSize(19).fontWeight(FontWeight.Bold)
        Blank()
        Button('管理衣柜').fontSize(12).backgroundColor('#E5EEED')
          .fontColor('#23554E').onClick(()=>this.tab=2)
      }.width('100%')
      if(this.wardrobeMessage!=='') {
        Text(this.wardrobeMessage).fontSize(13).fontColor('#9B4637')
      }
      if(this.wardrobeItems.length===0) {
        Text('衣柜尚未录入衣物。上方通用建议仍然可用；添加衣物后，这里会展示你的真实单品。')
          .fontSize(13).fontColor('#667479')
      } else {
        Text('先按天气与行程生成通用方案，再按衣物分类和厚度匹配；衣型、实际保暖效果请自行核对。')
          .fontSize(12).fontColor('#667479')
        ForEach(this.wardrobeSlots(),(slot:WardrobeMatchSlot)=>{
          this.wardrobeOutfitCard(slot)
        },(slot:WardrobeMatchSlot)=>slot.key)
        Text('“换一件”只更换同一推荐类别下已匹配的单品，不改变原天气建议。')
          .fontSize(12).fontColor('#667479')
      }
    }.padding(16).backgroundColor('#FFFFFF').borderRadius(16).width('100%')
  }
  @Builder
  private kitItemRow(item:WardrobeItem) {
    Row({space:10}) {
      if(item.photoPath) {
        Image(wardrobePhotoUri(item.photoPath))
          .objectFit(ImageFit.Cover).width(54).height(60).borderRadius(8)
      }
      Column({space:3}) {
        Text(item.name).fontSize(14).fontWeight(FontWeight.Medium)
        Text(this.categoryForItem(item.id)).fontSize(12).fontColor('#6A807A')
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button('换一件').fontSize(11).backgroundColor('#E5F0ED').fontColor('#245B54')
        .onClick(()=>{this.swapTargetId=this.swapTargetId===item.id?'':item.id;this.swapMessage='';})
    }.width('100%')
    if(this.swapTargetId===item.id) {
      if(this.swapCandidates(item.id).length===0) {
        Text('衣柜中暂无同区域、同叠穿层级或同具体品类的其他可穿单品。')
          .fontSize(12).fontColor('#9A603D').width('100%')
      } else {
        Text('选择替换品；系统将重新检验全天穿脱和舒适度：')
          .fontSize(12).fontColor('#607872').width('100%')
        Flex({wrap:FlexWrap.Wrap}) {
          ForEach(this.swapCandidates(item.id),(alternative:WardrobeItem)=>{
            Button(alternative.name).fontSize(12).backgroundColor('#DCECE8').fontColor('#285D55')
              .margin({right:6,bottom:6}).onClick(()=>this.replaceLayered(item.id,alternative.id))
          },(alternative:WardrobeItem)=>alternative.id)
        }.width('100%')
      }
    }
  }
  @Builder
  private kitSummary() {
    Column({space:10}) {
      Text('今日固定衣物组合').fontSize(16).fontWeight(FontWeight.Bold).width('100%')
      Text('搭配界面 V4.5 · 当前选中 '+this.displayedKitIds.length+' 件衣物')
        .fontSize(11).fontColor('#72867E').width('100%')
      Text('按身体区域管理搭配；衣物照片和名称均从当前采用的单品读取。')
        .fontSize(12).fontColor('#667A75').width('100%')
      if(this.pinnedKitIds.length>0) {
        Row() {
          Text('当前为手动选定的全天衣物').fontSize(12).fontColor('#276358').layoutWeight(1)
          Button('恢复自动搭配').fontSize(11).backgroundColor('#DDEDE7').fontColor('#235D53')
            .onClick(()=>this.clearLayeredExcludes())
        }.width('100%')
      }
      if(this.swapMessage!=='') {
        Text(this.swapMessage).fontSize(12).fontColor('#8F613E').width('100%')
      }
      ForEach(OUTFIT_REGIONS,(region:OutfitRegion)=>{
        Column({space:8}) {
          Row() {
            Text(region.label).fontSize(16).fontWeight(FontWeight.Bold).fontColor('#285E56')
            Blank()
            Text(this.wardrobeForZone(region.zone).length+' 件').fontSize(12).fontColor('#617B74')
          }.width('100%')
          Text(region.hint).fontSize(11).fontColor('#738781').width('100%')
          if(this.wardrobeForZone(region.zone).length===0) {
            Text('此区域尚无可用的搭配衣物').fontSize(12).fontColor('#9D6745')
          } else {
            ForEach(this.wardrobeForZone(region.zone),(item:WardrobeItem)=>{
              this.kitItemRow(item)
            },(item:WardrobeItem)=>item.id+'#'+String(this.outfitRevision))
            Button(this.otherPlansZone===region.zone?'收起本区域的其他搭配':'查看'+region.label+'的其他搭配思路')
              .fontSize(12).backgroundColor('#E1EDE9').fontColor('#245C54').width('100%')
              .onClick(()=>this.toggleOtherPlans(region.zone))
            if(this.otherPlansZone===region.zone) {
              Text('只调整'+region.label+'，保持其他区域的衣物不变。')
                .fontSize(12).fontColor('#697C75').width('100%')
              if(this.otherPlans.length===0) {
                Text('目前没有找到本区域的其他可行组合，可在衣柜中补充同层衣物。')
                  .fontSize(12).fontColor('#9B603E').width('100%')
              }
              ForEach(this.otherPlans,(option:ZoneOutfitAlternative)=>{
                Column({space:6}) {
                  Text(option.styleLabel).fontSize(13).fontWeight(FontWeight.Medium)
                  Text(this.names(this.kitForZone(option.kitIds,region.zone)))
                    .fontSize(13).fontColor('#285D55')
                  Text('与当前区别：'+this.names(option.changedItemIds))
                    .fontSize(11).fontColor('#637A74')
                  Button('采用此'+region.label+'组合').fontSize(12).backgroundColor('#28766F')
                    .onClick(()=>this.applyOtherPlan(option))
                }.padding(10).backgroundColor('#FFFFFF').borderRadius(10).width('100%')
              },(option:ZoneOutfitAlternative)=>option.zone+'|'+option.kitIds.join('|'))
            }
          }
        }.padding(12).borderRadius(12).backgroundColor('#EDF4F1').width('100%')
      },(region:OutfitRegion)=>region.zone+'#'+String(this.outfitRevision))
    }.padding(12).borderRadius(12).backgroundColor('#F2F8F5').width('100%')
  }
  @Builder
  private partialUpperCard() {
    if(this.partialUpper && this.partialUpper.scenes.length>0) {
      Column({space:11}) {
        Text('现有衣物 · 已录入区域搭配').fontSize(19).fontWeight(FontWeight.Bold).width('100%')
        Text(this.partialFromQuick?'依据当天状态生成固定衣物组合，允许从外层穿脱。':
          '未填写活动：按照室外天气采样选出一套衣服，不推断实际穿脱时刻。')
          .fontSize(12).fontColor('#65767A').width('100%')
        this.kitSummary()
        Text('出发时穿：'+this.names(this.partialUpper.initialWornIds))
          .fontSize(14).fontColor('#245E54').width('100%')
        if(this.partialUpper.initialCarriedIds.length>0) {
          Text('出发时携带：'+this.names(this.partialUpper.initialCarriedIds))
            .fontSize(13).width('100%')
        }
        if(this.partialFromQuick) {
          Text('全天穿脱变化 · '+this.partialUpper.totalActions+' 件次')
            .fontSize(15).fontWeight(FontWeight.Medium).width('100%')
          ForEach(this.partialUpper.scenes.filter((x:PartialUpperScene)=>
            x.takeOffIds.length>0||x.putOnIds.length>0),(scene:PartialUpperScene)=>{
            Column({space:5}) {
              Text(scene.label).fontSize(14).fontWeight(FontWeight.Bold)
              if(scene.takeOffIds.length>0)Text('脱下：'+this.names(scene.takeOffIds)).fontSize(13)
              if(scene.putOnIds.length>0)Text('穿上：'+this.names(scene.putOnIds)).fontSize(13)
            }.padding(10).backgroundColor('#EDF5F2').borderRadius(10).width('100%')
          },(scene:PartialUpperScene)=>scene.sceneId)
          if(this.partialUpper.totalActions===0) {
            Text('无需要改变穿着的时段，全天维持初始组合。')
              .fontSize(12).fontColor('#657A73').width('100%')
          }
        } else {
          Text('没有指定行程，采样时段的详细穿着列表已合并。')
            .fontSize(12).fontColor('#667479').width('100%')
        }
        if(this.partialUpper.missingZones.length>0) {
          Text('完整穿搭尚缺：'+this.partialUpper.missingZones.join('、'))
            .fontSize(13).fontColor('#975B36').width('100%')
          Button('去补充衣柜').backgroundColor('#28766F').width('100%')
            .onClick(()=>this.openTab(2))
        }
        ForEach(this.partialUpper.thermalWarnings,(warning:string)=>{
          Text('衣柜提醒：'+warning).fontSize(13).fontColor('#A15B30').width('100%')
        },(warning:string)=>warning)
        Text('衣柜仅有部分区域时，舒适度评分不代表全身评价；实际材料与版型请核实。')
          .fontSize(12).fontColor('#667479').width('100%')
        Text('今天不想穿某件？可排除后重新计算。').fontSize(12).width('100%')
        Flex({wrap:FlexWrap.Wrap}) {
          ForEach(this.wardrobeItems.filter((x:WardrobeItem)=>x.category!=='accessory'),(item:WardrobeItem)=>{
            ChoiceChip({label:item.name,selected:this.layeredExcludes.includes(item.id),
              onChoose:()=>this.excludeLayered(item.id)})
          },(item:WardrobeItem)=>item.id)
        }.width('100%')
        if(this.layeredExcludes.length>0 || this.layeredRequiredIds.length>0 || this.pinnedKitIds.length>0) {
          Button('恢复自动搭配').fontSize(12).onClick(()=>this.clearLayeredExcludes())
        }
      }.padding(16).backgroundColor('#FFFFFF').borderRadius(16).width('100%')
    }
  }
  @Builder
  private quickChoiceRow(block:QuickBlock, choices:QuickChoiceOption[]) {
    Flex({wrap:FlexWrap.Wrap}) {
      ForEach(choices,(choice:QuickChoiceOption)=>{
        ChoiceChip({label:choice.label,selected:block.statuses.includes(choice.id),
          onChoose:()=>this.toggleQuick(block.id,choice.id)})
      },(choice:QuickChoiceOption)=>choice.id)
    }.width('100%')
  }
  @Builder
  private quickPrompt() {
    Column({space:10}) {
      Row() {
        Text('Wearcast').fontWeight(FontWeight.Bold).fontColor('#24655E').fontSize(19)
        Blank()
        Button('跳过').fontSize(14).backgroundColor('#E7F0ED').fontColor('#2C655D')
          .onClick(()=>this.skipQuickPrompt())
      }.padding({left:22,right:18,top:22,bottom:8}).width('100%')
      Text('今天，你大概会做什么？').fontSize(25).fontWeight(FontWeight.Bold)
        .padding({left:22,right:18}).width('100%')
      Text('按气温划分时段，选中可能出现的状态即可；每个时段可以多选，无需填写行程。')
        .fontSize(13).fontColor('#647671').padding({left:22,right:18}).width('100%')
      Scroll() {
        Column({space:14}) {
          ForEach(this.quickDraft,(block:QuickBlock,index:number)=>{
            Column({space:9}) {
              Row() {
                Text(String(index+1).padStart(2,'0')).fontSize(13).fontColor('#29756C')
                Text(block.startHHmm+' – '+block.endHHmm).fontSize(18).fontWeight(FontWeight.Bold)
                Blank()
                Text(block.minTempC===null?'气温待更新':block.minTempC===block.maxTempC?
                  block.minTempC+'℃':block.minTempC+'～'+block.maxTempC+'℃')
                  .fontSize(13).fontColor('#527872')
              }.width('100%')
              Text('这段时间可能待在哪里？').fontSize(12).fontColor('#657777').width('100%')
              this.quickChoiceRow(block,QUICK_ENV)
              Text('可能的活动（可多选）').fontSize(12).fontColor('#657777').width('100%')
              this.quickChoiceRow(block,QUICK_ACTION)
              Text('穿脱条件（选填）').fontSize(12).fontColor('#657777').width('100%')
              this.quickChoiceRow(block,QUICK_CHANGE)
            }.padding(14).backgroundColor('#FFFFFF').borderRadius(16).width('100%')
          },(block:QuickBlock)=>block.id+'|'+block.statuses.join('|'))
          Text('同时选室内和室外时，系统会优先考虑室外天气；具体进入室内的穿脱时刻可在「安排」中补充。未选择的时段会按较保守的室外条件估计。')
            .fontSize(12).fontColor('#687974').width('100%')
        }.padding({left:16,right:16,top:10,bottom:14}).width('100%')
      }.layoutWeight(1)
      Button(this.quickDraft.some((b:QuickBlock)=>b.statuses.length>0)?'生成全天穿搭':'暂不设置，查看一般参考').fontSize(16).backgroundColor('#28766F').width('100%')
        .onClick(()=>this.finishQuickPrompt())
        .padding({top:12,bottom:12})
        .margin({bottom:12})
    }.height('100%').width('100%').backgroundColor('#F4F7F6')
  }
  @Builder
  private layeredFeedbackForm() {
    Column({space:9}) {
      Text('穿后体感反馈 · 分层推荐').fontWeight(FontWeight.Bold).fontSize(15).width('100%')
      Text('选择已开始的时段；只有实际按推荐衣物穿着时才会更新偏好。')
        .fontColor('#687C75').fontSize(12).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ForEach(this.availableLayeredScenes(),(item:PlannedScene)=>{
          ChoiceChip({label:chinaClock(item.startTime)+' '+item.scene,
            selected:this.layeredFeedbackSceneId===item.sceneId,
            onChoose:()=>this.layeredFeedbackSceneId=item.sceneId})
        },(item:PlannedScene)=>item.sceneId)
      }.width('100%')
      Text('体感').fontSize(12).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ChoiceChip({label:'很冷',selected:this.layeredFeeling==='tooCold',onChoose:()=>this.layeredFeeling='tooCold'})
        ChoiceChip({label:'略冷',selected:this.layeredFeeling==='slightlyCold',onChoose:()=>this.layeredFeeling='slightlyCold'})
        ChoiceChip({label:'舒适',selected:this.layeredFeeling==='comfortable',onChoose:()=>this.layeredFeeling='comfortable'})
        ChoiceChip({label:'略热',selected:this.layeredFeeling==='slightlyHot',onChoose:()=>this.layeredFeeling='slightlyHot'})
        ChoiceChip({label:'很热',selected:this.layeredFeeling==='tooHot',onChoose:()=>this.layeredFeeling='tooHot'})
      }.width('100%')
      Text('身体部位').fontSize(12).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ChoiceChip({label:'整体',selected:this.layeredRegion==='overall',onChoose:()=>this.layeredRegion='overall'})
        ChoiceChip({label:'躯干',selected:this.layeredRegion==='torso',onChoose:()=>this.layeredRegion='torso'})
        ChoiceChip({label:'手臂',selected:this.layeredRegion==='arms',onChoose:()=>this.layeredRegion='arms'})
        ChoiceChip({label:'腿部',selected:this.layeredRegion==='legs',onChoose:()=>this.layeredRegion='legs'})
        ChoiceChip({label:'足部',selected:this.layeredRegion==='feet',onChoose:()=>this.layeredRegion='feet'})
      }.width('100%')
      Checkbox({name:'actualWorn',group:'feedback'})
        .select(this.layeredWornConfirmed).onChange((checked:boolean)=>this.layeredWornConfirmed=checked)
      Text('确认这一时段实际穿着了推荐的衣物').fontSize(12).width('100%')
      Button('保存体感并更新方案')
        .enabled(this.layeredWornConfirmed&&this.layeredFeedbackSceneId!=='')
        .backgroundColor('#28766F').width('100%').onClick(()=>this.saveLayeredFeedback())
    }.backgroundColor('#F1F7F4').padding(12).borderRadius(12).width('100%')
  }
  @Builder
  private layeredOutfitCard() {
    if(this.layered && this.layered.status!=='unavailable') {
      Column({space:11}) {
        Text(this.layeredSource==='reference'?'天气参考 · 真实衣柜穿搭':'全天分层穿搭 · 真实衣柜').fontSize(19).fontWeight(FontWeight.Bold).width('100%')
        if(this.layeredSource==='reference') {
          Text('没有填写活动：以未来室外天气作为参考，各采样时刻不代表你的实际行程。')
            .fontSize(12).fontColor('#8A663B').width('100%')
        }
        this.kitSummary()
        Text((this.layeredSource==='reference'?'参考穿着：':'出发时穿：')+
          this.names(this.layered.initialWornIds)).fontSize(14).fontColor('#19564F').width('100%')
        Text('随身携带：'+this.names(this.layered.initialCarriedIds)).fontSize(13).width('100%')
        if(this.layeredSource!=='reference') {
          Text('预计穿脱 '+this.layered.totalActions+' 件次；全天相对不适评分峰值 '+
            this.layered.peakDiscomfort.toFixed(1)+'（经验模型，越低越好）')
            .fontSize(12).fontColor('#6E7979').width('100%')
          Text('时段穿脱变化').fontSize(15).fontWeight(FontWeight.Bold).width('100%')
          ForEach(this.layered.timeline.filter((item:PlannedScene)=>item.putOnIds.length>0||
            item.takeOffIds.length>0||this.indoorGuidanceText(item.sceneId)!==''),(item:PlannedScene)=>{
            Column({space:5}) {
              Text(chinaClock(item.startTime)+'–'+chinaClock(item.endTime)+' · '+item.scene)
                .fontSize(14).fontWeight(FontWeight.Bold).width('100%')
              if(item.putOnIds.length>0)Text('穿上：'+this.names(item.putOnIds)).fontSize(13)
              if(item.takeOffIds.length>0)Text('脱下：'+this.names(item.takeOffIds)).fontSize(13)
              if(this.indoorGuidanceText(item.sceneId)!=='') {
                Text(this.indoorGuidanceText(item.sceneId)).fontSize(12).fontColor('#256E62')
              }
            }.padding(10).borderRadius(10).backgroundColor('#F2F7F5').width('100%')
          },(item:PlannedScene)=>item.sceneId)
          if(this.layered.totalActions===0 && this.indoorTips.length===0) {
            Text('没有需要穿脱的时段，保持出发穿着即可。').fontSize(12).fontColor('#687C76')
          }
        } else {
          Text('无实际行程信息：只展示一次衣物组合，不重复列出室外天气采样点。')
            .fontSize(12).fontColor('#687C76')
        }
        if(this.layered.validation) {
          Button(this.showLayeredValidation?'收起方案验证':'查看天气波动与模型验证')
            .backgroundColor('#E7F0ED').fontColor('#275D54').width('100%')
            .onClick(()=>this.showLayeredValidation=!this.showLayeredValidation)
          if(this.showLayeredValidation) {
            Text('固定原穿搭路径的压力测试（天气人为调整，未重新选衣）')
              .fontSize(12).fontColor('#637871').width('100%')
            ForEach(this.layered.validation.scenarios,(scenario:StressScenarioResult)=>{
              Text((scenario.id==='baseline'?'原天气':scenario.id==='cooler'?'低 3℃':
                scenario.id==='warmer'?'高 3℃':'风速 +4m/s')+
                ' · 峰值相对不适 '+scenario.peakDiscomfort.toFixed(1))
                .fontSize(13).width('100%')
            },(scenario:StressScenarioResult)=>scenario.id)
            Text('天气敏感时段：'+(this.layered.validation.sensitiveSceneIds.length||0)+' 个；'+
              '缺少部分输入的场景：'+this.layered.validation.missingSceneData.length+' 个')
              .fontSize(12).width('100%')
            Text('以上评分为未经过实际舒适度标定的经验相对量；压测不代表预报概率。')
              .fontSize(12).fontColor('#81643E').width('100%')
          }
        }
        if(this.layeredSource!=='reference') {
          Button(this.layeredFeedbackOpen?'收起体感反馈':'记录实际体感，个性化调节')
            .backgroundColor('#E7F0ED').fontColor('#275D54').width('100%')
            .onClick(()=>this.layeredFeedbackOpen=!this.layeredFeedbackOpen)
          if(this.layeredFeedbackOpen) {this.layeredFeedbackForm()}
        }
        Button('重新选择今天的状态').backgroundColor('#28766F').width('100%')
          .onClick(()=>this.openQuickPrompt())
        Text('某件衣物今天不想穿？点击临时排除并重新计算').fontSize(12).width('100%')
        Flex({wrap:FlexWrap.Wrap}) {
          ForEach(this.layered.wardrobeItemIds,(id:string)=>{
            ChoiceChip({label:this.itemName(id),selected:this.layeredExcludes.includes(id),
              onChoose:()=>this.excludeLayered(id)})
          },(id:string)=>id)
        }.width('100%')
        if(this.layeredExcludes.length>0 || this.layeredRequiredIds.length>0 || this.pinnedKitIds.length>0) {
          Button('恢复全部衣物').fontSize(12).onClick(()=>this.clearLayeredExcludes())
        }
      }.padding(16).borderRadius(16).backgroundColor('#FFFFFF').width('100%')
    }
  }
  @Builder
  private today() {
    Column({space:13}) {
      Row() {
        Text('今天穿什么').fontSize(24).fontWeight(FontWeight.Bold)
        Blank()
        Button('刷新').fontSize(13).onClick(()=>this.refresh())
      }.width('100%')
      Row() {
        Text(this.usingQuickToday()?'今日输入：快速状态':'今日输入：精细安排 / 一般参考')
          .fontSize(12).fontColor('#61756F').layoutWeight(1)
        Button('快速选择').fontSize(12).backgroundColor('#DFEDE8').fontColor('#24665E')
          .onClick(()=>this.openQuickPrompt())
      }.width('100%')
      if(this.mode==='demo')Text('演示天气 · 非真实预报').fontSize(12).fontColor('#A15B30')
      if(this.loading) { Text('正在检查天气与穿衣方案…').fontColor('#67777B') }
      if(this.layered && this.layered.status!=='unavailable') {this.layeredOutfitCard()}
      if((!this.layered || this.layered.status==='unavailable') && this.partialUpper) {
        this.partialUpperCard()
      }
      if(this.usingQuickToday() && (!this.layered || this.layered.status==='unavailable') && !this.partialUpper) {
        Text('当前只能提供类别级参考；完整真实单品方案需要衣柜中具备可叠穿的上装、下装和鞋履。')
          .fontSize(13).fontColor('#8A5D36').width('100%')
        Button('去完善衣柜').fontSize(13).onClick(()=>this.openTab(2))
      }
      if(this.swapMessage!=='' && this.displayedKitIds.length===0) {
        Text(this.swapMessage).fontSize(13).fontColor('#9B4637').width('100%')
      }
      if(this.layeredWarnings.length>0) {
        ForEach(this.layeredWarnings,(warning:string,index:number)=>{
          Text('提示：'+warning).fontSize(12).fontColor('#8A663B').width('100%')
        },(warning:string,index:number)=>String(index)+'-'+warning)
      }
      if(this.current) {
        Text('天气来源：'+(this.state.weatherCache.find(x=>x.cityId===this.current!.cityId&&x.sourceMode===this.mode)?.source||'未知'))
          .fontSize(12).fontColor('#657178')
        Text('天气取得于 '+this.current.weatherFetchedAt+' · '+this.current.dataStatus)
          .fontSize(12).fontColor('#657178')
        if((!this.layered || this.layered.status==='unavailable') && (this.current.status==='unavailable'||this.current.status==='conflict')) {
          Column({space:9}) {
            Text(this.current.status==='conflict'?'当前条件存在冲突':'暂时无法生成新的穿衣建议').fontSize(17).fontWeight(FontWeight.Medium)
            ForEach(this.current.conflicts,(c: Conflict)=>{Text(c.text).fontSize(13)},(c: Conflict)=>c.code)
            ForEach(this.current.warnings,(w: Warning)=>{Text(w.text).fontSize(13)},(w: Warning)=>w.code)
            Button('修改条件').backgroundColor('#28766F').onClick(()=>this.tab=1)
          }.padding(15).borderRadius(12).backgroundColor('#FFF2E7').width('100%')
        } else if((!this.layered || this.layered.status==='unavailable') && this.current.outfit) {
          if(this.partialUpper) {
            Button(this.showV1Fallback?'收起 V1 通用建议':'查看尚未录入部分的 V1 类别参考')
              .fontSize(13).backgroundColor('#E4EFEC').fontColor('#23554E')
              .onClick(()=>this.showV1Fallback=!this.showV1Fallback)
          }
          if(!this.partialUpper || this.showV1Fallback) {
          Column({space:12}) {
            Text(this.current.status==='limited'?'V1 类别级有限参考':'V1 类别级参考穿搭').fontSize(19).fontWeight(FontWeight.Bold)
            Text(this.current.outfit.base.concat(this.current.outfit.outer,this.current.outfit.bottoms,this.current.outfit.footwear)
              .map(g=>g.label+(g.requiredAttributes.length?'（'+g.requiredAttributes.join('、')+'）':'')).join(' + '))
              .fontSize(17).fontColor('#1B4845')
            Text('随身携带：'+(this.current.carry.map(g=>g.label).join('、')||'无额外物品')).fontSize(14)
            Row() {
              Button('调整今天').fontSize(13).backgroundColor('#28766F').onClick(()=>{this.planMode='today';this.tab=1;})
              Button('换个建议').fontSize(13).backgroundColor('#E5EEED').fontColor('#23554E').onClick(()=>this.alternateOpen=!this.alternateOpen)
            }
            if(this.temporaryExcludes.length) {
              Button('恢复原方案').fontSize(12).onClick(()=>this.clearAlternative())
            }
            if(this.alternateOpen) {
              Text('选择不喜欢或没有的衣物类别（本次临时排除）').fontSize(13)
              ForEach(allGarments(this.current),(id:string)=>{
                Button('没有 / 不想穿：'+garment(id).label).width('100%').backgroundColor('#F7E9DD')
                  .fontColor('#5B4233').fontSize(13).onClick(()=>this.tryAlternative(id))
              },(id:string)=>id)
            }
          }.padding(18).backgroundColor('#FFFFFF').borderRadius(16).width('100%')
          if(!this.partialUpper)this.wardrobeOutfit()
          if(this.current.timeline.length) {
            Text('按时段增减衣物').fontSize(17).fontWeight(FontWeight.Bold).width('100%')
            ForEach(this.current.timeline,(t: TimelineItem)=>{
              Column({space:5}) {
                Text(reportTime(t.start)+' — '+reportTime(t.end)).fontWeight(FontWeight.Medium)
                Text(t.actions.join('；')).fontSize(14)
                Text(t.note).fontColor('#687678').fontSize(12)
              }.alignItems(HorizontalAlign.Start).padding(13).backgroundColor('#FFFFFF').borderRadius(10).width('100%')
            },(t: TimelineItem)=>t.segmentId)
          } else {
            Text('未填写活动；当前是一般日间参考，不含虚构的通勤时间线。').fontSize(13)
          }
          Text('为什么这样推荐？').fontWeight(FontWeight.Bold).fontSize(16).width('100%')
          ForEach(this.current.reasons.slice(0,this.showReasons?this.current.reasons.length:3),(r: Reason)=>{
            Text('· '+r.text).fontSize(14).width('100%')
          },(r: Reason)=>r.code)
          if(this.current.reasons.length>3) {
            Button(this.showReasons?'收起理由':'查看全部理由').fontSize(12).onClick(()=>this.showReasons=!this.showReasons)
          }
    
          if(this.candidates.length) {
            Column({space:8}) {
              Text('可选择的个性化调整').fontSize(16).fontWeight(FontWeight.Bold)
              Text('最近 3 个不同日期的同类场景反馈方向一致。是否在此类场景微调一个保暖档位？').fontSize(13)
              Button('接受 '+(this.candidates[0].delta>0?'增加':'减少')+'一档').onClick(()=>this.applyCalibration(this.candidates[0]))
              Button('暂不调整').onClick(()=>this.candidates=[])
            }.padding(13).backgroundColor('#E6F1EE').borderRadius(12)
          }
          }
        }
        ForEach(this.current.warnings,(w: Warning)=>{Text('提示：'+w.text).fontSize(12).fontColor('#836029').width('100%')},(w: Warning)=>w.code)
      } else if(!this.loading) {
        Text('暂无可用天气。请检查 HTTPS 服务地址和网络，或使用明确标记的演示模式。').fontSize(14)
        Button('重试').onClick(()=>this.refresh())
      }
      if(this.feedbackChoices().length>0) {
        Button('记录已发生时段的体感').backgroundColor('#28766F').onClick(()=>this.feedbackOpen=!this.feedbackOpen)
        if(this.feedbackOpen) { this.feedbackForm() }
      }
    }.width('100%')
  }
  @Builder
  private feedbackForm() {
    Column({space:10}) {
      Text('选择已经开始的活动').fontWeight(FontWeight.Bold)
      ForEach(this.feedbackChoices(),(c:FeedbackChoice)=>{
        ChoiceChip({label:c.label, selected:this.chosenFeedbackRecommendation===c.recommendationId&&this.chosenFeedbackSegment===c.segmentId, onChoose:()=>{
          this.chosenFeedbackRecommendation=c.recommendationId;this.chosenFeedbackSegment=c.segmentId;
        }})
      },(c:FeedbackChoice)=>c.recommendationId+'-'+c.segmentId)
      Text('是否大致照穿？')
      Row() {
        ChoiceChip({label:'是', selected:this.followed==='yes', onChoose:()=>this.followed='yes'})
        ChoiceChip({label:'部分', selected:this.followed==='partly', onChoose:()=>this.followed='partly'})
        ChoiceChip({label:'没有', selected:this.followed==='no', onChoose:()=>this.followed='no'})
      }
      Text('实际体感')
      Row() {
        ChoiceChip({label:'偏冷', selected:this.feeling==='cold', onChoose:()=>this.feeling='cold'})
        ChoiceChip({label:'合适', selected:this.feeling==='comfortable', onChoose:()=>this.feeling='comfortable'})
        ChoiceChip({label:'偏热', selected:this.feeling==='hot', onChoose:()=>this.feeling='hot'})
      }
      Button('保存反馈').enabled(this.chosenFeedbackSegment!=='').backgroundColor('#28766F').onClick(()=>this.recordFeedback())
    }.padding(16).backgroundColor('#FFFFFF').borderRadius(13).width('100%')
  }
  @Builder
  private schedule() {
    Column({space:13}) {
      Text('安排').fontSize(24).fontWeight(FontWeight.Bold).width('100%')
      Row() {
        ChoiceChip({label:'今天', selected:this.planMode==='today', onChoose:()=>{this.planMode='today';this.editorOpen=false;}})
        ChoiceChip({label:'常用安排', selected:this.planMode==='routine', onChoose:()=>{this.planMode='routine';this.editorOpen=false;}})
      }
      Text(this.planMode==='today'?'保存今天的精细安排后，将优先使用精细安排计算穿搭；常用安排保持不变。':'常用安排只在你明确保存后生效。')
        .fontSize(12).fontColor('#6B7379').width('100%')
      if(!this.currentPlanList().length) { Text('这些时段未设置，推荐会使用一般日间参考。').fontSize(14) }
      ForEach(this.currentPlanList(),(s:RoutineSegment,i:number)=>{
        Column({space:8}) {
          Text(s.label+' · '+s.startHHmm+'–'+s.endHHmm).fontWeight(FontWeight.Medium).fontSize(15)
          Text(s.environment+' / '+s.transport+' / 室外 '+s.outdoorMinutes+' 分钟').fontSize(13).fontColor('#687678')
          Row() {
            Button('编辑').fontSize(12).onClick(()=>this.openEditor(i))
            Button('删除').fontSize(12).backgroundColor('#EDD9CF').fontColor('#70432B').onClick(()=>this.removeSegment(i))
          }
        }.padding(13).backgroundColor('#FFFFFF').borderRadius(12).width('100%')
      },(s:RoutineSegment)=>s.id)
      if(this.currentPlanList().length<3) {
        Button('添加活动片段').backgroundColor('#28766F').onClick(()=>this.openEditor(-1))
      }
      if(this.editorOpen) { this.segmentEditor() }
      Button('完成并重新推荐').onClick(()=>this.savePlan())
    }.width('100%')
  }
  @Builder
  private segmentEditor() {
    Column({space:9}) {
      Text(this.editorIndex===-1?'新活动（示例字段需自己确认）':'编辑活动').fontSize(16).fontWeight(FontWeight.Bold)
      Text('名称').fontSize(12)
      TextInput({text:this.editing.label}).onChange(v=>this.editField('label',v))
      Text('开始 HH:mm').fontSize(12)
      TextInput({text:this.editing.startHHmm}).onChange(v=>this.editField('start',v))
      Text('结束 HH:mm').fontSize(12)
      TextInput({text:this.editing.endHHmm}).onChange(v=>this.editField('end',v))
      Text('活动环境').fontSize(12)
      Row() {
        ChoiceChip({label:'室内', selected:this.editing.environment==='indoor', onChoose:()=>this.editField('environment','indoor')})
        ChoiceChip({label:'室外', selected:this.editing.environment==='outdoor', onChoose:()=>this.editField('environment','outdoor')})
        ChoiceChip({label:'混合', selected:this.editing.environment==='mixed', onChoose:()=>this.editField('environment','mixed')})
      }
      if(this.editing.environment!=='indoor') {
        Text('室外分钟数').fontSize(12)
        TextInput({text:String(this.editing.outdoorMinutes)}).type(InputType.Number).onChange(v=>this.editField('outdoor',v))
      }
      Text('交通方式').fontSize(12)
      Row() {
        ChoiceChip({label:'无', selected:this.editing.transport==='none', onChoose:()=>this.editField('transport','none')})
        ChoiceChip({label:'步行', selected:this.editing.transport==='walk', onChoose:()=>this.editField('transport','walk')})
        ChoiceChip({label:'骑车', selected:this.editing.transport==='cycle', onChoose:()=>this.editField('transport','cycle')})
        ChoiceChip({label:'公交', selected:this.editing.transport==='transit', onChoose:()=>this.editField('transport','transit')})
        ChoiceChip({label:'汽车', selected:this.editing.transport==='car', onChoose:()=>this.editField('transport','car')})
      }
      Text('室内环境').fontSize(12)
      Row() {
        ChoiceChip({label:'偏凉', selected:this.editing.indoorClimate==='cool', onChoose:()=>this.editField('climate','cool')})
        ChoiceChip({label:'普通', selected:this.editing.indoorClimate==='neutral', onChoose:()=>this.editField('climate','neutral')})
        ChoiceChip({label:'偏暖', selected:this.editing.indoorClimate==='warm', onChoose:()=>this.editField('climate','warm')})
        ChoiceChip({label:'未知', selected:this.editing.indoorClimate==='unknown', onChoose:()=>this.editField('climate','unknown')})
      }
      Text('活动强度').fontSize(12)
      Row(){
        ChoiceChip({label:'坐着', selected:this.editing.activity==='sedentary', onChoose:()=>this.editField('activity','sedentary')})
        ChoiceChip({label:'轻度', selected:this.editing.activity==='light', onChoose:()=>this.editField('activity','light')})
        ChoiceChip({label:'中等', selected:this.editing.activity==='moderate', onChoose:()=>this.editField('activity','moderate')})
      }
      Text('场合').fontSize(12)
      Row(){
        ChoiceChip({label:'日常', selected:this.editing.dressCode==='casual', onChoose:()=>this.editField('dress','casual')})
        ChoiceChip({label:'稍正式', selected:this.editing.dressCode==='smartCasual', onChoose:()=>this.editField('dress','smartCasual')})
      }
      Row() {
        Button('保存活动').backgroundColor('#28766F').onClick(()=>this.saveEditor())
        Button('取消编辑').onClick(()=>this.editorOpen=false)
      }
    }.padding(15).backgroundColor('#FFFFFF').borderRadius(14).width('100%')
  }
  @Builder
  private regionPicker() {
    Column({space:10}) {
      Text('选择省 / 市 / 区县').fontWeight(FontWeight.Bold).fontSize(16).width('100%')
      Text('左右三列均可上下滑动。切换省份后城市和区县会自动更新。')
        .fontColor('#667479').fontSize(12).width('100%')
      Row({space:6}) {
        TextInput({placeholder:'搜索城市或区县，例如：雁塔区',text:this.regionQuery})
          .layoutWeight(1).onChange((v:string)=>this.regionQuery=v)
        Button('搜索').onClick(()=>this.searchRegion())
      }.width('100%')
      if(this.regionCatalogStatus!=='') {
        Text(this.regionCatalogStatus).fontSize(12).fontColor('#8E5D2B').width('100%')
      }
      if(this.regionResults.length>0) {
        Row() {
          Text('搜索结果').fontWeight(FontWeight.Medium).layoutWeight(1)
          Button('返回滚轮').fontSize(12).backgroundColor('#E8F1EF').fontColor('#255D59')
            .onClick(()=>this.showRegionWheels())
        }.width('100%')
        Scroll() {
          Column({space:6}) {
            ForEach(this.regionResults,(r:RegionOption)=>{
              Button(r.label+(this.regionCandidate?.id===r.id?' ✓':''))
                .fontColor(this.regionCandidate?.id===r.id?'#FFFFFF':'#255D59')
                .backgroundColor(this.regionCandidate?.id===r.id?'#28766F':'#E8F1EF')
                .width('100%').onClick(()=>this.regionCandidate=r)
            },(r:RegionOption)=>r.id)
          }.width('100%')
        }.height(190).width('100%')
      } else {
        Row({space:2}) {
          Column({space:4}) {
            Text('省 / 自治区').fontColor('#667479').fontSize(12)
            if(this.regionProvinces.length>0) {
              TextPicker({range:this.regionProvinces.map((r:RegionOption)=>r.name)})
                .selectedIndex(this.regionProvinceIndex)
                .canLoop(false)
                .defaultPickerItemHeight(38)
                .selectedTextStyle({color:'#28766F',font:{size:15,weight:FontWeight.Medium}})
                .textStyle({color:'#546A68',font:{size:13}})
                .onChange((_value:string|string[],index:number|number[])=>{
                  if(typeof index==='number')this.onProvinceWheel(index);
                })
                .width('100%').height(185)
            }else{
              Text('加载中…').fontColor('#81918F').fontSize(12).height(185)
            }
          }.layoutWeight(1)
          Column({space:4}) {
            Text('市 / 州').fontColor('#667479').fontSize(12)
            if(this.regionCities.length>0) {
              TextPicker({range:this.regionCities.map((r:RegionOption)=>r.name)})
                .selectedIndex(this.regionCityIndex)
                .canLoop(false)
                .defaultPickerItemHeight(38)
                .selectedTextStyle({color:'#28766F',font:{size:15,weight:FontWeight.Medium}})
                .textStyle({color:'#546A68',font:{size:13}})
                .onChange((_value:string|string[],index:number|number[])=>{
                  if(typeof index==='number')this.onCityWheel(index);
                })
                .width('100%').height(185)
            }else{
              Text(this.regionBusy?'加载中…':'暂无城市').fontColor('#81918F').fontSize(12).height(185)
            }
          }.layoutWeight(1)
          Column({space:4}) {
            Text('区 / 县').fontColor('#667479').fontSize(12)
            if(this.regionCounties.length>0) {
              TextPicker({range:this.regionCounties.map((r:RegionOption)=>r.name)})
                .selectedIndex(this.regionCountyIndex)
                .canLoop(false)
                .defaultPickerItemHeight(38)
                .selectedTextStyle({color:'#28766F',font:{size:15,weight:FontWeight.Medium}})
                .textStyle({color:'#546A68',font:{size:13}})
                .onChange((_value:string|string[],index:number|number[])=>{
                  if(typeof index==='number')this.onCountyWheel(index);
                })
                .width('100%').height(185)
            }else{
              Text(this.regionBusy?'加载中…':'使用市级').fontColor('#81918F').fontSize(12).height(185)
            }
          }.layoutWeight(1)
        }.width('100%')
      }
      if(this.regionBusy) { Text('正在更新地区…').fontSize(12).fontColor('#667479') }
      if(this.regionCandidate) {
        Text('待确认：'+this.regionCandidate!.label).fontColor('#255D59').fontSize(13).width('100%')
        Button('确定并使用此地区').backgroundColor('#28766F').width('100%')
          .enabled(!this.regionBusy).onClick(()=>this.saveRegionSelection())
      }
      Button('取消').backgroundColor('#E7EDEC').fontColor('#385953')
        .width('100%').onClick(()=>this.regionPickerOpen=false)
    }.padding(12).backgroundColor('#FFFFFF').borderRadius(12).width('100%')
  }
  @Builder
  private profile() {
    Column({space:12}) {
      Text('我的').fontSize(24).fontWeight(FontWeight.Bold).width('100%')
      Text('天气地区').fontWeight(FontWeight.Bold).width('100%')
      Text(this.state.profile!.cityLabel || CITY_LIST.find(x=>x.id===this.state.profile!.cityId)?.name || this.state.profile!.cityId)
        .fontSize(15).width('100%')
      Row() {
        Button('选择地区').backgroundColor('#28766F').onClick(()=>this.openRegionPicker())
        Button(this.locationBusy?'定位中…':'自动定位').enabled(!this.locationBusy).onClick(()=>this.detectRegion())
      }
      if(this.regionPickerOpen){this.regionPicker()}
      Text('冷热倾向').fontWeight(FontWeight.Bold).width('100%')
      Row() {
        ChoiceChip({label:'怕冷', selected:this.state.profile!.thermalPreference==='coldSensitive', onChoose:()=>this.updateProfile(this.state.profile!.cityId,'coldSensitive',this.state.profile!.carryPreference,this.state.profile!.excludedCategories)})
        ChoiceChip({label:'适中', selected:this.state.profile!.thermalPreference==='neutral', onChoose:()=>this.updateProfile(this.state.profile!.cityId,'neutral',this.state.profile!.carryPreference,this.state.profile!.excludedCategories)})
        ChoiceChip({label:'怕热', selected:this.state.profile!.thermalPreference==='heatSensitive', onChoose:()=>this.updateProfile(this.state.profile!.cityId,'heatSensitive',this.state.profile!.carryPreference,this.state.profile!.excludedCategories)})
      }
      Text('分层穿搭：可随身携带的衣物体积').fontWeight(FontWeight.Bold).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ChoiceChip({label:'少量 2.2',selected:(this.state.plannerCarryUnits??5)===2.2,
          onChoose:()=>this.savePlannerOption('carry',2.2)})
        ChoiceChip({label:'普通 5',selected:(this.state.plannerCarryUnits??5)===5,
          onChoose:()=>this.savePlannerOption('carry',5)})
        ChoiceChip({label:'背包较大 9',selected:(this.state.plannerCarryUnits??5)===9,
          onChoose:()=>this.savePlannerOption('carry',9)})
      }.width('100%')
      Text('已应用分层体感反馈：'+(this.state.layeredCalibration?.samples??0)+' 次')
        .fontSize(12).fontColor('#637871').width('100%')
      if(this.state.layeredCalibration) {
        Button('清除分层体感校准').fontColor('#864F3A').backgroundColor('#F6EBE5')
          .onClick(()=>this.clearLayeredCalibration())
      }
      Text('穿脱频率偏好').fontWeight(FontWeight.Bold).width('100%')
      Flex({wrap:FlexWrap.Wrap}) {
        ChoiceChip({label:'勤调整，优先舒适',selected:(this.state.plannerActionCost??0.3)===0.1,
          onChoose:()=>this.savePlannerOption('action',0.1)})
        ChoiceChip({label:'平衡',selected:(this.state.plannerActionCost??0.3)===0.3,
          onChoose:()=>this.savePlannerOption('action',0.3)})
        ChoiceChip({label:'尽量少穿脱',selected:(this.state.plannerActionCost??0.3)===0.8,
          onChoose:()=>this.savePlannerOption('action',0.8)})
      }.width('100%')
      Text('体积为算法相对单位，可结合衣物卡片中的携带容量修正。').fontSize(12).fontColor('#6B7977').width('100%')
      Text('携带偏好').fontWeight(FontWeight.Bold).width('100%')
      Row() {
        ChoiceChip({label:'普通', selected:this.state.profile!.carryPreference==='normal', onChoose:()=>this.updateProfile(this.state.profile!.cityId,this.state.profile!.thermalPreference,'normal',this.state.profile!.excludedCategories)})
        ChoiceChip({label:'尽量轻便', selected:this.state.profile!.carryPreference==='minimal', onChoose:()=>this.updateProfile(this.state.profile!.cityId,this.state.profile!.thermalPreference,'minimal',this.state.profile!.excludedCategories)})
      }
      Text('不推荐的衣物类别').fontWeight(FontWeight.Bold).width('100%')
      ForEach(CLOTHES.filter(x=>x.categoryId!=='umbrella'&&x.categoryId!=='cyclingRainGear'),(g: Garment)=>{
        ChoiceChip({label:(this.state.profile!.excludedCategories.includes(g.categoryId)?'✓ ':'')+g.label, selected:this.state.profile!.excludedCategories.includes(g.categoryId), onChoose:()=>this.changeExcluded(g.categoryId)})
      },(g: Garment)=>g.categoryId)
      Text('已记录反馈：'+this.state.feedback.length+' 条；历史方案：'+this.state.snapshots.length+' 份').fontSize(13)
      ForEach(this.state.adjustments,(a: SceneAdjustment)=>{
        Row() {
          Text('场景 '+a.sceneKey+'：'+(a.delta>0?'+':'')+a.delta).fontSize(12).layoutWeight(1)
          Button('撤销').fontSize(12).onClick(()=>this.removeCalibration(a.sceneKey))
        }.width('100%')
      },(a: SceneAdjustment)=>a.sceneKey)
      Text('天气数据来源：Open-Meteo（CC BY 4.0）；请核实发布及商用许可。').fontSize(12).fontColor('#667479')
      Text('个人资料、行程、反馈、衣物记录和衣物照片保存在设备本地；网络只查询所选省市区县的天气。Wearcast 不上传衣物照片或定位坐标，系统逆地理编码可能使用网络服务。').fontSize(12).fontColor('#667479')
      if(this.mode==='live') {
        Button('进入演示模式').backgroundColor('#8D705B').onClick(()=>this.changeMode('demo'))
      } else {
        Button('退出演示，返回实况').backgroundColor('#28766F').onClick(()=>this.changeMode('live'))
      }
      if(this.clearConfirm) {
        Text('将清除实况和演示的所有本地资料，无法恢复。').fontColor('#8C3124').fontSize(13)
        Button('确认彻底清除').backgroundColor('#A63D31').onClick(()=>this.clearEverything())
        Button('取消').onClick(()=>this.clearConfirm=false)
      } else {
        Button('清除本机全部资料').backgroundColor('#E9DEDB').fontColor('#853B30').onClick(()=>this.clearConfirm=true)
      }
    }.width('100%')
  }
  build() {
    Stack() {
      if(this.initializing) {
        Column({space:15}) {
          Text('Wearcast').fontSize(30).fontWeight(FontWeight.Bold).fontColor('#1D554E')
          Text('准备今天的天气与穿搭…').fontSize(14).fontColor('#66827B')
          LoadingProgress().width(36).height(36).color('#28766F')
        }.justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
          .width('100%').height('100%').backgroundColor('#F4F7F6')
      } else if(this.quickPromptOpen && this.state.profile) {
        this.quickPrompt()
      } else {
    Column() {
      Row() {
        Text('Wearcast').fontSize(21).fontWeight(FontWeight.Bold).fontColor('#1D554E')
        Blank()
        if(this.state.profile) {
          Text(this.state.profile!.cityLabel||CITY_LIST.find(x=>x.id===this.state.profile!.cityId)?.name||'城市未设置').fontSize(12).maxLines(1)
        }
      }.padding({left:20,right:20,top:16,bottom:12}).width('100%')
      this.noticeBar()
      if(this.state.profile===null && !this.loading) {
        this.onboarding()
      } else {
        Scroll() {
          Column({space:14}) {
            if(this.tab===0) { this.today() }
            else if(this.tab===1) { this.schedule() }
            else if(this.tab===2) { WardrobePage({mode:this.mode}) }
            else if(this.state.profile) { this.profile() }
          }.padding({left:18,right:18,top:10,bottom:32}).width('100%')
        }.layoutWeight(1).backgroundColor('#F4F7F6')
        Row() {
          Button('今天').layoutWeight(1).backgroundColor(this.tab===0?'#28766F':'#EDF2F1')
            .fontColor(this.tab===0?'#FFFFFF':'#39655F').onClick(()=>this.openTab(0))
          Button('安排').layoutWeight(1).backgroundColor(this.tab===1?'#28766F':'#EDF2F1')
            .fontColor(this.tab===1?'#FFFFFF':'#39655F').onClick(()=>this.tab=1)
          Button('衣柜').layoutWeight(1).backgroundColor(this.tab===2?'#28766F':'#EDF2F1')
            .fontColor(this.tab===2?'#FFFFFF':'#39655F').onClick(()=>this.tab=2)
          Button('我的').layoutWeight(1).backgroundColor(this.tab===3?'#28766F':'#EDF2F1')
            .fontColor(this.tab===3?'#FFFFFF':'#39655F').onClick(()=>this.tab=3)
        }.padding(10).width('100%').backgroundColor('#FFFFFF')
      }
    }.width('100%').height('100%').backgroundColor('#F4F7F6')
      }
    }.width('100%').height('100%')
  }
}
