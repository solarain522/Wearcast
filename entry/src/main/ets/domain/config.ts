import { Garment } from './models';
export const RULE_VERSION = 'cq-rules-0.1'; // contract version retained after product rename
export const SCHEMA_VERSION = 1;
export const WEATHER_FRESH_MINUTES = 60;
export const WEATHER_CACHE_MINUTES = 180;
export const RAIN_PROBABILITY = 0.4;
export const STRONG_RAIN_MM = 5;
export const WIND_SPEED_MS = 5.5;
export const CYCLING_WIND_MS = 3.4;
export const STRONG_GUST_MS = 8.0;
export const HIGH_HUMIDITY_PCT = 80;
export const HUMIDITY_WARM_C = 20;
export const HIGH_UV_INDEX = 6;
export const OUTER_CATEGORIES: string[] = ['thinOuter', 'windproofOuter', 'rainShellOuter', 'mediumOuter', 'thickOuter'];
export const CLOTHES: Garment[] = [
  { categoryId:'shortSleeve', label:'短袖打底', requiredAttributes:[] },
  { categoryId:'longSleeve', label:'长袖上衣', requiredAttributes:[] },
  { categoryId:'thermalBase', label:'保暖打底', requiredAttributes:[] },
  { categoryId:'warmMidLayer', label:'保暖中间层', requiredAttributes:[] },
  { categoryId:'thermalLeggings', label:'秋裤 / 保暖裤装内搭', requiredAttributes:[] },
  { categoryId:'thinOuter', label:'轻薄外套', requiredAttributes:[] },
  { categoryId:'windproofOuter', label:'挡风外套', requiredAttributes:['挡风'] },
  { categoryId:'rainShellOuter', label:'防雨挡风外套', requiredAttributes:['挡风','防雨'] },
  { categoryId:'mediumOuter', label:'中等厚度外套', requiredAttributes:[] },
  { categoryId:'thickOuter', label:'厚外套', requiredAttributes:[] },
  { categoryId:'lightTrousers', label:'轻薄长裤', requiredAttributes:[] },
  { categoryId:'trousers', label:'长裤', requiredAttributes:[] },
  { categoryId:'warmTrousers', label:'保暖长裤', requiredAttributes:[] },
  { categoryId:'closedShoes', label:'包覆式日常鞋', requiredAttributes:[] },
  { categoryId:'rainSuitableShoes', label:'适合雨天的包覆鞋', requiredAttributes:['适雨'] },
  { categoryId:'umbrella', label:'雨伞', requiredAttributes:[] },
  { categoryId:'cyclingRainGear', label:'骑行雨具', requiredAttributes:['骑行适用'] },
  { categoryId:'sunProtection', label:'遮阳帽或防晒用品', requiredAttributes:['防晒'] }
];
export function garment(id: string): Garment {
  for (let i=0;i<CLOTHES.length;i++) { if (CLOTHES[i].categoryId === id) return CLOTHES[i]; }
  return { categoryId: id, label: id, requiredAttributes: [] };
}
export interface OutfitTemplate {
  id: string; base: string; bottom: string; min: number; max: number; outer: string;
  baseLayers?: string[]; bottomLayers?: string[];
}
export const TEMPLATES: OutfitTemplate[] = [
  { id:'O0', base:'shortSleeve', bottom:'lightTrousers', outer:'', min:0,max:0 },
  { id:'O1', base:'longSleeve', bottom:'trousers', outer:'', min:1,max:1 },
  { id:'O2', base:'shortSleeve', bottom:'trousers', outer:'thinOuter', min:0,max:2 },
  { id:'O3', base:'longSleeve', bottom:'trousers', outer:'thinOuter', min:1,max:2 },
  { id:'O4', base:'longSleeve', bottom:'trousers', bottomLayers:['thermalLeggings','trousers'], outer:'mediumOuter', min:1,max:3 },
  { id:'O5', base:'shortSleeve', bottom:'trousers', outer:'mediumOuter', min:0,max:3 },
  { id:'O6', base:'thermalBase', bottom:'trousers', baseLayers:['thermalBase','warmMidLayer'],
    bottomLayers:['thermalLeggings','trousers'], outer:'thickOuter', min:2,max:4 }
];
