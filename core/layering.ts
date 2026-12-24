import {LayerGarment, LayerRole, LegacyWardrobeItem, Zone} from './layered-types';
import {estimateGarmentDefaults,LONG_LIMB_COVERAGE} from './garment-catalog';

const ROLE_ZONE: {[k: string]: Zone} = {
  skin: 'upper', base: 'upper', mid: 'upper', insulation: 'upper', shell: 'upper',
  lowerBase: 'lower', lowerOuter: 'lower', lowerShell: 'lower', shoes: 'feet'
};
const ROLE_ORDER: {[k: string]: number} = {
  skin: 0, base: 1, mid: 2, insulation: 3, shell: 4,
  lowerBase: 0, lowerOuter: 1, lowerShell: 2, shoes: 0
};
export function layerOrder(g: LayerGarment): number { return ROLE_ORDER[g.role]; }
export function layerCompare(a: LayerGarment, b: LayerGarment): number {
  const az = a.zone === 'upper' ? 0 : a.zone === 'lower' ? 1 : 2;
  const bz = b.zone === 'upper' ? 0 : b.zone === 'lower' ? 1 : 2;
  return az-bz || layerOrder(a)-layerOrder(b) || a.bulk-b.bulk || a.id.localeCompare(b.id);
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}
const WARMTH_INPUT_MAX = 12;
const ZONE_WARMTH_MAX: {[k: string]: number} = {upper:8,lower:4.5,feet:3.2};
// Persisted manual values use the wardrobe UI's 0–12 scale. Planner targets use
// different per-zone scales; catalog defaults are already in model units.
function calibratedWarmth(value: number | undefined, zone: Zone, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return Math.max(0,fallback);
  const bounded = Math.max(0,Math.min(WARMTH_INPUT_MAX,value));
  return bounded * ZONE_WARMTH_MAX[zone] / WARMTH_INPUT_MAX;
}
// Defaults reflect only tags explicitly supplied by the user. In particular,
// we do not infer water or wind protection from item names or photographs.
export function upgradeWardrobe(items: LegacyWardrobeItem[]): LayerGarment[] {
  const result: LayerGarment[] = [];
  for (const item of items) {
    const defaults = estimateGarmentDefaults(item.category,item.subtypeId,item.warmth,item.liningId);
    let role: LayerRole;
    if (item.category === 'top') {
      role = item.warmth === '厚款' ? 'insulation' : item.warmth === '适中' ? 'mid' : 'base';
    } else if (item.category === 'outer') {
      role = item.rainproof === true ? 'shell' : 'insulation';
    } else if (item.category === 'bottom') {
      role = 'lowerOuter';
    } else if (item.category === 'shoes') {
      role = 'shoes';
    } else {
      continue; // accessories will enter V2 after their effects are modelled
    }
    if (defaults.role !== undefined) role = defaults.role;
    if (item.layerRole !== undefined) role = item.layerRole;
    const zone = ROLE_ZONE[role];
    if (zone === undefined) continue;
    const roleCap = role === 'skin' || role === 'lowerBase' ? 0 :
      role === 'shell' || role === 'lowerShell' ? 5 :
      role === 'insulation' ? 3.8 : role === 'shoes' ? 0 :
      role === 'mid' ? 2.4 : role === 'lowerOuter' ? 2.2 : 1.2;
    result.push({
      id: item.id, name: item.name, zone, role, isOuter: item.category === 'outer',
      warmth: calibratedWarmth(item.warmthUnits,zone,defaults.warmth),
      bulk: Math.max(0,finiteOr(item.bulk,defaults.bulk)),
      maxInnerBulk: Math.max(0,finiteOr(item.maxInnerBulk,
        item.layerRole===undefined&&defaults.role===role&&defaults.innerCapacity!==undefined?
          defaults.innerCapacity:roleCap)),
      carryUnits: Math.max(0,finiteOr(item.carryUnits,finiteOr(item.bulk,defaults.bulk))),
      breathability: item.breathability !== undefined ? item.breathability : defaults.breathability,
      armCoverage: item.armCoverage !== undefined ? item.armCoverage :
        zone==='upper' ? defaults.coverage : undefined,
      legCoverage: item.legCoverage !== undefined ? item.legCoverage :
        zone==='lower' ? defaults.coverage : undefined,
      footCoverage: item.footCoverage !== undefined ? item.footCoverage :
        zone==='feet' ? defaults.coverage : undefined,
      changePrivacy: role === 'skin' || role === 'base' || role === 'lowerBase' ||
        role === 'lowerOuter' || role === 'shoes' ? 'private' : 'easy',
      windproof: item.windproof === true, rainproof: item.rainproof === true,
      rainReady: item.rainReady === true, smartCasual: item.smartCasual === true,
      status: item.status === 'unavailable' ? 'unavailable' : 'ready'
    });
  }
  return result;
}

// Feasibility, not a measured claim about the real garment's stretch/fit.
// A too-tight outer item cannot be worn over a bulky inner ensemble.
export function compatibleZone(items: LayerGarment[], zone: Zone): boolean {
  if (items.length === 0) return false;
  const roles = new Set<LayerRole>();
  const sorted = items.slice().sort(layerCompare);
  let innerBulk = 0;
  for (const g of sorted) {
    if (g.zone !== zone || ROLE_ZONE[g.role] !== zone) return false;
    if (roles.has(g.role)) return false;
    roles.add(g.role);
    if (g.maxInnerBulk + 1e-9 < innerBulk) return false;
    innerBulk += g.bulk;
  }
  // Keep a real top underneath outerwear, including jackets tagged as mid.
  // A skin layer can sit under another layer, but is not an outfit on its own.
  if(zone==='upper') {
    if(items.length===1 && roles.has('skin')) return false;
    if(items.every(g=>g.isOuter ?? (g.role==='shell'||g.role==='insulation'))) return false;
    if(roles.has('skin') && items.some(g=>g.role==='base' && (g.armCoverage??1)<LONG_LIMB_COVERAGE)) return false;
  }
  // Thermal leggings/base layers are underwear: they cannot satisfy a complete
  // lower-body outfit alone. Shell trousers are a valid outer layer.
  if(zone==='lower' && roles.has('lowerBase') &&
    !items.some(g=>g.role!=='lowerBase' && (g.legCoverage??1)>=LONG_LIMB_COVERAGE)) return false;
  return true;
}

export function validOutfit(items: LayerGarment[]): boolean {
  return compatibleZone(items.filter(g=>g.zone==='upper'),'upper') &&
    compatibleZone(items.filter(g=>g.zone==='lower'),'lower') &&
    compatibleZone(items.filter(g=>g.zone==='feet'),'feet');
}
