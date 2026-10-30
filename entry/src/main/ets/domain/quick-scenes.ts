/** One-tap day input. Windows are weather-derived; choices describe possible
 * states within a window, NOT an invented minute-by-minute itinerary. */
import { HourlyWeather, Profile, WeatherEnvelope, QuickBlock, QuickStatus } from './models';
import { LegacyWardrobeItem, PlanRequest, PlanScene, LayerGarment, LayeredOutfitPlan, ThermalCalibration } from './layered-types';
import { upgradeWardrobe, validOutfit } from './layering';
import { assessComfort } from './comfort';
import { asChinaTimestamp } from './validation';

export interface QuickPlanResult { request: PlanRequest | null; warnings: string[] }
function hh(n: number): string { return (n < 10 ? '0' : '') + n + ':00'; }
function weatherAtHour(weather: WeatherEnvelope | null, date: string, h: number): HourlyWeather | null {
  if (!weather) return null;
  const at = Date.parse(asChinaTimestamp(date, hh(h)));
  for (const value of weather.hourly) {
    const time = Date.parse(value.time);
    if (time <= at && at < time + 3600000) return value;
  }
  return null;
}
function weatherBounds(weather: WeatherEnvelope | null, date: string, start: number, end: number): {
  low: number | null; high: number | null
} {
  const temps: number[] = [];
  for (let h = start; h < end; h++) {
    const t = weatherAtHour(weather, date, h)?.temperatureC;
    if (t !== null && t !== undefined && Number.isFinite(t)) temps.push(t);
  }
  return {low: temps.length ? Math.min(...temps) : null, high: temps.length ? Math.max(...temps) : null};
}
/** 07:00–23:00, at most four hours per window; split earlier on a >=4°C
 * forecast variation after at least two hours. Missing data keeps fixed windows. */
export function makeQuickBlocks(date: string, weather: WeatherEnvelope | null): QuickBlock[] {
  const blocks: QuickBlock[] = [];
  let start = 7;
  for (let hour = 8; hour <= 23; hour++) {
    const bounds = weatherBounds(weather, date, start, hour + (hour < 23 ? 1 : 0));
    const delta = bounds.low === null || bounds.high === null ? 0 : bounds.high - bounds.low;
    if (hour === 23 || hour - start >= 4 || (hour - start >= 2 && delta >= 4)) {
      const finished = weatherBounds(weather, date, start, hour);
      blocks.push({id:'quick-' + hh(start),startHHmm:hh(start),endHHmm:hh(hour),
        minTempC:finished.low,maxTempC:finished.high,statuses:[]});
      start = hour;
    }
  }
  return blocks;
}
export function toggleQuickStatus(block: QuickBlock, status: QuickStatus): QuickBlock {
  const statuses = block.statuses.includes(status) ? block.statuses.filter(s => s !== status) :
    block.statuses.concat(status);
  // Opposing single-choice details are exclusive. Indoor and outdoor deliberately co-exist.
  const compatible = status === 'coolIndoor' ? statuses.filter(s => s !== 'warmIndoor') :
    status === 'warmIndoor' ? statuses.filter(s => s !== 'coolIndoor') :
    status === 'noChange' ? statuses.filter(s => s !== 'privateChange') :
    status === 'privateChange' ? statuses.filter(s => s !== 'noChange') : statuses;
  return {...block,statuses:compatible};
}
export function buildQuickPlanRequest(date: string, now: string, blocks: QuickBlock[],
  weather: WeatherEnvelope, profile: Profile, wardrobe: LegacyWardrobeItem[],
  excludes: string[] = [],carryUnits?: number,actionCost?: number,calibration?: ThermalCalibration): QuickPlanResult {
  const warnings: string[] = [];
  const ageMinutes=(Date.parse(now)-Date.parse(weather.fetchedAt))/60000;
  if(weather.timeZone!=='Asia/Shanghai' || !Number.isFinite(ageMinutes) ||
    ageMinutes < -5 || ageMinutes > 180 || weather.sourceMode!=='live' && weather.sourceMode!=='demo')
    return {request:null,warnings:['天气来源、时区或时效不可靠，请刷新后重新计算分层穿搭']};
  if(ageMinutes>60)warnings.push('使用最近缓存的天气，请联网更新以减小穿搭偏差');
  if (!blocks.length || !blocks.some(b => b.statuses.length))
    return {request:null,warnings:['未选择时段状态，继续使用一般天气参考或精细安排']};
  const scenes: PlanScene[] = [];
  const nowMs = Date.parse(now);
  const hourly = weather.hourly;
  let unknownCount = 0;
  for (const block of blocks) {
    const start = Math.max(Date.parse(asChinaTimestamp(date, block.startHHmm)),nowMs);
    const end = Date.parse(asChinaTimestamp(date, block.endHHmm));
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) continue;
    const flags = block.statuses;
    const anyOutdoor = flags.includes('outdoor') || flags.includes('walk') || flags.includes('cycle') ||
      flags.includes('active') && !flags.includes('indoor');
    // Conservative outdoor representative state when precise switching is unknown.
    const outdoor = anyOutdoor || !flags.includes('indoor');
    if (!flags.length) unknownCount++;
    if (outdoor && flags.includes('indoor'))
      warnings.push(block.startHHmm + '–' + block.endHHmm + ' 同时选择室内外：按室外暴露估算；室内穿脱时刻待确认');
    const matched = hourly.filter(h => {
      const at = Date.parse(h.time);
      return at < end && at + 3600000 > start;
    });
    const observed = matched.map(h => h.temperatureC).filter((t): t is number => t !== null);
    const wind = matched.map(h => h.windSpeedMs).filter((v): v is number => v !== null);
    const rain = matched.map(h => h.precipitationProbability).filter((v): v is number => v !== null);
    const unknownWeather = matched.length === 0 || observed.length < matched.length;
    let temperature: number | null = null;
    if (outdoor) {
      // Use the colder observed value as a conservative representative for the whole block.
      temperature = observed.length && !unknownWeather ? Math.min(...observed) : null;
    } else {
      temperature = flags.includes('coolIndoor') ? 18 : flags.includes('warmIndoor') ? 26 : 22;
      if (!flags.includes('coolIndoor') && !flags.includes('warmIndoor'))
        warnings.push(block.startHHmm + '–' + block.endHHmm + ' 室温未确认，暂按 22℃ 估计');
    }
    scenes.push({id:block.id,label:block.startHHmm + '–' + block.endHHmm,
      start:new Date(start).toISOString(),end:new Date(end).toISOString(),
      environment:outdoor?'outdoor':'indoor',temperatureC:temperature,
      windSpeedMs:outdoor && wind.length === matched.length && matched.length ? Math.max(...wind) : null,
      precipitationProbability:outdoor && rain.length === matched.length && matched.length ? Math.max(...rain) : null,
      activity:flags.includes('cycle') || flags.includes('active') ? 'moderate' :
        flags.includes('sit') && !flags.includes('walk') ? 'sedentary' : 'light',
      dressCode:flags.includes('formal')?'smartCasual':'casual',
      changeOpportunity:flags.includes('noChange')?'none':flags.includes('privateChange')?'private':'public'});
  }
  if (!scenes.length) return {request:null,warnings:['今天 07:00–23:00 的时段已结束']};
  if (unknownCount) warnings.push(unknownCount + ' 个时段尚未选择状态，暂按室外暴露估算，请补充确认');
  warnings.push('快速模式不推断各时段内部的室内外切换点；穿脱建议只在时段边界给出');
  return {request:{schemaVersion:2,garments:upgradeWardrobe(wardrobe),scenes,
    preference:{thermalBias:profile.thermalPreference,
      carryCapacityUnits:carryUnits===undefined?(profile.carryPreference==='minimal'?2.2:5):carryUnits,
      actionCost:actionCost===undefined?0.3:actionCost,calibration},
    excludedIds:excludes},warnings};
}

export interface ConditionalIndoorTip {
  blockId: string;
  removeIds: string[];
  indoorTemperatureC: number;
  beforeDiscomfort: number;
  afterDiscomfort: number;
}

/** Optional event-triggered guidance for a mixed block: user controls when
 * "enter indoors" happens. Never manufactures an exact transition timestamp. */
export function suggestIndoorAdjustments(request: PlanRequest, plan: LayeredOutfitPlan,
  blocks: QuickBlock[]): ConditionalIndoorTip[] {
  const out: ConditionalIndoorTip[] = [];
  if (plan.status === 'unavailable') return out;
  const byId = new Map(request.garments.map(g => [g.id,g]));
  for (const block of blocks) {
    const flags = block.statuses;
    if (!flags.includes('indoor') || !flags.some(s =>
      s === 'outdoor' || s === 'walk' || s === 'cycle') || flags.includes('noChange')) continue;
    const t = plan.timeline.find(x => x.sceneId === block.id);
    const source = request.scenes.find(x => x.id === block.id);
    if (!t || !source || source.environment !== 'outdoor') continue;
    const indoorTemperatureC = flags.includes('coolIndoor') ? 18 : flags.includes('warmIndoor') ? 26 : 22;
    const scene: PlanScene = {...source,environment:'indoor',temperatureC:indoorTemperatureC,
      windSpeedMs:null,precipitationProbability:null,activity:flags.includes('sit')?'sedentary':'light'};
    const worn = t.wornIds.map(id => byId.get(id)).filter((g):g is LayerGarment => g !== undefined);
    const alreadyCarried = t.carriedIds.map(id => byId.get(id)).filter((g):g is LayerGarment => g !== undefined)
      .reduce((sum,g) => sum + g.carryUnits,0);
    const easy = worn.filter(g => g.changePrivacy === 'easy').slice(0,8);
    if (!easy.length) continue;
    const before = assessComfort(scene,request.preference,worn).discomfort;
    let bestScore=before;
    let bestIds:string[]=[];
    for (let mask=1;mask<(1<<easy.length);mask++) {
      const removed=easy.filter((g,i) => (mask & (1<<i)) !== 0);
      const removeIds=removed.map(g => g.id);
      const remaining=worn.filter(g => !removeIds.includes(g.id));
      if (!validOutfit(remaining)) continue;
      if (alreadyCarried + removed.reduce((sum,g)=>sum+g.carryUnits,0) >
        request.preference.carryCapacityUnits + 1e-9) continue;
      const discomfort=assessComfort(scene,request.preference,remaining).discomfort;
      const cost=discomfort+removed.length*request.preference.actionCost;
      if (cost < bestScore-0.01) {bestScore=cost;bestIds=removeIds;}
    }
    if (bestIds.length) {
      const remaining=worn.filter(g => !bestIds.includes(g.id));
      out.push({blockId:block.id,removeIds:bestIds,indoorTemperatureC,
        beforeDiscomfort:before,afterDiscomfort:assessComfort(scene,request.preference,remaining).discomfort});
    }
  }
  return out;
}
