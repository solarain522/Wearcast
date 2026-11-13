import { applyThermalFeedback } from './calibrate-comfort';
import { recordGarmentComparison } from './garment-calibration';
import {
  BodyRegion, GarmentCalibrationProfile, GarmentComparison, LayerGarment,
  PlannerPreference, ThermalCalibration, ThermalSensation
} from './layered-types';
import { RoutineSegment } from './models';

/** Separate, mode-scoped local history. Never convert a V1 rating into a V2 trial. */
export interface V2ThermalRecord {
  id: string;
  cityId: string;
  date: string;
  sceneId: string;
  recordedAt: string;
  region: BodyRegion | 'overall';
  sensation: ThermalSensation;
  /** Only recorded when the user explicitly confirms actually wearing this V2 outfit. */
  wornIds?: string[];
  predictedDiscomfort?: number;
}
export interface V2GarmentRecord {
  id: string;
  recordedAt: string;
  comparison: GarmentComparison;
}
export interface V2PersonalizationState {
  schemaVersion: 1;
  thermal: V2ThermalRecord[];
  garments: V2GarmentRecord[];
}
export function emptyV2Personalization(): V2PersonalizationState {
  return { schemaVersion: 1, thermal: [], garments: [] };
}
const SENSATIONS: ThermalSensation[] = [
  'tooCold', 'slightlyCold', 'comfortable', 'slightlyHot', 'tooHot'
];
const REGIONS: (BodyRegion | 'overall')[] = ['overall', 'torso', 'arms', 'legs', 'feet'];
function validId(s: string): boolean { return typeof s === 'string' && s.length > 0 && s.length <= 120; }
function validDate(s: string): boolean { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function validTime(s: string): boolean { return typeof s === 'string' && Number.isFinite(Date.parse(s)); }
function validThermal(r: V2ThermalRecord): boolean {
  return !!r && validId(r.id) && validId(r.cityId) && validDate(r.date) && validId(r.sceneId) &&
    validTime(r.recordedAt) && REGIONS.includes(r.region) && SENSATIONS.includes(r.sensation) &&
    (r.wornIds === undefined || (Array.isArray(r.wornIds) && r.wornIds.length > 0 && r.wornIds.length <= 15 &&
      r.wornIds.every(id => validId(id)))) &&
    (r.predictedDiscomfort === undefined || (Number.isFinite(r.predictedDiscomfort) &&
      r.predictedDiscomfort >= 0 && r.predictedDiscomfort <= 10000));
}
function validComparison(r: V2GarmentRecord): boolean {
  if (!r || !validId(r.id) || !validTime(r.recordedAt) || !r.comparison) return false;
  const c = r.comparison;
  return validId(c.firstId) && validId(c.secondId) && c.firstId !== c.secondId &&
    ['first', 'second', 'similar'].includes(c.warmer) && ['slight', 'clear'].includes(c.strength) &&
    c.comparableConditions === true;
}
/** Treat on-disk JSON as untrusted, cap histories and discard invalid entries. */
export function normalizeV2Personalization(value: V2PersonalizationState | null): V2PersonalizationState {
  if (!value || typeof value !== 'object') return emptyV2Personalization();
  const raw = value;
  if (raw.schemaVersion !== 1 || !Array.isArray(raw.thermal) || !Array.isArray(raw.garments)) {
    return emptyV2Personalization();
  }
  const thermal: V2ThermalRecord[] = [];
  const garmentRecords: V2GarmentRecord[] = [];
  const ids = new Set<string>();
  for (const e of raw.thermal.slice(-120)) {
    if (validThermal(e) && !ids.has(e.id)) { thermal.push(e); ids.add(e.id); }
  }
  for (const e of raw.garments.slice(-120)) {
    if (validComparison(e) && !ids.has(e.id)) { garmentRecords.push(e); ids.add(e.id); }
  }
  return { schemaVersion: 1, thermal, garments: garmentRecords };
}
/** Feedback must be consciously confirmed as an actually-worn V2 outfit. */
export function recordV2Thermal(state: V2PersonalizationState,
  entry: V2ThermalRecord, confirmedWorn: boolean): V2PersonalizationState {
  if (!confirmedWorn) throw new Error('请先确认实际按推荐穿着');
  if (!validThermal(entry)) throw new Error('冷热反馈参数无效');
  const s = normalizeV2Personalization(state);
  if (s.thermal.some(e => e.cityId === entry.cityId && e.date === entry.date &&
    e.sceneId === entry.sceneId && e.region === entry.region)) {
    throw new Error('该时段的这一部位已经反馈，可撤销后重新记录');
  }
  if (s.thermal.some(e => e.id === entry.id) || s.garments.some(e => e.id === entry.id))
    throw new Error('重复的反馈编号');
  return { schemaVersion: 1, thermal: s.thermal.concat([entry]).slice(-120), garments: s.garments };
}
export function undoLastV2Thermal(state: V2PersonalizationState): V2PersonalizationState {
  const s = normalizeV2Personalization(state);
  return { schemaVersion: 1, thermal: s.thermal.slice(0, -1), garments: s.garments };
}
/** Replay rather than storing opaque offsets; undo is deterministic. */
export function thermalCalibrationFromHistory(state: V2PersonalizationState): ThermalCalibration | undefined {
  const s = normalizeV2Personalization(state);
  if (!s.thermal.length) return undefined;
  let pref: PlannerPreference = { thermalBias: 'neutral', carryCapacityUnits: 5, actionCost: 0.3 };
  for (const record of s.thermal) {
    pref = applyThermalFeedback(pref, {region: record.region, sensation: record.sensation});
  }
  return pref.calibration;
}
export function recordV2GarmentComparison(state: V2PersonalizationState, garments: LayerGarment[],
  entry: V2GarmentRecord): V2PersonalizationState {
  if (!validComparison(entry)) throw new Error('请确认衣物在相近环境下仅替换一件进行比较');
  const s = normalizeV2Personalization(state);
  if (s.thermal.some(e => e.id === entry.id) || s.garments.some(e => e.id === entry.id))
    throw new Error('重复的比较编号');
  // Validate comparable garment roles before writing anything.
  recordGarmentComparison(garments, {entries: []}, entry.comparison);
  return { schemaVersion: 1, thermal: s.thermal, garments: s.garments.concat([entry]).slice(-120) };
}
export function undoLastV2GarmentComparison(state: V2PersonalizationState): V2PersonalizationState {
  const s = normalizeV2Personalization(state);
  return { schemaVersion: 1, thermal: s.thermal, garments: s.garments.slice(0, -1) };
}
/** Deleted/recategorized clothes invalidate only their comparisons, not the whole plan. */
export function garmentCalibrationFromHistory(state: V2PersonalizationState,
  garments: LayerGarment[]): GarmentCalibrationProfile | undefined {
  const s = normalizeV2Personalization(state);
  let profile: GarmentCalibrationProfile = { entries: [] };
  for (const record of s.garments) {
    try { profile = recordGarmentComparison(garments, profile, record.comparison); }
    catch (_e) { /* old wardrobe changed: safely ignore stale evidence */ }
  }
  return profile.entries.length ? profile : undefined;
}
export interface V2ComparisonPair { firstId: string; firstName: string; secondId: string; secondName: string; }
export function comparableV2Pairs(garments: LayerGarment[]): V2ComparisonPair[] {
  const candidates = garments.filter(g => g.status === 'ready');
  const pairs: V2ComparisonPair[] = [];
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      if (candidates[i].zone === candidates[j].zone && candidates[i].role === candidates[j].role) {
        pairs.push({firstId: candidates[i].id, firstName: candidates[i].name,
          secondId: candidates[j].id, secondName: candidates[j].name});
      }
    }
  }
  return pairs.slice(0, 100);
}
export type QuickEnvironment = 'indoor' | 'outdoor';
export type QuickActivity = 'sedentary' | 'light' | 'moderate';
export type QuickClimate = 'cool' | 'neutral' | 'warm' | 'unknown';
function minute(t: string): number {
  if (!/^\d\d:\d\d$/.test(t)) return -1;
  const h = Number(t.slice(0, 2)), m = Number(t.slice(3, 5));
  return h < 24 && m < 60 ? h * 60 + m : -1;
}
function clock(total: number): string {
  const h = Math.floor(total / 60), m = total % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}
/** Finds a real free future time slot, never guesses when a mixed scene changes. */
export function proposeQuickActivity(today: RoutineSegment[], nowHHmm: string, env: QuickEnvironment,
  activity: QuickActivity, climate: QuickClimate, id: string): RoutineSegment | null {
  const now = minute(nowHHmm);
  if (now < 0 || !validId(id)) return null;
  const busy = today.map(s => ({start: minute(s.startHHmm), end: minute(s.endHHmm)}))
    .filter(s => s.start >= 0 && s.end > s.start).sort((a, b) => a.start - b.start);
  let cursor = Math.ceil((now + 1) / 15) * 15;
  for (const slot of busy) {
    if (slot.end <= cursor) continue;
    if (slot.start > cursor && slot.start - cursor >= 30) break;
    cursor = Math.max(cursor, slot.end);
    cursor = Math.ceil(cursor / 15) * 15;
  }
  if (cursor + 30 > 1439) return null;
  let end = Math.min(cursor + 60, 1439);
  for (const slot of busy) {
    if (slot.start > cursor && slot.start < end) end = slot.start;
  }
  if (end - cursor < 30) return null;
  return { id, label: env === 'indoor' ? '室内活动' : '室外活动',
    startHHmm: clock(cursor), endHHmm: clock(end), environment: env,
    outdoorMinutes: env === 'outdoor' ? end - cursor : 0, activity,
    transport: env === 'outdoor' ? 'walk' : 'none', indoorClimate: env === 'indoor' ? climate : 'unknown',
    dressCode: 'casual' };
}
