// Wearcast V2 standalone contract (schemaVersion 2). No ArkUI dependencies.
// All reported comfort metrics are unvalidated relative estimates, NOT PMV/PPD/clo.
export type Zone = 'upper' | 'lower' | 'feet';
export type LayerRole = 'skin' | 'base' | 'mid' | 'insulation' | 'shell' |
  'lowerBase' | 'lowerOuter' | 'lowerShell' | 'shoes';
export type ChangePrivacy = 'easy' | 'private' | 'fixed';
export type ChangeOpportunity = 'none' | 'public' | 'private';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate';
export type ClothingStatus = 'ready' | 'unavailable';
export type BodyRegion = 'torso' | 'arms' | 'legs' | 'feet';
/** ArkTS-safe shared type; do not use indexed-access types in .ets files. */
export type ThermalSensation = 'tooCold' | 'slightlyCold' | 'comfortable' | 'slightlyHot' | 'tooHot';

export interface LayerGarment {
  id: string;
  name: string;
  zone: Zone;
  role: LayerRole;
  isOuter?: boolean; // A jacket can be a mid layer, but cannot replace the shirt under it.
  warmth: number; // per-zone calibrated RELATIVE model units, not clo
  bulk: number;
  maxInnerBulk: number;
  carryUnits: number;
  breathability: number; // 0..1 qualitative estimate, not vapour resistance
  // Coverage fractions, optional. Missing coverage uses conservative model defaults.
  armCoverage?: number; // 0 sleeveless, 0.4 short sleeve, 1 long sleeve
  legCoverage?: number; // 0 shorts, 1 full leg
  footCoverage?: number; // 0 open footwear, 1 enclosed footwear
  changePrivacy: ChangePrivacy;
  windproof: boolean; // user verified
  rainproof: boolean; // user verified
  rainReady: boolean; // user verified for shoes
  smartCasual: boolean;
  status: ClothingStatus;
}
export interface LegacyWardrobeItem {
  id: string;
  name: string;
  category: string;
  warmth: string;
  subtypeId?: string;
  liningId?: string;
  windproof?: boolean;
  rainproof?: boolean;
  rainReady?: boolean;
  smartCasual?: boolean;
  layerRole?: LayerRole;
  status?: ClothingStatus;
  bulk?: number;
  carryUnits?: number;
  maxInnerBulk?: number;
  warmthUnits?: number; // persisted wardrobe UI value on the 0–12 scale
  breathability?: number;
  armCoverage?: number;
  legCoverage?: number;
  footCoverage?: number;
}
export interface PlanScene {
  id: string;
  label: string;
  start: string; // ISO 8601 instant
  end: string;
  environment: 'indoor' | 'outdoor';
  temperatureC: number | null;
  windSpeedMs: number | null;
  precipitationProbability: number | null; // 0..1, never treated as certainty
  activity: ActivityLevel;
  changeOpportunity: ChangeOpportunity;
  dressCode: 'casual' | 'smartCasual';
  transport?: 'none' | 'walk' | 'cycle' | 'transit' | 'car';
  // Outdoor weather remains the exposure envelope. A fraction is not a clock.
  mixed?: {segmentId:string; outdoorMinutes:number; durationMinutes:number; indoorTemperatureC:number};
  umbrellaInUse?: boolean;
  // Optional scene observations. Absent fields remain unknown in the report.
  relativeHumidityPct?: number; // 0..100
  // Extra Wearcast weather observations: absent is unknown, never zero by default.
  windGustMs?: number; // isolated gust, NOT sustained wind
  precipitationMm?: number; // total precipitation water equivalent per hour
  rainMm?: number; // explicitly liquid rain
  showersMm?: number; // explicitly liquid showers
  snowfallCm?: number; // explicit snow depth for the hour
  snowRisk?: boolean; // weather-code snow indicator; does not imply measured depth
  uvIndex?: number; // exposure advisory only, NOT calibrated thermal radiation
  isDay?: boolean; // supplied by weather provider, not inferred from clock
  cloudCoverPct?: number; // 0..100
  apparentTemperatureC?: number; // source-provided apparent value (context only)
  temperatureSource?: 'air' | 'apparentFallback';
  solarExposure?: 'shade' | 'partial' | 'direct';
  metabolicRateMet?: number; // activity estimate; not a PMV input model
}
export interface ThermalCalibration {
  // Relative warmth-target offsets learned from explicit user thermal feedback.
  // Positive = user needs more insulation; limits are enforced by updater.
  overallOffset: number;
  regionalOffset: {torso:number;arms:number;legs:number;feet:number};
  samples: number;
}
export interface PlannerPreference {
  thermalBias: 'coldSensitive' | 'neutral' | 'heatSensitive';
  carryCapacityUnits: number;
  preferredCarryUnits?: number; // soft target, never a substitute for capacity
  actionCost: number;
  calibration?: ThermalCalibration;
}
export interface ThermalFeedback {
  sensation: ThermalSensation;
  region: BodyRegion | 'overall';
}
/** Relative-unit, bounded personalization of *individual garments* from paired trials.
 * No value here is clo, measured thermal resistance, or a confidence interval.
 */
export interface GarmentCalibrationEntry {
  garmentId: string;
  offset: number;
  comparisons: number;
}
export interface GarmentCalibrationProfile {
  entries: GarmentCalibrationEntry[];
}
export interface GarmentComparison {
  firstId: string;
  secondId: string;
  warmer: 'first' | 'second' | 'similar';
  strength: 'slight' | 'clear';
  comparableConditions: boolean;
}
export interface CarryAccessory {
  id:string;
  carryUnits:number;
}
export interface PlanRequest {
  schemaVersion: 2;
  garments: LayerGarment[];
  scenes: PlanScene[];
  preference: PlannerPreference;
  excludedIds?: string[];
  requiredIds?: string[];
  garmentCalibration?: GarmentCalibrationProfile;
  umbrella?: CarryAccessory;
  excludeUmbrella?: boolean;
  excludeCyclingGear?: boolean;
}
export interface RegionalDiscomfort {
  torso: number;
  arms: number;
  legs: number;
  feet: number;
}
export interface ComfortBreakdown {
  upperNeed: number;
  upperProvided: number;
  lowerNeed: number;
  lowerProvided: number;
  feetNeed: number;
  feetProvided: number;
  regionalDiscomfort: RegionalDiscomfort;
  regionalWarmthBalance: RegionalDiscomfort; // signed relative units: positive = warmer than target
  effectiveTemperatureC: number; // radiative/humidity proxy, not apparent temp/UTCI
  heatBurdenPenalty: number;
  discomfort: number; // relative heuristic cost; not probability, PMV, or PPD
  protectionPenalty: number;
  mixed?: {
    outdoorDiscomfort:number;
    indoorDiscomfort:number;
    removeIndoorsIds:string[];
    stowUnits:number;
  };
  confidence: 'low' | 'medium'; // completeness indicator, not scientific accuracy
}
export interface PlannedScene {
  sceneId: string;
  scene: string;
  startTime: string;
  endTime: string;
  wornIds: string[];
  carriedIds: string[];
  putOnIds: string[];
  takeOffIds: string[];
  reason: string;
  comfort: ComfortBreakdown;
}
/** Stress tests re-evaluate the chosen plan; they DO NOT re-optimize clothing.
 * Deltas are sensitivity scenarios, not forecast bounds or probabilities.
 */
export interface StressScenarioResult {
  id: 'baseline' | 'cooler' | 'warmer' | 'windier';
  peakDiscomfort: number;
  discomfortHours: number;
  worstSceneId: string;
}
export interface PlanValidationReport {
  scenarios: StressScenarioResult[];
  sensitiveSceneIds: string[];
  missingSceneData: {sceneId:string; fields:string[]}[];
  garmentEvidence: {comparedItemCount:number; totalComparedItems:number};
  limitations: string[];
}
export interface ThermalDiaryEntry {
  sceneId:string;
  wornIds:string[];
  sensation:ThermalSensation;
  region:BodyRegion|'overall';
}
export interface DiaryEvaluation {
  entries:number;
  comparable:number;
  skipped:number;
  mismatches:number;
  observations:{sceneId:string; predictedDiscomfort:number; sensation:ThermalSensation;
    discrepancy:boolean}[];
}
export interface LayeredOutfitPlan {
  schemaVersion: 2;
  engineVersion: 'layered-v2.3-prototype';
  status: 'ok' | 'limited' | 'unavailable';
  wardrobeItemIds: string[];
  initialWornIds: string[];
  initialCarriedIds: string[];
  timeline: PlannedScene[];
  peakDiscomfort: number;
  totalActions: number;
  peakCarryUnits?: number;
  guidance?: string[];
  selectionCost?: number;
  validation?: PlanValidationReport;
  warnings: string[];
}
