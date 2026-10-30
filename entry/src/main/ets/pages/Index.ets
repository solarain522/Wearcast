import { common } from '@kit.AbilityKit';
import { LocalStore, blankState } from '../data/LocalStore';
import { WardrobePage } from '../components/WardrobePage';
import { WardrobeStore, WardrobeItem, wardrobePhotoUri } from '../data/WardrobeStore';
import { matchWardrobe, WardrobeMatchSlot } from '../domain/wardrobe-match';
import { WeatherClient, API_BASE_URL } from '../data/WeatherClient';
import { RegionClient, RegionOption } from '../data/RegionClient';
import { detectAdministrativeArea, LocationCandidate } from '../data/LocationService';
import { demoWeather } from '../data/DemoWeather';
import { LocalState, Profile, RecommendRequest, Recommendation, WeatherEnvelope, RoutineSegment, Segment, Feedback, Conflict, Warning, Reason, TimelineItem, Garment, SceneAdjustment } from '../domain/models';
import { SCHEMA_VERSION, CLOTHES, garment } from '../domain/config';
import { chinaNowDate, expandRoutine, validateSegments, toChinaDate } from '../domain/validation';
import { recommend } from '../domain/recommend';
import { proposeCalibration, upsertFeedback, acceptCalibration, CalibrationCandidate } from '../domain/calibration';

interface CityOption { id:string;name:string;region:string }
interface FeedbackChoice { recommendationId:string; segmentId:string; label:string }
interface WardrobeSelection { slotKey:string; itemId:string }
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

  aboutToAppear():void {this.initialize();}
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
      }
    } catch(_e) {this.notice='本地记录读取失败，可重新设置资料';}
    this.loading=false;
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
  private makeRequest(weather:WeatherEnvelope):RecommendRequest {
    const date=chinaNowDate();
    const segments:Segment[]=this.state.dailyDate===date&&this.state.dailySegments!==null?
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
  }
  private async updateProfile(city:string,thermal:'coldSensitive'|'neutral'|'heatSensitive',carry:'minimal'|'normal',excluded:string[],regionLabel:string=''):Promise<void> {
    if(!this.state.profile)return;
    const p=JSON.parse(JSON.stringify(this.state.profile)) as Profile;
    p.revision++;p.cityId=city;if(regionLabel)p.cityLabel=regionLabel;p.thermalPreference=thermal;p.carryPreference=carry;p.excludedCategories=excluded;
    this.temporaryExcludes=[];
    const s=this.copyState();s.profile=p;s.inputRevision++;
    await this.persist(s);
    await this.refresh();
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
    this.mode=next;this.current=null;this.temporaryExcludes=[];this.candidates=[];
    let loaded=await this.store.load(next);
    if(next==='demo'&&!loaded.profile&&currentProfile) {
      const copied=JSON.parse(JSON.stringify(currentProfile)) as Profile;
      copied.revision=1;loaded.profile=copied;loaded.inputRevision=1;
    }
    this.state=loaded;
    this.wardrobeSelections=[];
    await this.loadWardrobeForToday();
    if(loaded.profile)await this.refresh();
  }
  private async savePlan():Promise<void> {
    const list=this.currentPlanList();
    const date=chinaNowDate();
    const err=validateSegments(date,expandRoutine(date,list));
    if(err.length){this.notice=err[0];return;}
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=date;s.dailySegments=expandRoutine(date,list);}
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
    if(this.planMode==='today') {s.dailyDate=chinaNowDate();s.dailySegments=expandRoutine(chinaNowDate(),list);}
    else s.routine=list;
    await this.persist(s);
    this.editorOpen=false;this.notice='活动已保存';await this.refresh();
  }
  private async removeSegment(index:number):Promise<void> {
    const list=this.currentPlanList().filter((_x,i)=>i!==index);
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=chinaNowDate();s.dailySegments=expandRoutine(chinaNowDate(),list);}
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
    this.candidates=[];this.temporaryExcludes=[];this.notice='本机数据已清除';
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
  private today() {
    Column({space:13}) {
      Row() {
        Text('今天穿什么').fontSize(24).fontWeight(FontWeight.Bold)
        Blank()
        Button('刷新').fontSize(13).onClick(()=>this.refresh())
      }.width('100%')
      if(this.loading) { Text('正在检查天气与穿衣方案…').fontColor('#67777B') }
      if(this.current) {
        Text('天气来源：'+(this.state.weatherCache.find(x=>x.cityId===this.current!.cityId&&x.sourceMode===this.mode)?.source||'未知'))
          .fontSize(12).fontColor('#657178')
        Text('天气取得于 '+this.current.weatherFetchedAt+' · '+this.current.dataStatus)
          .fontSize(12).fontColor('#657178')
        if(this.current.status==='unavailable'||this.current.status==='conflict') {
          Column({space:9}) {
            Text(this.current.status==='conflict'?'当前条件存在冲突':'暂时无法生成新的穿衣建议').fontSize(17).fontWeight(FontWeight.Medium)
            ForEach(this.current.conflicts,(c: Conflict)=>{Text(c.text).fontSize(13)},(c: Conflict)=>c.code)
            ForEach(this.current.warnings,(w: Warning)=>{Text(w.text).fontSize(13)},(w: Warning)=>w.code)
            Button('修改条件').backgroundColor('#28766F').onClick(()=>this.tab=1)
          }.padding(15).borderRadius(12).backgroundColor('#FFF2E7').width('100%')
        } else if(this.current.outfit) {
          Column({space:12}) {
            Text(this.current.status==='limited'?'有限参考方案':'今天的穿着').fontSize(19).fontWeight(FontWeight.Bold)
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
          this.wardrobeOutfit()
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
      Text(this.planMode==='today'?'今天的修改不会自动写入常用安排。':'常用安排只在你明确保存后生效。')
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
}
