import { Segment, RoutineSegment, WeatherEnvelope } from './models';
export function toChinaDate(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  return new Date(t + 8 * 3600000).toISOString().slice(0,10);
}
export function chinaNowDate(): string { return toChinaDate(new Date().toISOString()); }
// All supported cities currently use China Standard Time. Use UTC arithmetic
// rather than the device's time zone when showing / checking itinerary times.
export function chinaClockHHmm(nowMs: number = Date.now()): string {
  return new Date(nowMs + 8 * 3600000).toISOString().slice(11, 16);
}
export interface RoutineTimeWindow { startHHmm: string; endHHmm: string }
// A newly-created TODAY activity should not default to an already ended 08:00 slot.
// Round at least 5 minutes ahead to the next 15-minute boundary.
// Return null when no valid future interval remains before local midnight.
export function suggestNextRoutineWindow(nowMs: number = Date.now()): RoutineTimeWindow | null {
  const hhmm: string = chinaClockHHmm(nowMs);
  const minutes: number = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  const start: number = Math.ceil((minutes + 5) / 15) * 15;
  if (start >= 1439) return null;
  const end: number = Math.min(start + 60, 1439);
  const format = (total: number): string => String(Math.floor(total / 60)).padStart(2, '0') + ':' +
    String(total % 60).padStart(2, '0');
  return { startHHmm: format(start), endHHmm: format(end) };
}
export function isChinaActivityFinished(date: string, endHHmm: string, nowMs: number = Date.now()): boolean {
  return Date.parse(asChinaTimestamp(date, endHHmm)) <= nowMs;
}
export function isISOOffset(iso: string): boolean {
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(iso) && Number.isFinite(Date.parse(iso));
}
export function asChinaTimestamp(date: string, hhmm: string): string {
  return date + 'T' + hhmm + ':00+08:00';
}
export function expandRoutine(date: string, routine: RoutineSegment[]): Segment[] {
  const result: Segment[] = [];
  for (let i=0;i<routine.length;i++) {
    const r = routine[i];
    result.push({ id:r.id, label:r.label, start:asChinaTimestamp(date,r.startHHmm), end:asChinaTimestamp(date,r.endHHmm),
      environment:r.environment, outdoorMinutes:r.environment==='indoor'?0:r.outdoorMinutes,
      activity:r.activity,transport:r.transport,indoorClimate:r.indoorClimate,dressCode:r.dressCode });
  }
  return result;
}
export function validateSegments(date: string, segments: Segment[]): string[] {
  const errors: string[] = [];
  if (segments.length > 3) errors.push('最多设置三段活动');
  const sorted = segments.slice().sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  for (let i=0;i<sorted.length;i++) {
    const s=sorted[i]; const a=Date.parse(s.start);const b=Date.parse(s.end);
    if (!s.id || !s.label.trim()) errors.push('活动缺少名称或 ID');
    if (!isISOOffset(s.start)||!isISOOffset(s.end)||!(b>a)) errors.push(s.label+'：结束必须晚于开始');
    if (toChinaDate(s.start)!==date || toChinaDate(new Date(b-1).toISOString())!==date) errors.push(s.label+'：跨午夜需要拆分');
    if (!Number.isInteger(s.outdoorMinutes)||s.outdoorMinutes<0||s.outdoorMinutes>(b-a)/60000) errors.push(s.label+'：室外时长超出范围');
    if (s.environment==='indoor' && s.outdoorMinutes!==0) errors.push(s.label+'：纯室内时长必须为零');
    if (i>0 && Date.parse(sorted[i-1].end)>a) errors.push('活动时段不能重叠');
  }
  return errors;
}
export function validateWeather(weather: WeatherEnvelope): boolean {
  if (!weather || weather.timeZone!=='Asia/Shanghai'|| !isISOOffset(weather.fetchedAt) || !Array.isArray(weather.hourly) || !weather.hourly.length) return false;
  let last=-Infinity;
  for(let i=0;i<weather.hourly.length;i++) {
    const h=weather.hourly[i];if(!h)return false;const t=Date.parse(h.time);
    if(!isISOOffset(h.time)||t<=last) return false;
    last=t;
    if(h.temperatureC!==null && (!Number.isFinite(h.temperatureC)||h.temperatureC< -100||h.temperatureC>70)) return false;
    if(h.windSpeedMs!==null && (!Number.isFinite(h.windSpeedMs)||h.windSpeedMs<0)) return false;
    if(h.precipitationMm!==null && (!Number.isFinite(h.precipitationMm)||h.precipitationMm<0)) return false;
    if(h.precipitationProbability!==null && (!Number.isFinite(h.precipitationProbability)||h.precipitationProbability<0||h.precipitationProbability>1)) return false;
    if(h.apparentTemperatureC!==undefined&&h.apparentTemperatureC!==null&&(!Number.isFinite(h.apparentTemperatureC)||h.apparentTemperatureC< -120||h.apparentTemperatureC>80)) return false;
    if(h.relativeHumidityPct!==undefined&&h.relativeHumidityPct!==null&&(!Number.isFinite(h.relativeHumidityPct)||h.relativeHumidityPct<0||h.relativeHumidityPct>100)) return false;
    if(h.windGustMs!==undefined&&h.windGustMs!==null&&(!Number.isFinite(h.windGustMs)||h.windGustMs<0)) return false;
    if(h.windDirectionDeg!==undefined&&h.windDirectionDeg!==null&&(!Number.isFinite(h.windDirectionDeg)||h.windDirectionDeg<0||h.windDirectionDeg>360)) return false;
    if(h.rainMm!==undefined&&h.rainMm!==null&&(!Number.isFinite(h.rainMm)||h.rainMm<0)) return false;
    if(h.showersMm!==undefined&&h.showersMm!==null&&(!Number.isFinite(h.showersMm)||h.showersMm<0)) return false;
    if(h.snowfallCm!==undefined&&h.snowfallCm!==null&&(!Number.isFinite(h.snowfallCm)||h.snowfallCm<0)) return false;
    if(h.cloudCoverPct!==undefined&&h.cloudCoverPct!==null&&(!Number.isFinite(h.cloudCoverPct)||h.cloudCoverPct<0||h.cloudCoverPct>100)) return false;
    if(h.visibilityM!==undefined&&h.visibilityM!==null&&(!Number.isFinite(h.visibilityM)||h.visibilityM<0)) return false;
    if(h.uvIndex!==undefined&&h.uvIndex!==null&&(!Number.isFinite(h.uvIndex)||h.uvIndex<0)) return false;
  }
  return true;
}
