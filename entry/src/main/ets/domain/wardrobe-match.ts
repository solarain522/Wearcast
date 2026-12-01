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
  // Structured vision / V2 metadata prevents thickness from masquerading as
  // sleeve length or an underwear role.
  subtypeId?: string;
  layerRole?: string;
  armCoverage?: number;
  name?: string;
  note?: string;
}


export interface WardrobeMatchSlot {
  key: string;
  role: string;
  targetLabel: string;
  targetCategoryId: string;
  requiredAttributes: string[];
  candidateIds: string[];
}

const SHORT_SLEEVE_SUBTYPES = ['tank','tshirt','polo','sport_top'];
const LONG_SLEEVE_SUBTYPES = ['long_tee','shirt','thermal_top','knit_top','sweater','sweatshirt','hoodie'];
function shortSleeveEvidence(item:WardrobeClothing):boolean {
  const text=(item.name||'')+' '+(item.note||'');
  return SHORT_SLEEVE_SUBTYPES.includes(item.subtypeId||'') ||
    (item.armCoverage!==undefined&&item.armCoverage<=0.65) ||
    /袖长\s*[:：]\s*(短袖|无袖)|短袖|无袖|背心/.test(text);
}
function longSleeveEvidence(item:WardrobeClothing):boolean {
  const text=(item.name||'')+' '+(item.note||'');
  return LONG_SLEEVE_SUBTYPES.includes(item.subtypeId||'') ||
    (item.armCoverage!==undefined&&item.armCoverage>=0.85) ||
    /袖长\s*[:：]\s*长袖|长袖/.test(text);
}
function itemText(item:WardrobeClothing):string {return (item.name||'')+' '+(item.note||'');}
function isThermalLowerBase(item:WardrobeClothing):boolean {
  return item.layerRole==='lowerBase'||item.subtypeId==='thermal_leggings'||
    /秋裤|秋衣裤|保暖内搭/.test(itemText(item));
}
function isThermalUpperBase(item:WardrobeClothing):boolean {
  return item.layerRole==='skin'||item.subtypeId==='thermal_top'||
    /保暖内衣|发热衣|保暖打底/.test(itemText(item));
}
function isMidUpper(item:WardrobeClothing):boolean {
  return item.layerRole==='mid'||
    ['knit_top','sweater','sweatshirt','hoodie'].includes(item.subtypeId||'')||
    /毛衣|针织|卫衣|抓绒上衣|开衫/.test(itemText(item));
}
function eligible(item: WardrobeClothing, garment: Garment, role: string): boolean {
  const category = role === 'base' ? 'top' : role === 'outer' ? 'outer' :
    role === 'bottoms' ? 'bottom' : 'shoes';
  if (item.status === 'unavailable' || item.category !== category) return false;
  const id = garment.categoryId;
  if(role==='base') {
    if(id==='shortSleeve') {
      if(!shortSleeveEvidence(item)||isMidUpper(item)||isThermalUpperBase(item))return false;
    } else if(id==='longSleeve') {
      if(!longSleeveEvidence(item)||isMidUpper(item)||isThermalUpperBase(item))return false;
    } else if(id==='thermalBase') {
      if(!isThermalUpperBase(item))return false;
    } else if(id==='warmMidLayer') {
      if(!isMidUpper(item))return false;
    }
  }
  if(role==='bottoms') {
    if(id==='thermalLeggings'&&!isThermalLowerBase(item))return false;
    if(id!=='thermalLeggings'&&isThermalLowerBase(item))return false;
  }
  if (id === 'shortSleeve' || id === 'lightTrousers' || id === 'thinOuter') {
    if (item.warmth !== '薄款') return false;
  } else if (id === 'longSleeve' || id === 'mediumOuter') {
    if (item.warmth !== '适中') return false;
  } else if (id === 'trousers') {
    if (item.warmth === '薄款') return false;
  } else if (id === 'warmTrousers' || id === 'thickOuter') {
    if (item.warmth !== '厚款') return false;
  } else if (id === 'warmMidLayer') {
    if (item.warmth === '薄款') return false;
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
      const displayRole=target.categoryId==='thermalBase'?'保暖内搭':
      target.categoryId==='warmMidLayer'?'保暖中间层':
      target.categoryId==='thermalLeggings'?'裤装内搭':
      group.role==='bottoms'?'外穿下装':group.title;
      slots.push({
        key: group.role + '-' + i,
        role: displayRole,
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
