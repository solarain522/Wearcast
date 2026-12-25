import { RecommendRequest, WeatherEnvelope } from './models';
import { LegacyWardrobeItem, LayeredOutfitPlan } from './layered-types';
import { planFromLocalWardrobe } from './layered-service';
import { V2PersonalizationState, thermalCalibrationFromHistory, garmentCalibrationFromHistory } from './personalization-v2';
import { prepareWardrobeForV2 } from './wardrobe-v2';
import { adaptV1ToLayered, outdoorTemperature, usesOutdoorWeather } from './layered-adapter';
import { planPartialUpper, PartialUpperPlan } from './partial-upper';

/** Non-persisted V2 preference for the Today page. V1 snapshots and feedback
 * remain separate: a V2 result must never masquerade as a V1 recommendation. */
export interface LayeredHomeDecision {
  plan: LayeredOutfitPlan | null;
  partial: PartialUpperPlan | null;
  reason: string;
  warnings: string[];
  weatherSource: 'forecast' | 'daily';
}

function validForecast(req: RecommendRequest, forecast: WeatherEnvelope | null): boolean {
  if (!forecast || forecast.cityId !== req.context.cityId ||
    forecast.sourceMode !== req.weather.sourceMode || forecast.timeZone !== req.weather.timeZone) return false;
  const fetched = Date.parse(forecast.fetchedAt);
  const now = Date.parse(req.context.now);
  if (!Number.isFinite(fetched) || !Number.isFinite(now) ||
    fetched - now > 5 * 60000 || now - fetched > 180 * 60000) return false;
  // A seven-day forecast may only partially cover today's weather. Only use it
  // when every remaining outdoor or conservatively-outdoor mixed segment is covered.
  for (const segment of req.itinerary.segments) {
    if (!usesOutdoorWeather(segment)) continue;
    const start = Math.max(Date.parse(segment.start), now);
    const end = Date.parse(segment.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
    for (let cursor = start; cursor < end;) {
      const hour = forecast.hourly.find(h => {
        const t = Date.parse(h.time);
        return t <= cursor && cursor < t + 3600000;
      });
      if (!hour || outdoorTemperature(hour)===null) return false;
      cursor = Math.min(end, (Math.floor(cursor / 3600000) + 1) * 3600000);
    }
  }
  return true;
}

function firstReason(warnings: string[], otherwise: string): string {
  // Prefer an actionable cause over less relevant inventory metadata warnings.
  for (const w of warnings) if (w.includes('衣柜缺少可用')) return w;
  for (const w of warnings) if (w.includes('混合室内外')) return w;
  for (const w of warnings) if (w && !w.startsWith('背包容量')) return w;
  return otherwise;
}

/** A complete real-wardrobe plan is the home-screen recommendation.
 * Missing inventory or stale data keeps the explicit V1 fallback. Mixed
 * activities use whole-segment outdoor weather conservatively, without inventing
 * indoor/outdoor transition times. */
export function planLayeredHome(req: RecommendRequest, items: LegacyWardrobeItem[],
  forecast: WeatherEnvelope | null = null, personalization?: V2PersonalizationState): LayeredHomeDecision {
  const useForecast = validForecast(req, forecast);
  const weather = useForecast ? forecast! : req.weather;
  const source: 'forecast' | 'daily' = useForecast ? 'forecast' : 'daily';
  const adaptedReq: RecommendRequest = {
    schemaVersion: req.schemaVersion, inputRevision: req.inputRevision,
    context: req.context, profile: req.profile, itinerary: req.itinerary,
    today: req.today, weather, sceneAdjustments: req.sceneAdjustments
  };
  const v2Garments = personalization ? prepareWardrobeForV2(items).garments : [];
  const options = personalization ? {
    thermalCalibration: thermalCalibrationFromHistory(personalization),
    garmentCalibration: garmentCalibrationFromHistory(personalization, v2Garments)
  } : {};
  const result = planFromLocalWardrobe(adaptedReq, items, options);
  // When wardrobe has upper items but lacks lower/shoes, expose a clearly
  // LIMITED upper-body comparison. Never imply a whole-body outfit or change plan.
  let partial: PartialUpperPlan | null = null;
  if (!result.inventory.canPlan && result.inventory.garments.some(g => g.zone === 'upper')) {
    const adapted = adaptV1ToLayered(adaptedReq, result.inventory.records, options);
    for (const warning of adapted.warnings) {
      if (!result.warnings.includes(warning)) result.warnings.push(warning);
    }
    if (adapted.request) partial = planPartialUpper(adapted.request);
  }
  if (!result.plan || result.plan.status === 'unavailable' || result.plan.timeline.length === 0) {
    return { plan: null, partial,
      reason: result.plan?.warnings[0] || firstReason(result.warnings, '当前条件下暂不能生成完整穿搭，已保留基础建议'),
      warnings: result.warnings, weatherSource: source };
  }
  // The card renders plan.warnings; preserve adapter/inventory caveats there too.
  for (const warning of result.warnings) {
    if (!result.plan.warnings.includes(warning)) result.plan.warnings.push(warning);
  }
  return { plan: result.plan, partial: null, reason: '', warnings: result.warnings, weatherSource: source };
}
