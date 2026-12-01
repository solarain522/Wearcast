import { common } from '@kit.AbilityKit';
import { LocalStore, blankState } from '../data/LocalStore';
import { WardrobePage } from '../components/WardrobePage';
import { ScheduleOverview, RhythmBlock } from '../components/schedule/ScheduleOverview';
import { ProfileOverview } from '../components/profile/ProfileOverview';
import { SegmentEditor } from '../components/SegmentEditor';
import { RegionPickerPanel } from '../components/RegionPickerPanel';
import { ChoiceChip } from '../components/common/ChoiceChip';

import { SectionHeader } from '../components/common/SectionHeader';

import { BottomNav } from '../components/common/BottomNav';

import { TodayOverview, FeedbackChoice, WardrobeSelection } from '../components/today/TodayOverview';
import { WeatherDashboard } from '../components/weather/WeatherDashboard';

import { WardrobeStore, WardrobeItem } from '../data/WardrobeStore';
import { PersonalizationStore } from '../data/PersonalizationStore';
import { prepareWardrobeForV2 } from '../domain/wardrobe-v2';
import {
  V2PersonalizationState, V2ThermalRecord, V2GarmentRecord, emptyV2Personalization,
  recordV2Thermal, undoLastV2Thermal, recordV2GarmentComparison,
  undoLastV2GarmentComparison, proposeQuickActivity, QuickEnvironment, QuickActivity, QuickClimate
} from '../domain/personalization-v2';
import { ThermalSensation, BodyRegion, GarmentComparison, PlannedScene } from '../domain/layered-types';
import { WardrobeMatchSlot } from '../domain/wardrobe-match';
import { planLayeredHome, LayeredHomeDecision } from '../domain/layered-home';
import { LayeredOutfitPlan } from '../domain/layered-types';
import { PartialUpperPlan } from '../domain/partial-upper';
import { V2AlternativeChoice, findV2Alternatives } from '../domain/layered-alternatives';
import { auditSavedThermalFeedback, FieldAuditSummary } from '../domain/field-benchmark';
import { WeatherClient } from '../data/WeatherClient';
import { RegionClient, RegionOption } from '../data/RegionClient';
import { detectAdministrativeArea, LocationCandidate } from '../data/LocationService';
import { demoWeather, demoForecast, demoAirQuality } from '../data/DemoWeather';
import {
  LocalState, Profile, RecommendRequest, Recommendation,
  WeatherEnvelope, HourlyWeather, DailyWeather, AirQualityEnvelope, RoutineSegment,
  Segment, Feedback
} from '../domain/models';
import {
  SCHEMA_VERSION, garment, RAIN_PROBABILITY, STRONG_GUST_MS,
  HIGH_HUMIDITY_PCT, HIGH_UV_INDEX
} from '../domain/config';
import { chinaNowDate, chinaClockHHmm, suggestNextRoutineWindow, isChinaActivityFinished, expandRoutine, validateSegments, toChinaDate } from '../domain/validation';
import { recommend } from '../domain/recommend';
import { proposeCalibration, upsertFeedback, acceptCalibration, CalibrationCandidate } from '../domain/calibration';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_WASH,
  UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY, UI_COLOR_BG, UI_COLOR_CARD,
  UI_COLOR_BORDER, UI_COLOR_DANGER_BG, UI_COLOR_DANGER, UI_COLOR_WEATHER_SKY,
  UI_COLOR_WEATHER_COLD, UI_COLOR_WEATHER_WARM, UI_COLOR_WEATHER_RAIN, UI_COLOR_WEATHER_MIST,
  UI_PAGE_PADDING, UI_SECTION_GAP, UI_CARD_PADDING, UI_HERO_RADIUS,
  UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_FONT_PAGE_TITLE, UI_FONT_BODY, UI_FONT_AUX,
  UI_FONT_CAPTION, UI_MOTION_MEDIUM, UI_MOTION_PAGE
} from '../ui/UiTokens';

interface CityOption { id:string;name:string;region:string }
const CITY_LIST:CityOption[]=[
  {id:'cn-beijing',name:'北京',region:'北京'},{id:'cn-shanghai',name:'上海',region:'上海'},
  {id:'cn-hangzhou',name:'杭州',region:'浙江'},{id:'cn-xian',name:'西安',region:'陕西'},
  {id:'cn-nanjing',name:'南京',region:'江苏'},{id:'cn-guangzhou',name:'广州',region:'广东'}
];
function defaultProfile(city:string,thermal:'coldSensitive'|'neutral'|'heatSensitive',label:string):Profile {
  return {schemaVersion:1,revision:1,cityId:city,cityLabel:label,thermalPreference:thermal,excludedCategories:[],carryPreference:'normal'};
}
function emptyRoutine(forToday:boolean=false):RoutineSegment {
  const window=forToday?suggestNextRoutineWindow():null;
  // Late-evening suggestions may be shorter than 20 minutes; keep outdoor
  // exposure within the activity duration so the default validates.
  const outdoorMinutes=window?Math.min(20,
    (Number(window.endHHmm.slice(0,2))*60+Number(window.endHHmm.slice(3,5)))-
    (Number(window.startHHmm.slice(0,2))*60+Number(window.startHHmm.slice(3,5)))):20;
  return {id:'seg-'+Date.now(),label:'新活动',
    startHHmm:window?window.startHHmm:'08:00',endHHmm:window?window.endHHmm:'09:00',environment:'mixed',
    outdoorMinutes,activity:'light',transport:'walk',indoorClimate:'unknown',dressCode:'casual'};
}
function reportTime(iso:string):string {return iso.length>=16?iso.slice(11,16):iso;}
@Entry
@Component
struct Index {
  private store:LocalStore | null=null;
  private client:WeatherClient=new WeatherClient();
  private regionClient:RegionClient=new RegionClient();
  private sequence:number=0;
  private modeSequence:number=0;
  private forecastSequence:number=0;
  private airQualitySequence:number=0;
  private dashboardKey:string='';
  private midnightTimer:number=-1;
  @State private dashboardDate:string='';
  @State private forecastError:string='';
  @State private airError:string='';
  private regionSequence:number=0;
  private wardrobeStore:WardrobeStore|null=null;
  private personalStore:PersonalizationStore|null=null;
  private v2Saving:boolean=false;
  private pager:SwiperController=new SwiperController();
  // The tab bar is the Navigation root; editor, region and weather are real destinations.
  private navStack:NavPathStack=new NavPathStack();
  private wardrobeLoadSequence:number=0;
  @State private state:LocalState=blankState();
  @State private current:Recommendation|null=null;
  @State private layeredPlan:LayeredOutfitPlan|null=null;
  @State private layeredPartial:PartialUpperPlan|null=null;
  @State private layeredAlternatives:V2AlternativeChoice[]=[];
  @State private layeredAlternativesOpen:boolean=false;
  @State private layeredExcludedItemId:string='';
  private layeredAlternativeContext:string='';
  @State private v2Personalization:V2PersonalizationState=emptyV2Personalization();
  @State private layeredReason:string='';
  @State private layeredWeatherSource:string='';
  @State private forecast:WeatherEnvelope|null=null;
  // Home summary stays reactive even when the dashboard is not open.
  @State private homeForecastData:WeatherEnvelope|null=null;
  @State private homeRain:string='--';
  @State private homeHumidity:string='--';
  @State private homeGust:string='--';
  @State private homeUv:string='--';
  @State private forecastLoading:boolean=false;
  @State private airQuality:AirQualityEnvelope|null=null;
  @State private airQualityLoading:boolean=false;
  @State private forecastDayIndex:number=0;
  @State private weatherDashboardOpen:boolean=false;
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
  @State private outfitDetailsOpen:boolean=false;
  @State private editorError:string='';
  @State private editorDirty:boolean=false;
  @State private discardPending:boolean=false;

  aboutToAppear():void {this.initialize();}
  onBackPress():boolean {
    // Destination back events are intercepted here as well as in NavDestination,
    // so the editor confirmation works with hardware/system back and the UI button.
    if(this.editorOpen){this.requestCloseEditor();return true;}
    if(this.regionPickerOpen){this.closeRegionPicker();return true;}
    if(this.weatherDashboardOpen){this.closeDashboard();return true;}
    if(this.feedbackOpen){this.feedbackOpen=false;return true;}
    if(this.alternateOpen){this.alternateOpen=false;return true;}
    return false;
  }
  private popDestination(expected:string):void {
    const paths=this.navStack.getPathStack();
    if(paths.length>0&&paths[paths.length-1].name===expected)this.navStack.pop();
  }
  private closeRegionPicker():void {
    this.regionSequence++;
    this.regionBusy=false;
    this.regionPickerOpen=false;
    this.popDestination('region');
  }
  private async initialize():Promise<void> {
    const context=this.getUIContext().getHostContext() as common.UIAbilityContext;
    this.store=new LocalStore(context);
    this.wardrobeStore=new WardrobeStore(context);
    this.personalStore=new PersonalizationStore(context);
    try {this.v2Personalization=await this.personalStore.load('live');}
    catch(_e){this.notice='穿着偏好历史读取失败，暂用默认设置';}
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
      this.refreshLayeredPlan();
    } catch(_e) {
      if(ticket===this.wardrobeLoadSequence)this.wardrobeMessage='读取衣柜失败，返回衣柜页重试';
    }
  }
  private async openTab(next:number):Promise<void> {
    if(next<0||next>3)return;
    this.feedbackOpen=false;this.alternateOpen=false;
    if(next!==this.tab)this.pager.changeIndex(next,true);
    if(next===0||next===2)await this.loadWardrobeForToday();
  }
  private animateLocal(change:()=>void):void {
    this.getUIContext().animateTo({duration:UI_MOTION_MEDIUM,curve:Curve.EaseOut},()=>change());
  }
  private onPageChanged(index:number):void {
    this.tab=index;
    this.feedbackOpen=false;this.alternateOpen=false;
    if(index===0||index===2)this.loadWardrobeForToday();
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
  private carryText():string {
    if(!this.current||this.current.carry.length===0)return '今天无需额外携带';
    return this.current.carry.map(g=>g.label).join('、');
  }
  private hhmmMinutes(hhmm:string):number {return Number(hhmm.slice(0,2))*60+Number(hhmm.slice(3,5));}
  private rhythmBlocks():RhythmBlock[] {
    const list=this.currentPlanList().slice().sort((a:RoutineSegment,b:RoutineSegment)=>a.startHHmm.localeCompare(b.startHHmm));
    if(list.length===0)return [];
    const out:RhythmBlock[]=[];
    let cursor=this.hhmmMinutes(list[0].startHHmm);
    for(let i=0;i<list.length;i++){
      const start=this.hhmmMinutes(list[i].startHHmm),end=this.hhmmMinutes(list[i].endHHmm);
      if(start>cursor)out.push({key:'gap-'+i,label:'',start:'',end:'',duration:start-cursor,active:false});
      out.push({key:list[i].id,label:list[i].label,start:list[i].startHHmm,end:list[i].endHHmm,duration:Math.max(1,end-start),active:true});
      cursor=Math.max(cursor,end);
    }
    return out;
  }
  private rhythmStart():string {const list=this.currentPlanList();return list.length?list.slice().sort((a,b)=>a.startHHmm.localeCompare(b.startHHmm))[0].startHHmm:'--:--';}
  private rhythmEnd():string {const list=this.currentPlanList();return list.length?list.slice().sort((a,b)=>b.endHHmm.localeCompare(a.endHHmm))[0].endHHmm:'--:--';}
  private copyState():LocalState {
    return JSON.parse(JSON.stringify(this.state)) as LocalState;
  }
  private async persist(next:LocalState):Promise<boolean> {
    if(!this.store){this.notice='本地存储尚未就绪，请稍后重试';return false;}
    try {
      const mode=this.modeSequence;
      await this.store.save(this.mode,next);
      if(mode!==this.modeSequence)return false;
      this.state=next;
      return true;
    } catch(_e) {
      this.notice='本地保存失败，请检查设备存储空间后重试';
      return false;
    }
  }
  private showSuccess(message:string):void {
    this.notice=message;
    setTimeout(()=>{if(this.notice===message)this.notice='';},1800);
  }
  private noticeIsError():boolean {
    return this.notice.includes('失败')||this.notice.includes('错误')||this.notice.includes('无法')||
      this.notice.includes('冲突')||this.notice.includes('须')||this.notice.includes('没有匹配')||this.notice.includes('请检查');
  }
  private latestWeather():WeatherEnvelope|null {
    if(!this.state.profile)return null;
    const list=this.state.weatherCache.filter((w:WeatherEnvelope)=>w.cityId===this.state.profile!.cityId&&w.sourceMode===this.mode&&w.hourly.some(h=>toChinaDate(h.time)===chinaNowDate()));
    return list.length?list[list.length-1]:null;
  }
  // Prefer the dashboard's validated seven-day data; the separate home fetch
  // is only a fallback. Both must match the current city, mode and China date.
  private homeForecast():WeatherEnvelope|null {
    const candidates:WeatherEnvelope[]=[];
    if(this.forecast)candidates.push(this.forecast);
    if(this.homeForecastData)candidates.push(this.homeForecastData);
    for(const f of candidates) {
      if(this.state.profile && f.cityId===this.state.profile.cityId && f.sourceMode===this.mode &&
        this.cacheAgeOk(f.fetchedAt,180) &&
        f.hourly.some(h=>toChinaDate(h.time)===chinaNowDate()))return f;
    }
    return null;
  }
  private rainPeak(w:WeatherEnvelope|null):number|null {
    if(!w)return null;
    const date=chinaNowDate();
    const day:DailyWeather|undefined=w.daily?.find(d=>d.date===date);
    let peak:number|null=day?.precipitationProbabilityMax??null;
    for(const h of w.hourly) {
      if(toChinaDate(h.time)!==date||h.precipitationProbability===null)continue;
      peak=peak===null?h.precipitationProbability:Math.max(peak,h.precipitationProbability);
    }
    return peak;
  }
  private uvPeak(w:WeatherEnvelope|null):number|null {
    if(!w)return null;
    const date=chinaNowDate();
    const day:DailyWeather|undefined=w.daily?.find(d=>d.date===date);
    let peak:number|null=day?.uvIndexMax??null;
    if(peak!==null)return peak;
    for(const h of w.hourly) {
      if(toChinaDate(h.time)!==date||h.uvIndex===undefined||h.uvIndex===null)continue;
      peak=peak===null?h.uvIndex:Math.max(peak,h.uvIndex);
    }
    return peak;
  }
  // The exact current hour may have a missing field, even if its neighbours
  // are valid. Use the nearest real value at most 3 hours away, not a daily max.
  private nearestMetric(w:WeatherEnvelope|null,kind:string):number|null {
    if(!w)return null;
    const now=Date.now(),date=chinaNowDate();
    let best:number|null=null,bestDelta:number=3*3600000+1;
    for(const h of w.hourly) {
      if(toChinaDate(h.time)!==date)continue;
      const v:number|null|undefined=kind==='humidity'?h.relativeHumidityPct:h.windGustMs;
      if(v===undefined||v===null)continue;
      const delta=Math.abs(Date.parse(h.time)-now);
      if(delta<bestDelta){best=v;bestDelta=delta;}
    }
    return best;
  }
  private currentRainMetric():string {
    const f=this.rainPeak(this.homeForecast());
    const value=f===null?this.rainPeak(this.latestWeather()):f;
    return value===null?'--':Math.round(value*100)+'%';
  }
  private currentHumidityMetric():string {
    const v=this.nearestMetric(this.homeForecast(),'humidity')??
      this.nearestMetric(this.latestWeather(),'humidity');
    return v===null?'--':Math.round(v)+'%';
  }
  private currentGustMetric():string {
    const v=this.nearestMetric(this.homeForecast(),'gust')??
      this.nearestMetric(this.latestWeather(),'gust');
    return v===null?'--':v.toFixed(1)+' m/s';
  }
  private currentUvMetric():string {
    const f=this.uvPeak(this.homeForecast());
    const value=f===null?this.uvPeak(this.latestWeather()):f;
    return value===null?'--':value.toFixed(1);
  }
  private syncHomeMetrics():void {
    // Updating @State strings explicitly forces the TodayOverview/WeatherHero
    // props to re-render when the forecast arrives asynchronously.
    this.homeRain=this.currentRainMetric();
    this.homeHumidity=this.currentHumidityMetric();
    this.homeGust=this.currentGustMetric();
    this.homeUv=this.currentUvMetric();
  }
  private clearHomeMetrics():void {
    this.homeForecastData=null;
    this.homeRain='--';this.homeHumidity='--';
    this.homeGust='--';this.homeUv='--';
    this.layeredPlan=null;this.layeredReason='';this.layeredWeatherSource='';
  }
  private async supplementHomeMetrics(city:string,date:string,ticket:number):Promise<void> {
    if(this.mode!=='live'||this.forecastLoading||this.homeForecast())return;
    // The extended forecast also improves V2 scene inputs even when all four
    // home weather metrics are already present. Avoid duplicate calls via homeForecast().
    try {
      const data=await this.client.readForecast(city,date);
      if(ticket!==this.sequence||this.mode!=='live'||
        this.state.profile?.cityId!==city||date!==chinaNowDate())return;
      if(!this.cacheAgeOk(data.fetchedAt,180))return;
      this.homeForecastData=data;
      this.syncHomeMetrics();
      this.refreshLayeredPlan();
    } catch(e) {
      // Missing provider values remain --; a failed request never becomes 0.
      // The visible home weather card can still render from /v1/weather.
    }
  }
  private environmentSignalsText():string {
    const signals=this.current?.environmentAdvice?.signals||[];
    return signals.length?signals.join(' · '):'常规环境条件';
  }
  private cacheAgeOk(fetchedAt:string,minutes:number):boolean {
    const age=Date.now()-Date.parse(fetchedAt);
    return age>=-5*60000&&age<=minutes*60000;
  }
  private dashboardMatches(key:string):boolean {
    return key===this.dashboardKey&&key===(this.state.profile?.cityId+'|'+this.mode+'|'+chinaNowDate());
  }
  private resetDashboard():void {
    this.forecastSequence++;
    this.airQualitySequence++;
    this.dashboardKey='';
    this.forecast=null;
    this.airQuality=null;
    this.forecastError='';
    this.airError='';
    this.forecastLoading=false;
    this.airQualityLoading=false;
    this.forecastDayIndex=0;
  }
  private stopDashboardTimer():void {
    if(this.midnightTimer!==-1)clearTimeout(this.midnightTimer);
    this.midnightTimer=-1;
  }
  private closeDashboard():void {
    this.stopDashboardTimer();
    this.weatherDashboardOpen=false;
    // Guard for older UI hosts and headless dashboard tests.
    if(this.navStack){
      const paths=this.navStack.getPathStack();
      if(paths.length>0&&paths[paths.length-1].name==='weather')this.navStack.pop();
    }
  }
  onPageShow():void {if(this.weatherDashboardOpen)this.refreshWeatherDashboard(false);}
  onPageHide():void {this.stopDashboardTimer();}
  aboutToDisappear():void {this.stopDashboardTimer();}
  private async loadForecast(city:string,date:string,key:string,force:boolean):Promise<void> {
    if(this.forecast&&!this.cacheAgeOk(this.forecast.fetchedAt,180))this.forecast=null;
    if(!force&&(this.forecastLoading||(this.forecast&&!this.forecastError&&this.cacheAgeOk(this.forecast.fetchedAt,30))))return;
    const ticket=++this.forecastSequence;
    this.forecastLoading=true;
    this.forecastError='';
    try {
      const data=this.mode==='demo'?demoForecast(city,date,new Date().toISOString()):await this.client.readForecast(city,date);
      if(ticket!==this.forecastSequence||!this.dashboardMatches(key))return;
      if(!this.cacheAgeOk(data.fetchedAt,180))throw new Error('数据已过期');
      const selected=this.forecast?.daily?.[this.forecastDayIndex]?.date||date;
      const index=data.daily?.findIndex(d=>d.date===selected)??-1;
      this.forecastDayIndex=Math.max(0,index);
      this.forecast=data;
      this.homeForecastData=data;
      if(this.state.weatherCache!==undefined)this.syncHomeMetrics();
      this.refreshLayeredPlan();
      if(!this.cacheAgeOk(data.fetchedAt,30))this.forecastError='服务返回了缓存数据';
    } catch(e) {
      if(ticket!==this.forecastSequence||!this.dashboardMatches(key))return;
      if(this.forecast&&!this.cacheAgeOk(this.forecast.fetchedAt,180))this.forecast=null;
      this.forecastError=e instanceof Error?e.message:'网络请求失败';
    } finally {
      if(ticket===this.forecastSequence)this.forecastLoading=false;
    }
  }
  private async loadAirQuality(city:string,date:string,key:string,force:boolean):Promise<void> {
    if(this.airQuality&&!this.cacheAgeOk(this.airQuality.fetchedAt,180))this.airQuality=null;
    if(!force&&(this.airQualityLoading||(this.airQuality&&!this.airError&&this.cacheAgeOk(this.airQuality.fetchedAt,30))))return;
    const ticket=++this.airQualitySequence;
    this.airQualityLoading=true;
    this.airError='';
    try {
      const data=this.mode==='demo'?demoAirQuality(city,date,new Date().toISOString()):await this.client.readAirQuality(city);
      if(ticket!==this.airQualitySequence||!this.dashboardMatches(key))return;
      if(!this.cacheAgeOk(data.fetchedAt,180))throw new Error('数据已过期');
      if(!data.hourly.some(h=>toChinaDate(h.time)===date))throw new Error('空气质量未覆盖今天');
      this.airQuality=data;
      if(!this.cacheAgeOk(data.fetchedAt,30))this.airError='服务返回了缓存数据';
    } catch(e) {
      if(ticket!==this.airQualitySequence||!this.dashboardMatches(key))return;
      if(this.airQuality&&!this.cacheAgeOk(this.airQuality.fetchedAt,180))this.airQuality=null;
      this.airError=e instanceof Error?e.message:'网络请求失败';
    } finally {
      if(ticket===this.airQualitySequence)this.airQualityLoading=false;
    }
  }
  private async refreshWeatherDashboard(force:boolean=true):Promise<void> {
    if(!this.state.profile||!this.weatherDashboardOpen)return;
    const city=this.state.profile.cityId,date=chinaNowDate(),key=city+'|'+this.mode+'|'+date;
    if(this.dashboardKey!==key) {
      // Keep the still-valid part of yesterday's forecast while requesting the new seven-day window.
      const previous=this.forecast,air=this.airQuality;
      this.resetDashboard();
      if(previous&&previous.cityId===city&&previous.sourceMode===this.mode&&this.cacheAgeOk(previous.fetchedAt,180)) {
        const hours=previous.hourly.filter(h=>toChinaDate(h.time)>=date);
        const days=previous.daily?.filter(d=>d.date>=date);
        if(hours.length&&days&&days.length) {
          this.forecast={cityId:city,timeZone:previous.timeZone,source:previous.source,sourceMode:previous.sourceMode,
            issuedAt:previous.issuedAt,fetchedAt:previous.fetchedAt,hourly:hours,daily:days,
            coverageStart:hours[0].time,coverageEnd:previous.coverageEnd,missingFields:previous.missingFields};
        }
      }
      if(air&&air.cityId===city&&air.sourceMode===this.mode&&this.cacheAgeOk(air.fetchedAt,180)&&
        air.hourly.some(h=>toChinaDate(h.time)===date))this.airQuality=air;
      force=true;
      this.dashboardKey=key;
      this.dashboardDate=date;
    }
    this.stopDashboardTimer();
    const midnight=Date.parse(date+'T00:00:00+08:00')+86400000;
    this.midnightTimer=setTimeout(()=>{this.refreshWeatherDashboard(false);},Math.max(1,Math.min(midnight-Date.now(),30*60000+1)));
    await Promise.all([this.loadForecast(city,date,key,force),this.loadAirQuality(city,date,key,force)]);
  }
  private async openWeatherDashboard():Promise<void> {
    if(!this.weatherDashboardOpen){
      this.weatherDashboardOpen=true;
      if(this.navStack)this.navStack.pushPath({name:'weather'});
    }
    this.forecastDayIndex=0;
    await this.refreshWeatherDashboard(false);
  }
  private nearestTemperature(w:WeatherEnvelope):number|null {
    const now=Date.now();let best:number|null=null;let bestDelta=Number.MAX_VALUE;
    for(let i=0;i<w.hourly.length;i++){
      const h:HourlyWeather=w.hourly[i];
      if(h.temperatureC===null)continue;
      const delta=Math.abs(Date.parse(h.time)-now);
      if(delta<bestDelta){bestDelta=delta;best=h.temperatureC;}
    }
    return best;
  }
  private weatherRange(w:WeatherEnvelope):string {
    let min:number|null=null,max:number|null=null;
    for(let i=0;i<w.hourly.length;i++){
      const value=w.hourly[i].temperatureC;
      if(value===null)continue;
      if(min===null||value<min)min=value;
      if(max===null||value>max)max=value;
    }
    if(min===null||max===null)return '温度范围暂无完整数据';
    return Math.round(min)+'° — '+Math.round(max)+'°';
  }
  private weatherHint(w:WeatherEnvelope):string {
    let min:number|null=null,max:number|null=null,maxRain:number=0,maxPrecip:number=0,maxWind:number=0,maxGust:number=0,maxHumidity:number=0,maxUV:number=0,snow=false;
    for(let i=0;i<w.hourly.length;i++){
      const h=w.hourly[i];
      if(h.temperatureC!==null){if(min===null||h.temperatureC<min)min=h.temperatureC;if(max===null||h.temperatureC>max)max=h.temperatureC;}
      if(h.precipitationProbability!==null&&h.precipitationProbability>maxRain)maxRain=h.precipitationProbability;
      if(h.precipitationMm!==null&&h.precipitationMm>maxPrecip)maxPrecip=h.precipitationMm;
      if(h.windSpeedMs!==null&&h.windSpeedMs>maxWind)maxWind=h.windSpeedMs;
      if(h.windGustMs!==undefined&&h.windGustMs!==null&&h.windGustMs>maxGust)maxGust=h.windGustMs;
      if(h.relativeHumidityPct!==undefined&&h.relativeHumidityPct!==null&&h.relativeHumidityPct>maxHumidity)maxHumidity=h.relativeHumidityPct;
      if(h.uvIndex!==undefined&&h.uvIndex!==null&&h.uvIndex>maxUV)maxUV=h.uvIndex;
      if(h.snowfallCm!==undefined&&h.snowfallCm!==null&&h.snowfallCm>0)snow=true;
    }
    if(w.daily&&w.daily.length&&w.daily[0].uvIndexMax!==null)maxUV=Math.max(maxUV,w.daily[0].uvIndexMax||0);
    if(snow)return '今天可能有降雪，注意防水鞋履与路面湿滑';
    if(maxRain>=RAIN_PROBABILITY)return '最高降雨概率 '+Math.round(maxRain*100)+'%，外出时段是否带雨具由活动与降水共同判断';
    if(maxPrecip>0)return '逐小时已有降水信号，外出时注意防雨';
    if(maxGust>=STRONG_GUST_MS)return '阵风可达 '+maxGust.toFixed(1)+' m/s，外层优先稳定挡风';
    if(maxHumidity>=HIGH_HUMIDITY_PCT&&max!==null&&max>=20)return '湿度较高，偏暖时段优先透气排汗';
    if(maxUV>=HIGH_UV_INDEX)return 'UV 较高，长时间户外建议增加防晒措施';
    if(maxWind>=8)return '风感较明显，外层优先考虑挡风';
    if(min!==null&&max!==null&&max-min>=8)return '昼夜温差较大，分层穿搭会更灵活';
    return '天气变化相对平稳，按活动场景调整即可';
  }
  private formatWeatherTime(iso:string):string {return new Date(Date.parse(iso)+8*3600000).toISOString().slice(5,16).replace('T',' ');}
  private currentTemperatureText():string {
    const w=this.latestWeather();if(!w)return '--°';
    const value=this.nearestTemperature(w);return value===null?'--°':Math.round(value)+'°';
  }
  private currentTemperatureValue():number|null {
    const w=this.latestWeather();
    return w?this.nearestTemperature(w):null;
  }
  private weatherHeroColor():string {
    const hint=this.currentWeatherHint();
    const temp=this.currentTemperatureValue();
    if(hint.includes('降雨')||hint.includes('有雨'))return UI_COLOR_WEATHER_RAIN;
    if(temp!==null&&temp<=10)return UI_COLOR_WEATHER_COLD;
    if(temp!==null&&temp>=28)return UI_COLOR_WEATHER_WARM;
    if(hint.includes('风'))return UI_COLOR_WEATHER_MIST;
    return UI_COLOR_WEATHER_SKY;
  }
  private weatherMoodLabel():string {
    const hint=this.currentWeatherHint();
    const temp=this.currentTemperatureValue();
    if(hint.includes('降雨')||hint.includes('有雨'))return '雨意明显';
    if(hint.includes('风'))return '有风';
    if(hint.includes('温差'))return '温差日';
    if(temp!==null&&temp>=28)return '偏暖';
    if(temp!==null&&temp<=10)return '偏冷';
    return '天气平稳';
  }
  private currentWeatherRangeText():string {const w=this.latestWeather();return w?this.weatherRange(w):'暂无温度范围';}
  private currentWeatherHint():string {const w=this.latestWeather();return w?this.weatherHint(w):'等待天气数据';}
  private currentWeatherMeta():string {
    const w=this.latestWeather();if(!w)return '';
    return '更新于 '+this.formatWeatherTime(w.fetchedAt)+' · '+w.source;
  }
  private currentRegionLabel():string {
    if(!this.state.profile)return this.chosenCityLabel;
    return this.state.profile.cityLabel || CITY_LIST.find(x=>x.id===this.state.profile!.cityId)?.name || this.state.profile.cityId;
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
  private toggleV2Alternatives():void {
    if(this.layeredAlternativesOpen){this.layeredAlternativesOpen=false;return;}
    if(!this.layeredPlan||!this.state.profile)return;
    const base=this.latestWeather()||this.homeForecast();
    if(!base)return;
    try {
      this.layeredAlternatives=findV2Alternatives(this.makeRequest(base),
        this.wardrobeItems,this.layeredPlan,this.homeForecast(),this.v2Personalization);
    }catch(_e){this.layeredAlternatives=[];}
    this.layeredAlternativesOpen=true;
  }
  private chooseV2Alternative(id:string):void {
    if(!this.layeredAlternatives.some((choice:V2AlternativeChoice)=>choice.excludedId===id))return;
    this.layeredExcludedItemId=id;
    this.refreshLayeredPlan();
  }
  private restoreV2Original():void {
    this.layeredExcludedItemId='';
    this.refreshLayeredPlan();
  }
  // V2 is computed from the same validated request as V1, but never stored as
  // a legacy Recommendation snapshot. Missing inventory/ambiguous activities
  // keep the existing V1 result visible with an explicit explanation.
  private refreshLayeredPlan(weather:WeatherEnvelope|null=null):void {
    if(!this.state.profile){
      this.layeredPlan=null;this.layeredPartial=null;this.layeredReason='';this.layeredWeatherSource='';return;
    }
    const base=weather || this.latestWeather() || this.homeForecast();
    if(!base || base.cityId!==this.state.profile.cityId || base.sourceMode!==this.mode){
      this.layeredPlan=null;this.layeredPartial=null;this.layeredReason='';this.layeredWeatherSource='';return;
    }
    try {
      const context=this.state.profile.cityId+'|'+this.mode+'|'+chinaNowDate();
      if(context!==this.layeredAlternativeContext){
        this.layeredExcludedItemId='';this.layeredAlternativeContext=context;
      }
      const req=this.makeRequest(base);
      const filtered=this.layeredExcludedItemId!==''?
        this.wardrobeItems.filter((item:WardrobeItem)=>item.id!==this.layeredExcludedItemId):this.wardrobeItems;
      let result:LayeredHomeDecision=planLayeredHome(req,filtered,this.homeForecast(),this.v2Personalization);
      if(this.layeredExcludedItemId!=='' && result.plan===null){
        this.layeredExcludedItemId='';
        result=planLayeredHome(req,this.wardrobeItems,this.homeForecast(),this.v2Personalization);
      }
      this.layeredAlternatives=[];this.layeredAlternativesOpen=false;
      this.layeredPlan=result.plan;
      this.layeredPartial=result.partial;
      this.layeredReason=result.reason;
      this.layeredWeatherSource=result.weatherSource;
    } catch(_e) {
      // V2 can fail without breaking the existing weather card or V1 fallback.
      this.layeredPlan=null;this.layeredPartial=null;
      this.layeredReason='分层规划暂时不可用，正在显示基础穿衣建议';
      this.layeredWeatherSource='';
    }
  }

  private currentV2Scene():PlannedScene|null {
    if(!this.layeredPlan||!this.state.profile)return null;
    const now=Date.now();
    // Never associate a new feedback entry with a scene that has ended.
    for(const scene of this.layeredPlan.timeline){
      const start=Date.parse(scene.startTime);
      const end=Date.parse(scene.endTime);
      if(Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end)return scene;
    }
    return null;
  }
  private fieldEvidenceText():string {
    const report:FieldAuditSummary=auditSavedThermalFeedback(this.v2Personalization.thermal);
    if(report.comparable===0)return '暂无可比较的实穿记录；后续反馈可辅助评估';
    return '可比较实穿记录 '+report.comparable+' 条 · '+report.strongDisagreements+
      ' 条预测与感受差异较大（非准确率）';
  }
  private v2SceneLabel():string {
    const scene=this.currentV2Scene();
    if(!scene)return '';
    const t=Date.parse(scene.startTime);
    const clock=Number.isFinite(t)?new Date(t+8*3600000).toISOString().slice(11,16):'--:--';
    return scene.scene+' · '+clock+'（北京时间）';
  }
  private async saveV2Personalization(next:V2PersonalizationState,message:string):Promise<void> {
    if(!this.personalStore){this.notice='个性化存储尚未准备好';return;}
    if(this.v2Saving){this.notice='上一条穿着反馈正在保存，请稍后重试';return;}
    this.v2Saving=true;
    const mode=this.mode,serial=this.modeSequence;
    try {
      await this.personalStore.save(mode,next);
      if(serial!==this.modeSequence||mode!==this.mode)return;
      this.v2Personalization=next;
      this.refreshLayeredPlan();
      this.showSuccess(message);
    }catch(_e){this.notice='穿着偏好保存失败，推荐参数未改变';}
    finally {this.v2Saving=false;}
  }
  private async recordV2Feeling(region:BodyRegion|'overall',
    sensation:ThermalSensation,confirmed:boolean):Promise<void> {
    const scene=this.currentV2Scene();
    if(!scene||!this.state.profile){this.notice='请在实际穿着时记录感受';return;}
    const now=new Date().toISOString();
    const entry:V2ThermalRecord={id:'v2t-'+Date.now(),cityId:this.state.profile.cityId,
      date:chinaNowDate(),sceneId:scene.sceneId,recordedAt:now,region,sensation,
      wornIds:scene.wornIds.slice(),predictedDiscomfort:
        region==='overall'?scene.comfort.discomfort:
        region==='torso'?scene.comfort.regionalDiscomfort.torso:
        region==='arms'?scene.comfort.regionalDiscomfort.arms:
        region==='legs'?scene.comfort.regionalDiscomfort.legs:scene.comfort.regionalDiscomfort.feet};
    try {await this.saveV2Personalization(recordV2Thermal(this.v2Personalization,entry,confirmed),
      '穿着感受已保存，下次推荐将参考');}
    catch(e){this.notice=e instanceof Error?e.message:'反馈无效';}
  }
  private async undoV2Feeling():Promise<void> {
    if(this.v2Personalization.thermal.length===0)return;
    await this.saveV2Personalization(undoLastV2Thermal(this.v2Personalization),'已撤销最近一条穿着反馈');
  }
  private async recordV2Comparison(comparison:GarmentComparison):Promise<void> {
    const entry:V2GarmentRecord={id:'v2g-'+Date.now(),recordedAt:new Date().toISOString(),comparison};
    try {
      const inventory=prepareWardrobeForV2(this.wardrobeItems);
      const next=recordV2GarmentComparison(this.v2Personalization,inventory.garments,entry);
      await this.saveV2Personalization(next,'衣物保暖比较已保存');
    }catch(e){this.notice=e instanceof Error?e.message:'衣物比较未保存';}
  }
  private async undoV2Comparison():Promise<void> {
    if(this.v2Personalization.garments.length===0)return;
    await this.saveV2Personalization(undoLastV2GarmentComparison(this.v2Personalization),'已撤销最近一次衣物比较');
  }
  private async addQuickV2Activity(environment:QuickEnvironment,activity:QuickActivity,climate:QuickClimate):Promise<void> {
    if(this.planMode!=='today')return;
    const current=this.currentPlanList();
    if(current.length>=3){this.notice='今天最多添加三段活动，请先编辑现有安排';return;}
    const item=proposeQuickActivity(current,chinaClockHHmm(),environment,activity,climate,
      'quick-'+Date.now());
    if(!item){this.notice='今天剩余时间没有至少 30 分钟的空闲时段，请手动编辑';return;}
    const list=current.concat([item]).sort((a,b)=>a.startHHmm.localeCompare(b.startHHmm));
    const date=chinaNowDate(),err=validateSegments(date,expandRoutine(date,list));
    if(err.length){this.notice=err[0];return;}
    const updated=this.copyState();updated.dailyDate=date;
    updated.dailySegments=expandRoutine(date,list);updated.inputRevision++;
    if(!await this.persist(updated))return;
    this.showSuccess('已添加 '+item.startHHmm+'–'+item.endHHmm+'，可继续编辑');
    await this.refresh();
  }

  private async applyWeather(w:WeatherEnvelope):Promise<void> {
    if(!this.state.profile || this.state.profile.cityId!==w.cityId || (this.mode==='live'&&w.sourceMode!=='live'))return;
    if(this.mode==='demo' && w.sourceMode!=='demo')return;
    const req=this.makeRequest(w);
    const r=recommend(req);
    this.current=r;
    this.refreshLayeredPlan(w);
    const s=this.copyState();
    const snapshots=s.snapshots.filter(x=>x.id!==r.id);
    snapshots.push({schemaVersion:1,id:r.id,request:req,response:r,createdAt:req.context.now});
    const cached=s.weatherCache.filter(x=>!(x.cityId===w.cityId&&toChinaDate(x.fetchedAt)===req.context.targetDate));
    cached.push(w);
    s.snapshots=snapshots;s.weatherCache=cached;
    if(await this.persist(s)) {
      this.syncHomeMetrics();
      this.candidates=proposeCalibration(this.state.feedback,this.state.snapshots,this.state.profile!,this.state.adjustments,new Date().toISOString());
    }
  }
  private async refresh():Promise<void> {
    if(!this.state.profile)return;
    const city=this.state.profile.cityId,date=chinaNowDate(),ticket=++this.sequence;
    this.syncHomeMetrics();
    this.loading=true;this.notice='';
    if(this.mode==='demo') {
      await this.applyWeather(demoWeather(city,date,new Date().toISOString()));
      if(ticket===this.sequence)this.loading=false;return;
    }
    const cache=this.state.weatherCache.find(x=>x.cityId===city&&x.sourceMode==='live'&&
      x.hourly.some(h=>toChinaDate(h.time)===date));
    if(cache)await this.applyWeather(cache);
    if(ticket!==this.sequence)return;
    try {
      const w=await this.client.read(city,date);
      if(ticket===this.sequence&&this.mode==='live'&&this.state.profile?.cityId===city&&date===chinaNowDate()) await this.applyWeather(w);
    } catch(e) {
      if (ticket === this.sequence) {
        const message: string =
          e instanceof Error ? e.message : String(e);

        this.notice = '天气获取失败：' + message;

        if (!cache) {
          this.current = null;
        }
      }
    } finally {
      if(ticket===this.sequence) {
        this.loading=false;
        this.syncHomeMetrics();
        // Let the home screen display immediately; fill missing cards when forecast arrives.
        if(this.mode==='live'&&this.state.profile?.cityId===city&&date===chinaNowDate()) {
          this.supplementHomeMetrics(city,date,ticket);
        }
      }
    }
  }
  private async finishOnboard():Promise<void> {
    const s=this.copyState();s.inputRevision++;
    s.profile=defaultProfile(this.chosenCity,this.chosenThermal,this.chosenCityLabel);
    if(!await this.persist(s))return;
    await this.refresh();
  }
  private async updateProfile(city:string,thermal:'coldSensitive'|'neutral'|'heatSensitive',carry:'minimal'|'normal',excluded:string[],regionLabel:string=''):Promise<boolean> {
    if(!this.state.profile)return false;
    const p=JSON.parse(JSON.stringify(this.state.profile)) as Profile;
    const cityChanged=p.cityId!==city;
    p.revision++;p.cityId=city;if(regionLabel)p.cityLabel=regionLabel;p.thermalPreference=thermal;p.carryPreference=carry;p.excludedCategories=excluded;
    this.temporaryExcludes=[];
    if(cityChanged) {
      this.sequence++;this.forecastSequence++;this.airQualitySequence++;
      this.current=null;this.layeredPlan=null;this.layeredPartial=null;
      this.layeredAlternatives=[];this.layeredAlternativesOpen=false;
      this.layeredReason='';this.layeredWeatherSource='';this.layeredAlternativeContext='';
      this.forecast=null;this.homeForecastData=null;this.airQuality=null;
      this.resetDashboard();this.clearHomeMetrics();
    }
    const s=this.copyState();s.profile=p;s.inputRevision++;
    if(!await this.persist(s))return false;
    if(this.dashboardKey&&!this.dashboardMatches(this.dashboardKey))this.resetDashboard();
    this.clearHomeMetrics();
    await this.refresh();
    return true;
  }
  // Three independent TextPicker wheels, with server-backed cascading options.
  // Only the selected province and city are requested; the nationwide catalog
  // stays on the backend, so opening the picker does not download every county.
  private async openRegionPicker():Promise<void> {
    if(this.regionPickerOpen)return;
    this.regionPickerOpen=true;
    this.navStack.pushPath({name:'region'});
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
    this.locationBusy=true;
    if(!this.regionPickerOpen){this.regionPickerOpen=true;this.navStack.pushPath({name:'region'});}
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
      const saved=await this.updateProfile(choice.id,this.state.profile.thermalPreference,this.state.profile.carryPreference,this.state.profile.excludedCategories,choice.label);
      if(!saved)return;
    }else{
      this.chosenCity=choice.id;this.chosenCityLabel=choice.label;
    }
    this.closeRegionPicker();
    this.regionCandidate=null;
    this.regionResults=[];
    this.showSuccess('已选择 '+choice.label);
  }
  private async changeMode(next:string):Promise<void> {
    if(!this.store || this.mode===next)return;
    this.sequence++;const switchId=++this.modeSequence;const currentProfile=this.state.profile;
    this.resetDashboard();this.closeDashboard();this.mode=next;this.clearHomeMetrics();
    this.current=null;this.temporaryExcludes=[];this.candidates=[];
    const loaded=await this.store.load(next);
    if(switchId!==this.modeSequence)return;
    if(next==='demo'&&!loaded.profile&&currentProfile) {
      const copied=JSON.parse(JSON.stringify(currentProfile)) as Profile;
      copied.revision=1;loaded.profile=copied;loaded.inputRevision=1;
    }
    this.state=loaded;
    try {this.v2Personalization=this.personalStore?await this.personalStore.load(next):emptyV2Personalization();}
    catch(_e){this.v2Personalization=emptyV2Personalization();this.notice='穿着偏好数据读取失败';}
    if(switchId!==this.modeSequence)return;
    this.wardrobeSelections=[];
    await this.loadWardrobeForToday();
    if(switchId===this.modeSequence&&loaded.profile)await this.refresh();
  }
  private async savePlan():Promise<void> {
    const list=this.currentPlanList();
    const date=chinaNowDate();
    const err=validateSegments(date,expandRoutine(date,list));
    if(err.length){this.notice=err[0];return;}
    if(this.planMode==='today' && list.length>0 &&
      list.every((item:RoutineSegment)=>isChinaActivityFinished(date,item.endHHmm))) {
      this.notice='现在是北京时间 '+chinaClockHHmm()+'，今天的活动均已结束；请添加未来时段后再重新推荐。';
      return;
    }
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=date;s.dailySegments=expandRoutine(date,list);}
    else s.routine=list;
    if(!await this.persist(s))return;
    this.showSuccess(this.planMode==='today'?'已保存今天的安排':'已保存常用安排');
    await this.openTab(0);await this.refresh();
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
    // Today is interpreted in the weather city's clock (currently UTC+8),
    // not in the phone's possibly different system time zone.
    if(index<0 && this.planMode==='today' && suggestNextRoutineWindow()===null) {
      this.notice='北京时间已接近午夜，今天无法再安排新的未来活动；可切换到常用安排编辑。';
      return;
    }
    const all=this.currentPlanList();this.editorIndex=index;
    this.editing=index<0?emptyRoutine(this.planMode==='today'):JSON.parse(JSON.stringify(all[index])) as RoutineSegment;
    this.editorError='';this.editorDirty=false;this.discardPending=false;
    this.editorOpen=true;
    this.navStack.pushPath({name:'editor'});
    this.notice='';
  }
  private requestCloseEditor():void {
    if(this.editorDirty&&!this.discardPending){
      this.editorError='有未保存的修改。再次点“返回”将放弃这些修改。';
      this.discardPending=true;return;
    }
    this.editorDirty=false;this.discardPending=false;this.editorError='';
    this.editorOpen=false;
    this.popDestination('editor');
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
    this.editing=x;this.editorDirty=true;this.discardPending=false;this.editorError='';
  }
  private async saveEditor():Promise<void> {
    if(!/^\d\d:\d\d$/.test(this.editing.startHHmm)||!/^\d\d:\d\d$/.test(this.editing.endHHmm)) {
      this.editorError='请选择有效的开始和结束时间';return;
    }
    if(this.planMode==='today' && this.editorIndex<0 &&
      isChinaActivityFinished(chinaNowDate(),this.editing.endHHmm)) {
      this.editorError='当前北京时间 '+chinaClockHHmm()+'，该活动已经结束。请选择尚未结束的时段，以便生成新的穿衣建议。';
      return;
    }
    const list=this.currentPlanList().slice();
    if(this.editorIndex<0)list.push(this.editing);else list[this.editorIndex]=this.editing;
    const err=validateSegments(chinaNowDate(),expandRoutine(chinaNowDate(),list));
    if(err.length){this.editorError=err[0];return;}
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=chinaNowDate();s.dailySegments=expandRoutine(chinaNowDate(),list);}
    else s.routine=list;
    if(!await this.persist(s)){this.editorError='保存失败，请检查设备存储空间后重试';return;}
    this.editorDirty=false;this.discardPending=false;this.editorError='';
    this.editorOpen=false;this.popDestination('editor');
    this.showSuccess('活动已保存');await this.refresh();
  }
  private async removeSegment(index:number):Promise<void> {
    const list=this.currentPlanList().filter((_x,i)=>i!==index);
    const s=this.copyState();s.inputRevision++;
    if(this.planMode==='today') {s.dailyDate=chinaNowDate();s.dailySegments=expandRoutine(chinaNowDate(),list);}
    else s.routine=list;
    if(!await this.persist(s))return;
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
    this.showSuccess('已临时排除 '+garment(id).label+'；仅影响本次建议');
  }
  private async clearAlternative():Promise<void> {
    this.temporaryExcludes=[];
    const w=this.state.weatherCache.filter(x=>x.cityId===this.state.profile!.cityId&&x.sourceMode===this.mode).slice(-1)[0];
    if(w)await this.applyWeather(w);
    this.showSuccess('已恢复原始排除条件');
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
      if(!await this.persist(s))return;
      this.feedbackOpen=false;this.showSuccess('体感反馈已记录');
      this.candidates=proposeCalibration(this.state.feedback,this.state.snapshots,this.state.profile!,this.state.adjustments,new Date().toISOString());
    } catch(e) {this.notice='只能对已开始且有原方案记录的活动提交反馈';}
  }
  private async applyCalibration(c:CalibrationCandidate):Promise<void> {
    const a=acceptCalibration(c,this.state.profile!,this.state.adjustments,new Date().toISOString());
    const s=this.copyState();s.adjustments=a;s.inputRevision++;if(!await this.persist(s))return;
    this.candidates=[];this.showSuccess('已确认场景修正');await this.refresh();
  }
  private async removeCalibration(key:string):Promise<void> {
    const s=this.copyState();s.adjustments=s.adjustments.filter(x=>x.sceneKey!==key);s.inputRevision++;if(!await this.persist(s))return;
    this.showSuccess('已撤销场景修正');await this.refresh();
  }
  private async clearEverything():Promise<void> {
    if(!this.store)return;
    await this.store.clear();
    // '清除本机全部资料'也要清除独立衣柜和照片，避免残留。
    await new WardrobeStore(this.getUIContext().getHostContext() as common.UIAbilityContext).clearAll();
    if(this.personalStore)await this.personalStore.clearAll();
    this.sequence++;this.modeSequence++;
    this.resetDashboard();this.closeDashboard();this.navStack.clear();
    this.clearHomeMetrics();
    this.state=blankState();this.current=null;this.layeredPlan=null;this.layeredReason='';
    this.v2Personalization=emptyV2Personalization();this.mode='live';this.tab=0;this.clearConfirm=false;
    this.wardrobeLoadSequence++;this.wardrobeItems=[];this.wardrobeSelections=[];this.wardrobeMessage='';
    this.candidates=[];this.temporaryExcludes=[];this.showSuccess('本机数据已清除');
  }
  @Builder
  private noticeBar() {
    Column({ space: 8 }) {
      if(this.mode==='demo') {
        Text('演示模式 · 当前使用人工构造天气，不能作为实况使用')
          .width('100%').fontSize(UI_FONT_AUX).fontColor('#813C10')
          .backgroundColor('#FFF0DA').padding({left:14,right:14,top:10,bottom:10}).borderRadius(12)
      }
      if(this.notice!=='') {
        Row({space:8}) {
          Text(this.noticeIsError()?'!':'✓').fontSize(12).fontWeight(FontWeight.Bold)
            .fontColor(this.noticeIsError()?UI_COLOR_DANGER:UI_COLOR_PRIMARY_DARK)
          Text(this.notice).fontSize(UI_FONT_AUX)
            .fontColor(this.noticeIsError()?UI_COLOR_DANGER:UI_COLOR_PRIMARY_DARK).layoutWeight(1)
        }.padding({left:14,right:14,top:10,bottom:10}).borderRadius(12).width('100%')
          .backgroundColor(this.noticeIsError()?UI_COLOR_DANGER_BG:UI_COLOR_PRIMARY_WASH)
      }
    }.width('100%')
  }

  @Builder
  private regionSelectionPanel() {
    RegionPickerPanel({
      query:this.regionQuery,
      catalogStatus:this.regionCatalogStatus,
      results:this.regionResults,
      provinces:this.regionProvinces,
      cities:this.regionCities,
      counties:this.regionCounties,
      provinceIndex:this.regionProvinceIndex,
      cityIndex:this.regionCityIndex,
      countyIndex:this.regionCountyIndex,
      busy:this.regionBusy,
      candidateId:this.regionCandidate?.id || '',
      candidateLabel:this.regionCandidate?.label || '',
      onBack:()=>this.closeRegionPicker(),
      onQueryChange:(value:string)=>this.regionQuery=value,
      onSearch:()=>this.searchRegion(),
      onShowWheels:()=>this.showRegionWheels(),
      onSelectResult:(item:RegionOption)=>this.regionCandidate=item,
      onProvinceChange:(index:number)=>this.onProvinceWheel(index),
      onCityChange:(index:number)=>this.onCityWheel(index),
      onCountyChange:(index:number)=>this.onCountyWheel(index),
      onConfirm:()=>this.saveRegionSelection()
    })
  }

  @Builder
  private onboarding() {
    Scroll() {
      Column({space:UI_SECTION_GAP}) {
          Column({space:8}) {
            Text('WEARCAST / START').fontSize(UI_FONT_CAPTION).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK).width('100%')
            Text('先把今天穿明白').fontSize(30).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).width('100%')
            Text('天气只是输入，真正的建议还会结合你的冷热偏好和当天活动。')
              .fontSize(UI_FONT_BODY).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          }.alignItems(HorizontalAlign.Start).width('100%').padding(20).backgroundColor(UI_COLOR_WEATHER_SKY).borderRadius(UI_HERO_RADIUS)

          Column({space:12}) {
            SectionHeader({title:'所在地区',hint:'天气输入'})
            Text(this.chosenCityLabel).fontSize(17).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK).width('100%')
            Button('搜索 / 选择全国省市区县').height(48).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%')
              .onClick(()=>this.openRegionPicker())
            Button(this.locationBusy?'正在定位…':'自动定位当前位置').height(44).enabled(!this.locationBusy)
              .backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK).borderRadius(UI_CONTROL_RADIUS).width('100%')
              .onClick(()=>this.detectRegion())
          }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

          Column({space:10}) {
            SectionHeader({title:'你的冷热倾向',hint:'个人偏好'})
            Flex({wrap:FlexWrap.Wrap}) {
              ChoiceChip({label:'比较怕冷', selected:this.chosenThermal==='coldSensitive', onChoose:()=>this.chosenThermal='coldSensitive'})
              ChoiceChip({label:'适中', selected:this.chosenThermal==='neutral', onChoose:()=>this.chosenThermal='neutral'})
              ChoiceChip({label:'比较怕热', selected:this.chosenThermal==='heatSensitive', onChoose:()=>this.chosenThermal='heatSensitive'})
            }.width('100%')
            Text('后续可以在“我的”随时修改，不会锁定。').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
          .linearGradient({angle:14,colors:[[UI_COLOR_CARD,0.0],['#FAFBF7',1.0]]})
          .border({width:1,color:UI_COLOR_BORDER})

          Text('常用行程稍后在“安排”设置；系统不会自动假设你每天通勤。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Button('完成设置并查看今天').height(50).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%')
            .onClick(()=>this.finishOnboard())
      }.padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:12,bottom:36}).width('100%')
    }
  }

  @Builder
  private destination(name:string,_param:Object) {
    if(name==='weather') {
      NavDestination() {
        Column({space:0}) {
          // Outside Scroll: always visible, even after scrolling to the bottom.
          Row({space:12}) {
            Button('‹').width(42).height(42).fontSize(26).fontColor(UI_COLOR_PRIMARY_DARK)
              .backgroundColor(UI_COLOR_PRIMARY_SOFT).borderRadius(21).onClick(()=>this.closeDashboard())
            Column({space:3}) {
              Text('WEATHER / FORECAST').fontSize(10).letterSpacing(1.2).fontColor(UI_COLOR_PRIMARY)
              Text('天气看板').fontSize(UI_FONT_PAGE_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
              Text(this.currentRegionLabel()).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY)
                .maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis})
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            Button(this.forecastLoading||this.airQualityLoading?'更新中':'刷新')
              .fontSize(13).fontColor(UI_COLOR_PRIMARY_DARK).backgroundColor(UI_COLOR_PRIMARY_SOFT)
              .borderRadius(UI_CONTROL_RADIUS).onClick(()=>this.refreshWeatherDashboard())
          }
          .width('100%')
          .padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:10,bottom:10})
          .backgroundColor(UI_COLOR_BG)

          Scroll() {
            WeatherDashboard({
              forecast:this.forecast,
              airQuality:this.airQuality,
              regionLabel:this.currentRegionLabel(),
              selectedDay:this.forecastDayIndex,
              referenceDate:this.dashboardDate,
              forecastError:this.forecastError,
              airError:this.airError,
              loading:this.forecastLoading,
              airLoading:this.airQualityLoading,
              showHeader:false,
              onBack:()=>this.closeDashboard(),
              onRefresh:()=>this.refreshWeatherDashboard(),
              onSelectDay:(index:number)=>{this.forecastDayIndex=index;}
            })
          }.edgeEffect(EdgeEffect.Spring).scrollBar(BarState.Off).width('100%').layoutWeight(1)
        }.width('100%').height('100%')
      }.hideTitleBar(true).onBackPressed(()=>{this.closeDashboard();return true;})
    } else if(name==='editor') {
      NavDestination() {
        Scroll() {
          Column({space:UI_SECTION_GAP}) {
            this.noticeBar()
            SegmentEditor({
              editing:this.editing,
              timeZoneHint:'活动按所选城市当地时间（北京时间 UTC+8）；当前北京时间 '+chinaClockHHmm(),
              isNew:this.editorIndex===-1,
              errorMessage:this.editorError,
              onFieldChange:(field:string,value:string)=>this.editField(field,value),
              onSave:()=>this.saveEditor(),
              onCancel:()=>this.requestCloseEditor()
            })
          }.padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:18,bottom:34}).width('100%')
        }.edgeEffect(EdgeEffect.Spring).scrollBar(BarState.Off).width('100%').height('100%')
      }.hideTitleBar(true).onBackPressed(()=>{this.requestCloseEditor();return true;})
    } else if(name==='region') {
      NavDestination() {
        Scroll() {
          Column({space:UI_SECTION_GAP}) {
            this.noticeBar()
            this.regionSelectionPanel()
          }.padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:18,bottom:34}).width('100%')
        }.edgeEffect(EdgeEffect.Spring).scrollBar(BarState.Off).width('100%').height('100%')
      }.hideTitleBar(true).onBackPressed(()=>{this.closeRegionPicker();return true;})
    }
  }

  @Builder
  private rootContent() {
    Column() {
      if(this.state.profile===null && !this.loading) {
        this.noticeBar()
        this.onboarding()
      } else {
        Column() {
          Swiper(this.pager) {
            Scroll() {
              Column({space:UI_SECTION_GAP}) {
                this.noticeBar()
                TodayOverview({
                  current:this.current,layeredPlan:this.layeredPlan,layeredPartial:this.layeredPartial,
                  layeredAlternatives:this.layeredAlternatives,
                  v2AuditText:this.fieldEvidenceText(),
                  layeredAlternativesOpen:this.layeredAlternativesOpen,
                  layeredExcludedItemId:this.layeredExcludedItemId,
                  onToggleV2Alternatives:()=>this.toggleV2Alternatives(),
                  onChooseV2Alternative:(id:string)=>this.chooseV2Alternative(id),
                  onRestoreV2Original:()=>this.restoreV2Original(),
                  layeredReason:this.layeredReason,
                  layeredWeatherSource:this.layeredWeatherSource,loading:this.loading,dateLabel:chinaNowDate(),
                  v2FeedbackCount:this.v2Personalization.thermal.length,
                  v2EligibleSceneId:this.currentV2Scene()?.sceneId||'',
                  v2EligibleSceneLabel:this.v2SceneLabel(),
                  onV2Feeling:(r:BodyRegion|'overall',v:ThermalSensation,c:boolean)=>this.recordV2Feeling(r,v,c),
                  onV2UndoFeeling:()=>this.undoV2Feeling(),
                  regionLabel:this.currentRegionLabel(),temperature:this.currentTemperatureText(),
                  rangeLabel:this.currentWeatherRangeText(),mood:this.weatherMoodLabel(),
                  weatherHint:this.currentWeatherHint(),metaLabel:this.currentWeatherMeta(),
                  rainMetric:this.homeRain,humidityMetric:this.homeHumidity,
                  gustMetric:this.homeGust,uvMetric:this.homeUv,
                  surfaceColor:this.weatherHeroColor(),carryLabel:this.carryText(),signalLabel:this.environmentSignalsText(),
                  wardrobeItems:this.wardrobeItems,wardrobeSelections:this.wardrobeSelections,wardrobeMessage:this.wardrobeMessage,
                  outfitDetailsOpen:this.outfitDetailsOpen,alternateOpen:this.alternateOpen,
                  temporaryExcludes:this.temporaryExcludes,showReasons:this.showReasons,
                  candidates:this.candidates,feedbackOptions:this.feedbackChoices(),feedbackOpen:this.feedbackOpen,
                  chosenFeedbackRecommendation:this.chosenFeedbackRecommendation,chosenFeedbackSegment:this.chosenFeedbackSegment,
                  followed:this.followed,feeling:this.feeling,
                  onRefresh:()=>this.refresh(),onOpenDashboard:()=>this.openWeatherDashboard(),
                  onOpenTab:(index:number)=>this.openTab(index),
                  onPlanToday:()=>{this.planMode='today';this.openTab(1);},
                  onToggleDetails:()=>this.animateLocal(()=>{this.outfitDetailsOpen=!this.outfitDetailsOpen;}),
                  onNextWardrobeItem:(slot:WardrobeMatchSlot)=>this.nextWardrobeItem(slot),
                  onToggleAlternative:()=>this.animateLocal(()=>{this.alternateOpen=!this.alternateOpen;}),
                  onTryAlternative:(id:string)=>this.tryAlternative(id),onClearAlternative:()=>this.clearAlternative(),
                  onToggleReasons:()=>this.animateLocal(()=>{this.showReasons=!this.showReasons;}),
                  onApplyCalibration:(c:CalibrationCandidate)=>this.applyCalibration(c),
                  onDismissCalibration:()=>this.candidates=[],
                  onToggleFeedback:()=>this.animateLocal(()=>{this.feedbackOpen=!this.feedbackOpen;}),
                  onChooseFeedback:(recommendationId:string,segmentId:string)=>{
                    this.chosenFeedbackRecommendation=recommendationId;this.chosenFeedbackSegment=segmentId;
                  },
                  onFollowed:(value:'yes'|'partly'|'no')=>this.followed=value,
                  onFeeling:(value:'cold'|'comfortable'|'hot')=>this.feeling=value,
                  onRecordFeedback:()=>this.recordFeedback()
                })
              }.padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:18,bottom:34}).width('100%')
            }.edgeEffect(EdgeEffect.Spring).scrollBar(BarState.Off).width('100%').height('100%')

            Scroll() {
              Column({space:UI_SECTION_GAP}) {
                this.noticeBar()
                ScheduleOverview({
                  planMode:this.planMode,segments:this.currentPlanList(),blocks:this.rhythmBlocks(),
                  startTime:this.rhythmStart(),endTime:this.rhythmEnd(),
                  timeZoneHint:'活动采用北京时间（UTC+8） · 当前 '+chinaClockHHmm(),
                  onModeChange:(mode:string)=>this.animateLocal(()=>{this.planMode=mode;}),
                  onEdit:(index:number)=>this.openEditor(index),onRemove:(index:number)=>this.removeSegment(index),
                  onSave:()=>this.savePlan(),
                  onAddQuick:(e:QuickEnvironment,a:QuickActivity,c:QuickClimate)=>this.addQuickV2Activity(e,a,c)
                })
              }.padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:18,bottom:34}).width('100%')
            }.edgeEffect(EdgeEffect.Spring).scrollBar(BarState.Off).width('100%').height('100%')

            Scroll() {
              Column({space:UI_SECTION_GAP}) {
                this.noticeBar()
                WardrobePage({mode:this.mode,comparisonCount:this.v2Personalization.garments.length,
                  onItemsChanged:(items:WardrobeItem[])=>{
                    this.wardrobeItems=items;this.refreshLayeredPlan();
                  },
                  onComparisonRecord:(c:GarmentComparison)=>this.recordV2Comparison(c),
                  onComparisonUndo:()=>this.undoV2Comparison()})
              }.padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:18,bottom:34}).width('100%')
            }.edgeEffect(EdgeEffect.Spring).scrollBar(BarState.Off).width('100%').height('100%')

            Scroll() {
              Column({space:UI_SECTION_GAP}) {
                this.noticeBar()
                if(this.state.profile) {
                  ProfileOverview({
                    state:this.state,regionLabel:this.currentRegionLabel(),locationBusy:this.locationBusy,mode:this.mode,
                    onOpenRegion:()=>this.openRegionPicker(),onLocate:()=>this.detectRegion(),
                    onThermalChange:(v:'coldSensitive'|'neutral'|'heatSensitive')=>this.updateProfile(this.state.profile!.cityId,v,this.state.profile!.carryPreference,this.state.profile!.excludedCategories),
                    onCarryChange:(v:'minimal'|'normal')=>this.updateProfile(this.state.profile!.cityId,this.state.profile!.thermalPreference,v,this.state.profile!.excludedCategories),
                    onToggleExclude:(id:string)=>this.changeExcluded(id),
                    onRemoveCalibration:(key:string)=>this.removeCalibration(key),
                    onChangeMode:(next:string)=>this.changeMode(next),onClearAll:()=>this.clearEverything()
                  })
                }
              }.padding({left:UI_PAGE_PADDING,right:UI_PAGE_PADDING,top:18,bottom:34}).width('100%')
            }.edgeEffect(EdgeEffect.Spring).scrollBar(BarState.Off).width('100%').height('100%')
          }
          .layoutWeight(1)
          .index(this.tab)
          .indicator(false)
          .loop(false)
          .duration(UI_MOTION_PAGE)
          .onChange((index:number)=>this.onPageChanged(index))

          BottomNav({selected:this.tab,onChange:(index:number)=>this.openTab(index)})
        }.width('100%').height('100%')
      }
    }.width('100%').height('100%')
      .linearGradient({angle:0,colors:[[UI_COLOR_BG,0.0],['#F8F7F2',1.0]]})
  }

  build() {
    Navigation(this.navStack) {
      this.rootContent()
    }
    .mode(NavigationMode.Stack)
    .hideTitleBar(true)
    .navDestination(this.destination)
    .width('100%').height('100%')
  }
}
