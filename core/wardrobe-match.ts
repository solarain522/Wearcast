import { Outfit, Garment } from './models';

// A small deterministic matching layer. Weather/itinerary safety rules continue
// to live in recommend.ts; this module NEVER changes the generated outfit.
// Category + thickness are only a coarse match (e.g. a thin top is not
// necessarily short-sleeved). Safety properties require explicit user tags.
export interface WardrobeClothing {
  id: string;
  category: string;
  warmth: string;
  windproof?: boolean;
  rainproof?: boolean;
  rainReady?: boolean;
  smartCasual?: boolean;
  status?: 'ready' | 'unavailable';
}

export interface WardrobeMatchSlot {
  key: string;
  role: string;
  targetLabel: string;
  targetCategoryId: string;
  requiredAttributes: string[];
  candidateIds: string[];
}

function eligible(item: WardrobeClothing, garment: Garment, role: string): boolean {
  const category = role === 'base' ? 'top' : role === 'outer' ? 'outer' :
    role === 'bottoms' ? 'bottom' : 'shoes';
  if (item.category !== category || item.status === 'unavailable') return false;
  const id = garment.categoryId;
  if (id === 'shortSleeve' || id === 'lightTrousers' || id === 'thinOuter') {
    if (item.warmth !== '薄款') return false;
  } else if (id === 'longSleeve' || id === 'trousers' || id === 'mediumOuter') {
    if (item.warmth !== '适中') return false;
  } else if (id === 'thermalBase' || id === 'warmTrousers' || id === 'thickOuter') {
    if (item.warmth !== '厚款') return false;
  } else if (id === 'windproofOuter' || id === 'rainShellOuter') {
    if (item.warmth !== '薄款' && item.warmth !== '适中') return false;
  }
  // Never infer wind/rain protection from names, photos, color, or thickness.
  if (garment.requiredAttributes.includes('挡风') && item.windproof !== true) return false;
  if (garment.requiredAttributes.includes('防雨') && item.rainproof !== true) return false;
  if (garment.requiredAttributes.includes('适雨') && item.rainReady !== true) return false;
  if (garment.requiredAttributes.includes('得体') && item.smartCasual !== true) return false;
  return true;
}

export function matchWardrobe(outfit: Outfit | null, items: WardrobeClothing[]): WardrobeMatchSlot[] {
  if (outfit === null) return [];
  const slots: WardrobeMatchSlot[] = [];
  const groups: { role: string; title: string; garments: Garment[] }[] = [
    {role: 'base', title: '上装', garments: outfit.base},
    {role: 'outer', title: '外套', garments: outfit.outer},
    {role: 'bottoms', title: '下装', garments: outfit.bottoms},
    {role: 'footwear', title: '鞋履', garments: outfit.footwear}
  ];
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    for (let i = 0; i < group.garments.length; i++) {
      const target = group.garments[i];
      slots.push({
        key: group.role + '-' + i,
        role: group.title,
        targetLabel: target.label,
        targetCategoryId: target.categoryId,
        requiredAttributes: target.requiredAttributes.slice(),
        candidateIds: items.filter((item: WardrobeClothing) => eligible(item, target, group.role))
          .map((item: WardrobeClothing) => item.id)
      });
    }
  }
  return slots;
}
