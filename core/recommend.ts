import { RecommendRequest, Recommendation, Segment, HourlyWeather, Outfit, Reason, Warning, Conflict, TimelineItem, WeatherEnvelope } from './models';
import { RULE_VERSION, SCHEMA_VERSION, TEMPLATES, garment, RAIN_PROBABILITY, STRONG_RAIN_MM, WIND_SPEED_MS, CYCLING_WIND_MS } from './config';
import { validateSegments, validateWeather, toChinaDate } from './validation';

type Need = { segment: Segment; low: number | null; high: number | null;
  demandLow: number | null; demandHigh: number | null;
  wind: boolean; rain: boolean; strongRain: boolean; cyclingRain: boolean;
  windUnknown: boolean; rainUnknown: boolean; unknownIndoor: boolean; sceneKey: string };
type Candidate = { outfit: Outfit; id: string; min: number; max: number;
  outerId: string; gap: number; protection: number; actions: number; carry: number };
function clamp(x:number):number {return Math.max(0,Math.min(4,x));}
export function temperatureBand(t:number): number {
  return t >= 25 ? 0 : t >= 19 ? 1 : t >= 12 ? 2 : t >= 5 ? 3 : 4;
}
export function weatherDataStatus(w:WeatherEnvelope, now:string, requiredStart?:number, requiredEnd?:number): 'fresh'|'recentCache'|'expired'|'unavailable' {
  if (!validateWeather(w)) return 'unavailable';
  const age = (Date.parse(now)-Date.parse(w.fetchedAt))/60000;
  if (!Number.isFinite(age)||age < -5||age > 180) return 'expired';
  if(requiredStart!==undefined && requiredEnd!==undefined && (Date.parse(w.coverageStart)>requiredStart || Date.parse(w.coverageEnd)<requiredEnd)) return 'expired';
  return age <= 60 ? 'fresh' : 'recentCache';
}
function overlappingHours(weather:HourlyWeather[], a:number,b:number):HourlyWeather[] {
  const out:HourlyWeather[]=[];
  for(let i=0;i<weather.length;i++) {
    const t=Date.parse(weather[i].time);
    if(t < b && t+3600000 > a) out.push(weather[i]);
  }
  return out;
}
function sceneKey(s:Segment, band:number):string {
  return s.environment+'|'+s.transport+'|'+s.activity+'|'+s.indoorClimate+'|'+band;
}
function sceneDelta(req:RecommendRequest,key:string):number {
  for(let i=0;i<req.sceneAdjustments.length;i++) {
    const a=req.sceneAdjustments[i];
    if(a.sceneKey===key && a.profileRevision===req.profile.revision && a.ruleVersion===RULE_VERSION) return a.delta;
  }
  return 0;
}
function addReason(reasons:Reason[], code:string,text:string,ids:string[],evidence:{[key:string]:string|number|boolean}):void {
  if(!reasons.some(r=>r.code===code)) reasons.push({code,text,segmentIds:ids,evidence});
}
function warn(warnings:Warning[], code:string,text:string):void {
  if(!warnings.some(w=>w.code===code)) warnings.push({code,text});
}
function analyze(req:RecommendRequest,s:Segment,warnings:Warning[]):Need {
  const a=Math.max(Date.parse(req.context.now),Date.parse(s.start));
  const b=Date.parse(s.end);
  const hw=overlappingHours(req.weather.hourly,a,b);
  const temps:number[]=[];
  let wind=false,rain=false,strongRain=false,windUnknown=false,rainUnknown=false;
  const outdoor = s.environment!=='indoor' && (s.environment==='outdoor'||s.outdoorMinutes>0);
  if(outdoor) {
    for(let i=0;i<hw.length;i++) {
      const h=hw[i];
      if(h.temperatureC!==null) temps.push(h.temperatureC);
      if(h.windSpeedMs===null) windUnknown=true;
      else if(h.windSpeedMs >= (s.transport==='cycle'?CYCLING_WIND_MS:WIND_SPEED_MS)) wind=true;
      if(h.precipitationProbability===null && h.precipitationMm===null) rainUnknown=true;
      if((h.precipitationProbability!==null && h.precipitationProbability>=RAIN_PROBABILITY) || (h.precipitationMm!==null && h.precipitationMm>0)) rain=true;
      if(h.precipitationMm!==null && h.precipitationMm>=STRONG_RAIN_MM) strongRain=true;
    }
  }
  const missingTemp=outdoor && (hw.length===0||temps.length!==hw.length);
  const indoorBase=s.indoorClimate==='warm'?0:s.indoorClimate==='cool'?2:1;
  const unknownIndoor=s.environment!=='outdoor' && s.indoorClimate==='unknown';
  let low:number|null=null,high:number|null=null;
  let dLow:number|null=null,dHigh:number|null=null;
  const personal=req.profile.thermalPreference==='coldSensitive'?1:req.profile.thermalPreference==='heatSensitive'?-1:0;
  const activity=s.activity==='moderate' && s.outdoorMinutes>=20?-1:0;
  if(s.environment==='indoor'||(s.environment==='mixed' && s.outdoorMinutes===0)) {
    const key=sceneKey(s,indoorBase);
    low=indoorBase;high=indoorBase;
    dLow=clamp(indoorBase+personal+sceneDelta(req,key));dHigh=dLow;
  } else if(!missingTemp) {
    const min=Math.min(...temps),max=Math.max(...temps);
    low=temperatureBand(max);high=temperatureBand(min);
    const key=sceneKey(s,high);
    dLow=clamp(low+personal+activity+sceneDelta(req,key));
    dHigh=clamp(high+personal+activity+sceneDelta(req,key));
    if(s.environment==='mixed') {
      // No precise inside/outside exposure times; use conservative union.
      const indoorNeed=clamp(indoorBase+personal+sceneDelta(req,sceneKey(s,indoorBase)));
      dLow=Math.min(dLow,indoorNeed);dHigh=Math.max(dHigh,indoorNeed);
      warn(warnings,'MIXED_EXPOSURE','混合活动未提供准确的室内外切换时间，按整个时段的天气保守估计');
    }
  } else {
    warn(warnings,'MISSING_TEMPERATURE',s.label+'相关时段缺少气温，无法确定所需保暖档位');
  }
  if(outdoor && rainUnknown) warn(warnings,'UNKNOWN_RAIN',s.label+'的降雨信息不完整，无法确认是否需要雨具');
  if(outdoor && windUnknown) warn(warnings,'UNKNOWN_WIND',s.label+'的风速信息不完整，无法确认挡风需求');
  if(unknownIndoor) warn(warnings,'UNKNOWN_INDOOR','室内温度未知，室内穿着仅供参考');
  const band=high===null?indoorBase:high;
  return {segment:s, low,high,demandLow:dLow,demandHigh:dHigh,
    wind,rain,strongRain,cyclingRain:rain && s.transport==='cycle',windUnknown,rainUnknown,unknownIndoor,
    sceneKey:sceneKey(s,band)};
}
function candidateOutfits(exclusions:string[], needs:Need[], goal:string):Candidate[] {
  const ans:Candidate[]=[];
  const needWind=needs.some(n=>n.wind);
  const formal=goal==='smartCasual'||needs.some(n=>n.segment.dressCode==='smartCasual');
  const needRainShell=needs.some(n=>n.strongRain);
  for(let i=0;i<TEMPLATES.length;i++) {
    const t=TEMPLATES[i];
    if(formal && t.base!=='longSleeve') continue;
    const outerVariants=t.outer ? [t.outer,'windproofOuter','rainShellOuter'] : [''];
    for(let j=0;j<outerVariants.length;j++) {
      const outer=outerVariants[j];
      if(t.id==='O6' && outer!=='thickOuter') continue; // do not weaken winter layer
      if(!t.outer && outer) continue;
      const footwearVariants=needRainShell?['rainSuitableShoes']:['closedShoes'];
      for(let z=0;z<footwearVariants.length;z++) {
        const ids=[t.base,t.bottom,footwearVariants[z]];
        if(outer) ids.push(outer);
        if(ids.some(id=>exclusions.includes(id))) continue;
        const outfit:Outfit={templateId:t.id+(outer && outer!==t.outer?'-'+outer:''),
          base:[formal ? {categoryId:'longSleeve',label:'适合稍正式场合的长袖上衣',requiredAttributes:['得体']} : garment(t.base)],outer:outer?[garment(outer)]:[],bottoms:[garment(t.bottom)],footwear:[garment(footwearVariants[z])]};
        let gap=0,actions=0;
        for(let k=0;k<needs.length;k++) {
          const n=needs[k];
          if(n.demandLow!==null && n.demandHigh!==null) {
            gap+=Math.max(0,t.min-n.demandLow)+Math.max(0,n.demandHigh-t.max);
            if(outer && n.demandHigh>=2) actions++;
          }
        }
        const protection=(needWind && outer!=='windproofOuter' && outer!=='rainShellOuter'?1:0)+
          (needRainShell && outer!=='rainShellOuter'?1:0);
        const carry=outer?1:0;
        ans.push({outfit,id:outfit.templateId,min:t.min,max:t.max,outerId:outer,gap,protection,actions,carry});
      }
    }
  }
  ans.sort((a,b)=>a.gap-b.gap||a.protection-b.protection||a.actions-b.actions||
    (goal==='lightCarry'?a.carry-b.carry:0)||a.carry-b.carry||a.id.localeCompare(b.id));
  return ans;
}
function stableId(req:RecommendRequest):string {
  const s=JSON.stringify(req); let hash=2166136261;
  for(let i=0;i<s.length;i++) {hash^=s.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return 'rec-'+req.context.targetDate+'-'+(hash>>>0).toString(16);
}
function empty(req:RecommendRequest,status:'conflict'|'unavailable',dataStatus:Recommendation['dataStatus'],warnings:Warning[],conflicts:Conflict[]):Recommendation {
  return {schemaVersion:SCHEMA_VERSION,id:stableId(req),inputRevision:req.inputRevision,ruleVersion:RULE_VERSION,
    generatedAt:req.context.now,targetDate:req.context.targetDate,cityId:req.context.cityId,sourceMode:req.weather.sourceMode,
    status,dataStatus,weatherFetchedAt:req.weather.fetchedAt,outfit:null,carry:[],timeline:[],reasons:[],warnings,conflicts};
}
export function recommend(req:RecommendRequest):Recommendation {
  const warnings:Warning[]=[],conflicts:Conflict[]=[],reasons:Reason[]=[],timeline:TimelineItem[]=[];
  if(req.schemaVersion!==SCHEMA_VERSION || req.context.timeZone!=='Asia/Shanghai'||req.profile.cityId!==req.context.cityId||req.weather.cityId!==req.context.cityId ||
    !/^\d{4}-\d\d-\d\d$/.test(req.context.targetDate)) {
    conflicts.push({code:'BAD_CONTEXT',text:'城市、日期、时区或数据版本不一致',fields:['context','profile','weather']});
    return empty(req,'conflict','unavailable',warnings,conflicts);
  }
  if(!validateWeather(req.weather)) {
    warn(warnings,'WEATHER_INVALID','天气数据无效，请刷新或检查天气服务');
    return empty(req,'unavailable','unavailable',warnings,conflicts);
  }
  const personal=req.itinerary.mode==='personalized';
  if(personal && (req.itinerary.segments.length===0 || validateSegments(req.context.targetDate,req.itinerary.segments).length>0)) {
    conflicts.push({code:'INVALID_SEGMENTS',text:'活动时段无效，请核对时间及室外时长',fields:['itinerary.segments']});
    return empty(req,'conflict','unavailable',warnings,conflicts);
  }
  const now=Date.parse(req.context.now);
  let effective:Segment[]=[];
  if(personal) effective=req.itinerary.segments.filter(s=>Date.parse(s.end)>now).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  else {
    // General mode is an explicitly labelled reference, not a saved real trip.
    const end=Date.parse(req.context.targetDate+'T23:59:59+08:00')+1000;
    if(now<end) effective=[{id:'general-reference',label:'一般日间参考',start:req.context.now,end:new Date(end).toISOString(),
      environment:'outdoor',outdoorMinutes:0,activity:'light',transport:'none',indoorClimate:'unknown',dressCode:'casual'}];
    warn(warnings,'GENERAL_REFERENCE','未设置实际行程；按剩余天气提供一般参考，未考虑室内温度、活动量与实际暴露');
  }
  if(effective.length===0) {
    warn(warnings,'NO_REMAINING_SEGMENTS','今天已没有待规划的活动，可以查看原方案或添加安排');
    return empty(req,'unavailable','unavailable',warnings,conflicts);
  }
  const minStart=Math.min(...effective.map(s=>Math.max(now,Date.parse(s.start))));
  const maxEnd=Math.max(...effective.map(s=>Date.parse(s.end)));
  // In general mode only the forecast range actually available is the reference interval.
  const dataStatus=weatherDataStatus(req.weather,req.context.now,personal?minStart:undefined,personal?maxEnd:undefined);
  if(dataStatus==='expired'||dataStatus==='unavailable') {
    warn(warnings,'STALE_WEATHER','天气已过期、时间异常或覆盖不足，无法生成新的当天方案');
    return empty(req,'unavailable',dataStatus,warnings,conflicts);
  }
  if(dataStatus==='recentCache') warn(warnings,'RECENT_CACHE','当前使用最近 3 小时内的缓存天气，请尝试刷新');
  const needs:Need[]=[];
  for(let i=0;i<effective.length;i++) needs.push(analyze(req,effective[i],warnings));
  if(!needs.some(n=>n.demandHigh!==null)) {
    warn(warnings,'NO_USABLE_TEMPERATURE','没有足够的气温数据，不能给出确定穿衣方案');
    return empty(req,'unavailable','partial',warnings,conflicts);
  }
  const excluded=req.profile.excludedCategories.concat(req.today.excludedCategories);
  const candidates=candidateOutfits(excluded,needs,req.today.goal);
  if(candidates.length===0) {
    conflicts.push({code:'NO_FEASIBLE_OUTFIT',text:'当前禁穿类别排除了所有可用搭配，请调整排除项',fields:['profile.excludedCategories','today.excludedCategories']});
    return empty(req,'conflict',dataStatus,warnings,conflicts);
  }
  const hasCold=needs.some(n=>n.demandHigh!==null && n.demandHigh>=2);
  const coldCandidate=candidates.find(c=>c.outerId!=='' && c.gap===0);
  if(hasCold && !coldCandidate) {
    conflicts.push({code:'OUTER_REQUIRED',text:'有时段需要较强保暖，但当前排除项或模板无法提供适用外层',fields:['today.excludedCategories','profile.excludedCategories']});
    return empty(req,'conflict',dataStatus,warnings,conflicts);
  }
  const winner=candidates[0];
  const anyWind=needs.some(n=>n.wind);const anyRain=needs.some(n=>n.rain);
  const carry=[];
  if(anyRain) {
    const cycling=needs.some(n=>n.cyclingRain);
    const rainGear=garment(cycling?'cyclingRainGear':'umbrella');
    if(!excluded.includes(rainGear.categoryId)) carry.push(rainGear);
    else warn(warnings,'RAIN_GEAR_EXCLUDED','预计有雨，但你排除了推荐雨具，请自行考虑安全的防雨方式');
  }
  const low=needs.filter(n=>n.demandLow!==null).map(n=>n.demandLow as number);
  const high=needs.filter(n=>n.demandHigh!==null).map(n=>n.demandHigh as number);
  if(low.length && high.length && Math.max(...high)-Math.min(...low)>=2) addReason(reasons,'TEMP_RANGE','相关时段温差明显，推荐能增减外层的搭配',needs.map(n=>n.segment.id),{minNeed:Math.min(...low),maxNeed:Math.max(...high)});
  if(req.profile.thermalPreference==='coldSensitive') addReason(reasons,'COLD_PREFERENCE','已考虑你比较怕冷的偏好',[],{preference:'coldSensitive'});
  if(req.profile.thermalPreference==='heatSensitive') addReason(reasons,'HEAT_PREFERENCE','已考虑你比较怕热的偏好',[],{preference:'heatSensitive'});
  if(anyWind) addReason(reasons,'WIND_CYCLING',needs.some(n=>n.segment.transport==='cycle'&&n.wind)?'骑行时段有风，优先考虑挡风属性':'部分户外时段有风，优先考虑挡风属性',needs.filter(n=>n.wind).map(n=>n.segment.id),{wind:true});
  if(anyRain) addReason(reasons,'RAIN_WINDOW','你实际外出的时段可能降雨，建议准备适用雨具',needs.filter(n=>n.rain).map(n=>n.segment.id),{rain:true});
  if(needs.some(n=>n.unknownIndoor)) addReason(reasons,'UNKNOWN_INDOOR','室内温度未知，建议根据实际冷热调整',needs.filter(n=>n.unknownIndoor).map(n=>n.segment.id),{unknown:true});
  if(req.sceneAdjustments.some(a=>a.profileRevision===req.profile.revision && a.ruleVersion===RULE_VERSION && needs.some(n=>n.sceneKey===a.sceneKey))) {
    addReason(reasons,'CONFIRMED_FEEDBACK','已根据你确认过的相似场景反馈调整保暖建议',[],{confirmed:true});
  }
  if(personal) {
    for(let i=0;i<needs.length;i++) {
      const n=needs[i];const actions:string[]=[];const reasonsForSegment:string[]=[];
      if(n.demandHigh===null) { actions.push('查看天气缺失提示');reasonsForSegment.push('MISSING_TEMPERATURE'); }
      else if(winner.outerId && n.demandHigh>=2) actions.push('穿上外套');
      else if(winner.outerId) actions.push('可脱下外套');
      else actions.push('保持当前穿着');
      if(n.rain) {actions.push(n.cyclingRain?'准备适用的骑行防雨装备，骑行时勿撑伞':'随身携带雨具');reasonsForSegment.push('RAIN_WINDOW');}
      if(n.wind) reasonsForSegment.push('WIND_CYCLING');
      timeline.push({segmentId:n.segment.id,start:n.segment.start,end:n.segment.end,actions,
        note:n.demandHigh===null?'此时段气温缺失，穿衣厚度待确认':n.segment.label+'：'+(n.unknownIndoor?'室内温度未知':'已结合该时段天气'),reasonCodes:reasonsForSegment});
    }
  }
  if(winner.gap>0) warn(warnings,'COMFORT_GAP','现有组合无法兼顾所有时段，部分时段可能偏冷或偏热');
  if(winner.protection>0) warn(warnings,'PROTECTION_GAP','现有衣物组合缺少部分挡风或防雨属性，请根据实际衣物选择');
  if(needs.some(n=>n.demandHigh===null)) warn(warnings,'PARTIAL_SEGMENT','部分时段气温未知，当前建议仅适用于有数据的时段');
  const partial=warnings.some(w=>['MISSING_TEMPERATURE','UNKNOWN_INDOOR','UNKNOWN_RAIN','UNKNOWN_WIND','MIXED_EXPOSURE','PARTIAL_SEGMENT'].includes(w.code));
  const limited=!personal||partial||winner.gap>0||winner.protection>0;
  return { schemaVersion:SCHEMA_VERSION,id:stableId(req),inputRevision:req.inputRevision,ruleVersion:RULE_VERSION,
    generatedAt:req.context.now,targetDate:req.context.targetDate,cityId:req.context.cityId,sourceMode:req.weather.sourceMode,
    status:limited?'limited':'ok',dataStatus:partial?'partial':dataStatus,weatherFetchedAt:req.weather.fetchedAt,
    outfit:winner.outfit,carry,timeline,reasons,warnings,conflicts };
}
