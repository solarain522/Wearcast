import {RecommendRequest, HourlyWeather} from './models';
import {upgradeWardrobe} from './layering';
import {GarmentCalibrationProfile, LegacyWardrobeItem, PlanRequest, PlanScene, PlannerPreference} from './layered-types';

export interface LayeredAdapterResult {
  request: PlanRequest | null;
  warnings: string[];
}
export interface LayeredAdapterOptions {
  indoorTemperatureC?: {[segmentId:string]:number};
  carryCapacityUnits?: number;
  actionCost?: number;
  garmentCalibration?: GarmentCalibrationProfile;
}
function hourAt(instant:number,weather:HourlyWeather[]):HourlyWeather | null {
  for(const h of weather) {
    const t=Date.parse(h.time);
    if(t<=instant && instant<t+3600000) return h;
  }
  return null;
}
/** Bridges existing v1 data into the separate V2 algorithm.
 *  Mixed indoor/outdoor segments are deliberately rejected: outdoorMinutes
 *  does NOT reveal when indoor/outdoor transitions occur. The UI must ask.
 */
export function adaptV1ToLayered(req:RecommendRequest,wardrobe:LegacyWardrobeItem[],
  options:LayeredAdapterOptions={}):LayeredAdapterResult {
  const warnings:string[]=[];
  if(req.itinerary.mode!=='personalized' || req.itinerary.segments.length===0) {
    return {request:null,warnings:['全天分层规划需要明确的个人行程，通用天气参考不足以确定穿脱时间']};
  }
  if(req.itinerary.segments.some(s=>s.environment==='mixed')) {
    return {request:null,warnings:['混合室内外行程缺少准确切换时间，请拆成独立的室内和室外时段']};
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
    if(s.environment==='indoor') {
      const configured=options.indoorTemperatureC?.[s.id];
      const known=s.indoorClimate==='neutral'?22:s.indoorClimate==='cool'?18:s.indoorClimate==='warm'?26:null;
      const temperatureC=configured!==undefined?configured:known;
      if(temperatureC===null) warnings.push(s.label+'室温未知，模型将使用临时值，需要确认');
      scenes.push({id:s.id,label:s.label,start:new Date(start).toISOString(),end:new Date(end).toISOString(),
        environment:'indoor',temperatureC,windSpeedMs:null,precipitationProbability:null,
        activity:s.activity,changeOpportunity:'public',dressCode:s.dressCode});
    } else {
      // Split by actual hourly forecast, and forbid changes *within* one
      // continuous outdoor segment. Change opportunities are at segment edges.
      let current=start,index=0;
      while(current<end) {
        const next=Math.min(end,(Math.floor(current/3600000)+1)*3600000);
        const h=hourAt(current,req.weather.hourly);
        if(h===null) warnings.push(s.label+'部分时段缺少逐小时天气');
        scenes.push({id:s.id+'@'+index,label:s.label,start:new Date(current).toISOString(),
          end:new Date(next).toISOString(),environment:'outdoor',
          temperatureC:h?.temperatureC??null,windSpeedMs:h?.windSpeedMs??null,
          precipitationProbability:h?.precipitationProbability??null,
          activity:s.activity,changeOpportunity:index===0?'public':'none',dressCode:s.dressCode});
        current=next;index++;
      }
    }
  }
  if(scenes.length===0) return {request:null,warnings:['当天已经没有剩余行程']};
  const preference:PlannerPreference={
    thermalBias:req.profile.thermalPreference,
    carryCapacityUnits:options.carryCapacityUnits??(req.profile.carryPreference==='minimal'?2.2:5),
    actionCost:options.actionCost??0.3
  };
  warnings.push('背包容量及室内温度可能基于默认估计，建议用户确认');
  return {request:{schemaVersion:2,garments:upgradeWardrobe(wardrobe),scenes,preference,
    excludedIds:[],garmentCalibration:options.garmentCalibration},warnings};
}
