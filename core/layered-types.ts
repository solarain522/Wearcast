// Wearcast V2 standalone contract (schemaVersion 2). No ArkUI dependencies.
// A plan is a proposed schedule, never a clinical or safety guarantee.
export type Zone = 'upper' | 'lower' | 'feet';
export type LayerRole = 'skin' | 'base' | 'mid' | 'insulation' | 'shell' |
  'lowerBase' | 'lowerOuter' | 'lowerShell' | 'shoes';
export type ChangePrivacy = 'easy' | 'private' | 'fixed';
export type ChangeOpportunity = 'none' | 'public' | 'private';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate';
export type ClothingStatus = 'ready' | 'unavailable';

export interface LayerGarment {
  id: string;
  name: string;
  zone: Zone;
  role: LayerRole;
  // Heuristic units, NOT measured clo. Refine using actual garment data/feedback.
  warmth: number;
  bulk: number;
  maxInnerBulk: number;
  carryUnits: number;
  breathability: number; // 0..1 approximate; reserved for model refinement
  changePrivacy: ChangePrivacy;
  windproof: boolean; // verified by user
  rainproof: boolean; // verified by user
  rainReady: boolean; // verified by user for shoes
  smartCasual: boolean;
  status: ClothingStatus;
}

// Structural compatibility with the current WardrobeStore. New optional
// fields can be added to its UI later without breaking previously saved items.
export interface LegacyWardrobeItem {
  id: string;
  name: string;
  category: string;
  warmth: string;
  windproof?: boolean;
  rainproof?: boolean;
  rainReady?: boolean;
  smartCasual?: boolean;
  layerRole?: LayerRole;
  status?: ClothingStatus;
  bulk?: number;
  carryUnits?: number;
  maxInnerBulk?: number;
  warmthUnits?: number;
}

export interface PlanScene {
  id: string;
  label: string;
  start: string; // ISO-8601 instant, e.g. 2026-12-01T08:00:00+08:00
  end: string;
  environment: 'indoor' | 'outdoor';
  temperatureC: number | null; // indoor: measured/estimated room temperature
  windSpeedMs: number | null;
  precipitationProbability: number | null; // 0..1
  activity: ActivityLevel;
  changeOpportunity: ChangeOpportunity; // upon entering this scene
  dressCode: 'casual' | 'smartCasual';
}
export interface PlannerPreference {
  thermalBias: 'coldSensitive' | 'neutral' | 'heatSensitive';
  carryCapacityUnits: number; // maximum bag volume of clothes not currently worn
  actionCost: number; // preference: avoid too many put-on/take-off operations
}
export interface PlanRequest {
  schemaVersion: 2;
  garments: LayerGarment[];
  scenes: PlanScene[];
  preference: PlannerPreference;
  excludedIds?: string[];
  requiredIds?: string[]; // selected items must be in the day's kit (e.g. "keep")
}
export interface ComfortBreakdown {
  upperNeed: number;
  upperProvided: number;
  lowerNeed: number;
  lowerProvided: number;
  discomfort: number; // heuristic distance; not probability or PMV
  protectionPenalty: number;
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
export interface LayeredOutfitPlan {
  schemaVersion: 2;
  engineVersion: 'layered-v2.1-prototype';
  status: 'ok' | 'limited' | 'unavailable';
  wardrobeItemIds: string[]; // all garments to bring for entire day, worn + packed
  initialWornIds: string[];
  initialCarriedIds: string[];
  timeline: PlannedScene[];
  peakDiscomfort: number;
  totalActions: number;
  warnings: string[];
}
