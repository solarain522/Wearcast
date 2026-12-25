import {RecommendRequest, HourlyWeather, Segment} from './models';
import {prepareWardrobeForV2} from './wardrobe-v2';
import {excludedByCategory} from './wardrobe-match';
import {findGarmentSubtype} from './garment-catalog';
import {GarmentCalibrationProfile, LegacyWardrobeItem, PlanRequest, PlanScene, PlannerPreference, ThermalCalibration} from './layered-types';

export interface LayeredAdapterResult {
  request: PlanRequest | null;
  warnings: string[];
}
export interface LayeredAdapterOptions {
  indoorTemperatureC?: {[segmentId:string]:number};
  carryCapacityUnits?: number;
  actionCost?: number;
  garmentCalibration?: GarmentCalibrationProfile;
  thermalCalibration?: ThermalCalibration;
}
export const NORMAL_CARRY_CAPACITY=5;
export const LIGHT_CARRY_TARGET=2.2;
function hourAt(instant:number,weather:HourlyWeather[]):HourlyWeather | null {
  for(const h of weather) {
    const t=Date.parse(h.time);
    if(t<=instant && instant<t+3600000) return h;
  }
  return null;
}
function validOptional(value:number|null|undefined,lo:number,hi:number):number|undefined {
  return value!==null&&value!==undefined&&Number.isFinite(value)&&value>=lo&&value<=hi?
    value:undefined;
}
export function outdoorTemperature(h:HourlyWeather):number|null {
  return validOptional(h.temperatureC,-90,65)??validOptional(h.apparentTemperatureC,-100,70)??null;
}
export function usesOutdoorWeather(segment:Segment):boolean {
  return segment.environment==='outdoor'||(segment.environment==='mixed'&&segment.outdoorMinutes!==0);
}
function solarLevel(h:HourlyWeather|null):PlanScene['solarExposure']|undefined {
  if(h===null) return undefined;
  if(h.isDay===false) return 'shade';
  // Neither UV index nor cloud cover directly measure absorbed heat.
  // Only generate a modest, qualitative proxy when daylight is explicit.
  if(h.isDay!==true) return undefined;
  const clouds=validOptional(h.cloudCoverPct,0,100);
  if(clouds!==undefined) return clouds<=25?'direct':clouds<=65?'partial':'shade';
  const uv=validOptional(h.uvIndex,0,25);
  return uv===undefined?undefined:uv>=5?'direct':uv>=2?'partial':'shade';
}
function isSnowCode(code:number|null|undefined):boolean {
  return code!==undefined&&code!==null&&((code>=71&&code<=77)||code===85||code===86);
}
function outdoorWeatherFields(h:HourlyWeather|null):Partial<PlanScene> {
  if(h===null) return {};
  const airTemp=validOptional(h.temperatureC,-90,65);
  const apparent=validOptional(h.apparentTemperatureC,-100,70);
  return {
    temperatureC:outdoorTemperature(h),
    temperatureSource:airTemp!==undefined?'air':apparent!==undefined?'apparentFallback':undefined,
    windSpeedMs:validOptional(h.windSpeedMs,0,100)??null,
    windGustMs:validOptional(h.windGustMs,0,120),
    precipitationProbability:validOptional(h.precipitationProbability,0,1)??null,
    precipitationMm:validOptional(h.precipitationMm,0,150),
    rainMm:validOptional(h.rainMm,0,150),showersMm:validOptional(h.showersMm,0,150),
    snowfallCm:validOptional(h.snowfallCm,0,100),
    snowRisk:isSnowCode(h.weatherCode),
    relativeHumidityPct:validOptional(h.relativeHumidityPct,0,100),
    uvIndex:validOptional(h.uvIndex,0,25),isDay:h.isDay??undefined,
    cloudCoverPct:validOptional(h.cloudCoverPct,0,100),
    apparentTemperatureC:apparent,
    solarExposure:solarLevel(h)
  };
}
/** Preserve the full weather envelope, but weight mixed activity by duration.
 * No start time is guessed for the indoor/outdoor switch. */
export function adaptV1ToLayered(req:RecommendRequest,wardrobe:LegacyWardrobeItem[],
  options:LayeredAdapterOptions={}):LayeredAdapterResult {
  const warnings:string[]=[];
  if(req.itinerary.mode!=='personalized' || req.itinerary.segments.length===0) {
    return {request:null,warnings:['全天分层规划需要明确的个人行程，通用天气参考不足以确定穿脱时间']};
  }
  const now=Date.parse(req.context.now);
  const fetched=Date.parse(req.weather.fetchedAt);
  if(!Number.isFinite(now)||!Number.isFinite(fetched)||now-fetched>180*60000||fetched-now>5*60000)
    return {request:null,warnings:['天气数据已过期或时间无效，请先刷新天气']};
  if(now-fetched>60*60000) warnings.push('天气来自最近缓存，建议联网刷新');
  const scenes:PlanScene[]=[];
  const active=req.itinerary.segments.filter(s=>Date.parse(s.end)>now).slice()
    .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  for(const s of active) {
    const start=Math.max(now,Date.parse(s.start)),end=Date.parse(s.end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)
      return {request:null,warnings:['无效的行程时间']};
    const durationMinutes=(end-Date.parse(s.start))/60000;
    const known=s.indoorClimate==='neutral'?22:s.indoorClimate==='cool'?18:s.indoorClimate==='warm'?26:null;
    const temperatureC=options.indoorTemperatureC?.[s.id]??known;
    if(s.environment==='mixed'&&(!Number.isInteger(s.outdoorMinutes)||s.outdoorMinutes<0||s.outdoorMinutes>durationMinutes))
      return {request:null,warnings:[s.label+'的室外分钟数超出活动时长']};
    if(!usesOutdoorWeather(s)) {
      if(temperatureC===null) warnings.push(s.label+'室温未知，模型将使用临时值，需要确认');
      scenes.push({id:s.id,label:s.label,start:new Date(start).toISOString(),end:new Date(end).toISOString(),
        environment:'indoor',temperatureC,windSpeedMs:null,precipitationProbability:null,
        activity:s.activity,changeOpportunity:'public',dressCode:s.dressCode});
    } else {
      const mixed=s.environment==='mixed'&&s.outdoorMinutes<durationMinutes?
        {segmentId:s.id,outdoorMinutes:s.outdoorMinutes,durationMinutes,indoorTemperatureC:temperatureC??22}:undefined;
      if(mixed) {
        warnings.push(s.label+'为混合室内外活动，按原时长比例估算，室外风险按全段逐小时检查，不推断切换时刻');
        if(temperatureC===null) warnings.push(s.label+'室温未知，室内暂按 22℃ 估算');
      } else if(s.environment==='mixed') {
        warnings.push('混合室内外活动的室外分钟数等于活动时长，按整个时段的室外天气保守估计；室内可能偏热');
      }
      // Split by actual hourly forecast, and forbid changes *within* one
      // continuous outdoor segment. Change opportunities are at segment edges.
      let current=start,index=0;
      while(current<end) {
        const next=Math.min(end,(Math.floor(current/3600000)+1)*3600000);
        const h=hourAt(current,req.weather.hourly);
        if(!h||outdoorTemperature(h)===null)
          return {request:null,warnings:[s.label+'缺少逐小时气温和体感温度，请刷新天气后重新规划']};
        const weather=outdoorWeatherFields(h);
        if(weather.temperatureSource==='apparentFallback') warnings.push(s.label+'气温缺失，使用逐小时体感温度代替；避免重复计算风寒');
        scenes.push({id:s.id+'@'+index,label:s.label,start:new Date(current).toISOString(),
          end:new Date(next).toISOString(),environment:'outdoor',transport:s.transport,mixed,
          temperatureC:weather.temperatureC??null,windSpeedMs:weather.windSpeedMs??null,
          precipitationProbability:weather.precipitationProbability??null,
          activity:s.activity,changeOpportunity:index===0?'public':'none',dressCode:s.dressCode,
          temperatureSource:weather.temperatureSource,
          relativeHumidityPct:weather.relativeHumidityPct,
          windGustMs:weather.windGustMs,precipitationMm:weather.precipitationMm,
          rainMm:weather.rainMm,showersMm:weather.showersMm,
          snowfallCm:weather.snowfallCm,snowRisk:weather.snowRisk,
          uvIndex:weather.uvIndex,isDay:weather.isDay,cloudCoverPct:weather.cloudCoverPct,
          apparentTemperatureC:weather.apparentTemperatureC,solarExposure:weather.solarExposure});
        current=next;index++;
      }
    }
  }
  if(scenes.length===0) return {request:null,warnings:['当天已经没有剩余行程']};
  const preference:PlannerPreference={
    thermalBias:req.profile.thermalPreference,
    carryCapacityUnits:options.carryCapacityUnits??NORMAL_CARRY_CAPACITY,
    preferredCarryUnits:req.profile.carryPreference==='minimal'?LIGHT_CARRY_TARGET:undefined,
    actionCost:options.actionCost??0.3,
    calibration:options.thermalCalibration
  };
  const inventory=prepareWardrobeForV2(wardrobe);
  const blocked=new Set([...(req.profile.excludedCategories??[]),...(req.today?.excludedCategories??[])]);
  const excludedIds=inventory.records.filter(item=>excludedByCategory(item,blocked)).map(item=>item.id);
  // Umbrellas are carried, never worn or assigned thermal/proof properties.
  const umbrellaBulk=findGarmentSubtype('umbrella','accessory')!.bulk;
  const umbrellas=inventory.records.filter(g=>g.category==='accessory'&&g.subtypeId==='umbrella'&&g.status==='ready')
    .map(g=>({id:g.id,carryUnits:g.carryUnits??g.bulk??umbrellaBulk}))
    .sort((a,b)=>a.carryUnits-b.carryUnits||a.id.localeCompare(b.id));
  warnings.push(...inventory.warnings);
  warnings.push('背包容量及室内温度可能基于默认估计，建议用户确认');
  return {request:{schemaVersion:2,garments:inventory.garments,scenes,preference,
    umbrella:umbrellas[0],excludeUmbrella:blocked.has('umbrella'),excludeCyclingGear:blocked.has('cyclingRainGear'),
    excludedIds,garmentCalibration:options.garmentCalibration},warnings};
}
