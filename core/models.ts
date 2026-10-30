// Wearcast / schemaVersion 1. Keep this module dependency-free for ArkTS and Node tests.
import { ThermalCalibration } from './layered-types';
export type QuickStatus = 'indoor' | 'outdoor' | 'walk' | 'cycle' | 'sit' | 'active' |
  'formal' | 'coolIndoor' | 'warmIndoor' | 'noChange' | 'privateChange';
export interface QuickBlock {
  id: string; startHHmm: string; endHHmm: string;
  minTempC: number | null; maxTempC: number | null;
  statuses: QuickStatus[];
}
export type Thermal = 'coldSensitive' | 'neutral' | 'heatSensitive';
export type Environment = 'indoor' | 'outdoor' | 'mixed';
export type Transport = 'none' | 'walk' | 'cycle' | 'transit' | 'car';
export type Feeling = 'cold' | 'comfortable' | 'hot';
export type SourceMode = 'live' | 'demo';
export type DataStatus = 'fresh' | 'recentCache' | 'partial' | 'expired' | 'unavailable';
export type RecommendationStatus = 'ok' | 'limited' | 'conflict' | 'unavailable';

export interface Profile {
  schemaVersion: number;
  revision: number;
  cityId: string;
  cityLabel?: string; // full region breadcrumb, retained across restarts
  thermalPreference: Thermal;
  excludedCategories: string[];
  carryPreference: 'minimal' | 'normal';
}
export interface Segment {
  id: string; label: string; start: string; end: string;
  environment: Environment; outdoorMinutes: number;
  activity: 'sedentary' | 'light' | 'moderate'; transport: Transport;
  indoorClimate: 'neutral' | 'cool' | 'warm' | 'unknown';
  dressCode: 'casual' | 'smartCasual';
}
export interface Itinerary { mode: 'personalized' | 'general'; segments: Segment[] }
export interface HourlyWeather {
  time: string;
  temperatureC: number | null;
  windSpeedMs: number | null;
  precipitationProbability: number | null;
  precipitationMm: number | null;
  apparentTemperatureC?: number | null;
}
export interface WeatherEnvelope {
  cityId: string; timeZone: string; source: string; sourceMode: SourceMode;
  issuedAt: string | null; fetchedAt: string; coverageStart: string; coverageEnd: string;
  hourly: HourlyWeather[]; missingFields: string[];
}
export interface SceneAdjustment {
  sceneKey: string; delta: -1 | 0 | 1; revision: number; confirmedAt: string;
  profileRevision: number; ruleVersion: string; evidenceFeedbackIds: string[];
}
export interface RecommendRequest {
  schemaVersion: number; inputRevision: number;
  context: { targetDate: string; now: string; timeZone: string; cityId: string };
  profile: Profile; itinerary: Itinerary;
  today: { excludedCategories: string[]; goal: 'comfort' | 'lightCarry' | 'smartCasual' };
  weather: WeatherEnvelope; sceneAdjustments: SceneAdjustment[];
}
export interface Garment { categoryId: string; label: string; requiredAttributes: string[] }
export interface Outfit { templateId: string; base: Garment[]; outer: Garment[]; bottoms: Garment[]; footwear: Garment[] }
export interface Reason { code: string; text: string; segmentIds: string[]; evidence: { [key: string]: string | number | boolean } }
export interface TimelineItem { segmentId: string; start: string; end: string; actions: string[]; note: string; reasonCodes: string[] }
export interface Warning { code: string; text: string }
export interface Conflict { code: string; text: string; fields: string[] }
export interface Recommendation {
  schemaVersion: number; id: string; inputRevision: number; ruleVersion: string; generatedAt: string;
  targetDate: string; cityId: string; sourceMode: SourceMode;
  status: RecommendationStatus; dataStatus: DataStatus; weatherFetchedAt: string;
  outfit: Outfit | null; carry: Garment[]; timeline: TimelineItem[];
  reasons: Reason[]; warnings: Warning[]; conflicts: Conflict[];
}
export interface RecommendationSnapshot { schemaVersion: number; id: string; request: RecommendRequest; response: Recommendation; createdAt: string }
export interface Feedback {
  id: string; recommendationId: string; segmentId: string; recordedAt: string;
  followed: 'yes' | 'partly' | 'no'; feeling: Feeling;
  sourceMode: SourceMode; reason: string | null;
}
export interface RoutineSegment {
  id: string; label: string; startHHmm: string; endHHmm: string;
  environment: Environment; outdoorMinutes: number;
  activity: 'sedentary' | 'light' | 'moderate'; transport: Transport;
  indoorClimate: 'neutral' | 'cool' | 'warm' | 'unknown';
  dressCode: 'casual' | 'smartCasual';
}
export interface LocalState {
  schemaVersion: number; inputRevision: number; profile: Profile | null;
  routine: RoutineSegment[]; dailyDate: string; dailySegments: Segment[] | null;
  snapshots: RecommendationSnapshot[]; feedback: Feedback[];
  adjustments: SceneAdjustment[]; weatherCache: WeatherEnvelope[];
  promptSeenDate?: string; quickDate?: string; quickBlocks?: QuickBlock[];
  todayInputDate?: string; todayInput?: 'quick' | 'schedule';
  plannerCarryUnits?: number; plannerActionCost?: number;
  layeredCalibration?: ThermalCalibration;
}
