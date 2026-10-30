import {LayerGarment, LayerRole, LegacyWardrobeItem, Zone} from './layered-types';

const ROLE_ZONE: {[k: string]: Zone} = {
  skin: 'upper', base: 'upper', mid: 'upper', insulation: 'upper', shell: 'upper',
  lowerBase: 'lower', lowerOuter: 'lower', lowerShell: 'lower', shoes: 'feet'
};
const ROLE_ORDER: {[k: string]: number} = {
  skin: 0, base: 1, mid: 2, insulation: 3, shell: 4,
  lowerBase: 0, lowerOuter: 1, lowerShell: 2, shoes: 0
};
const ROLE_LIMIT: {[k: string]: number} = {
  skin: 1, base: 2, mid: 3, insulation: 2, shell: 1,
  lowerBase: 1, lowerOuter: 1, lowerShell: 1, shoes: 1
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
// Defaults reflect only tags explicitly supplied by the user. In particular,
// we do not infer water or wind protection from item names or photographs.
export function upgradeWardrobe(items: LegacyWardrobeItem[]): LayerGarment[] {
  const result: LayerGarment[] = [];
  for (const item of items) {
    const warmth = item.warmth === '厚款' ? 2.35 : item.warmth === '薄款' ? 0.75 : 1.45;
    const bulk = item.warmth === '厚款' ? 1.9 : item.warmth === '薄款' ? 0.65 : 1.15;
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
    if (item.layerRole !== undefined) role = item.layerRole;
    const zone = ROLE_ZONE[role];
    if (zone === undefined) continue;
    const cap = role === 'skin' || role === 'lowerBase' ? 0 :
      role === 'shell' || role === 'lowerShell' ? 5 :
      role === 'insulation' ? 3.8 : role === 'shoes' ? 0 :
      role === 'mid' ? 2.4 : role === 'lowerOuter' ? 2.2 : 1.2;
    result.push({
      id: item.id, name: item.name, zone, role,
      warmth: Math.max(0,finiteOr(item.warmthUnits, warmth)),
      bulk: Math.max(0,finiteOr(item.bulk, bulk)),
      maxInnerBulk: Math.max(0,finiteOr(item.maxInnerBulk,cap)),
      carryUnits: Math.max(0,finiteOr(item.carryUnits,bulk)),
      breathability: item.breathability !== undefined ? item.breathability : 0.5, // unknown: neutral heuristic
      armCoverage: item.armCoverage,
      legCoverage: item.legCoverage,
      footCoverage: item.footCoverage,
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
  const counts: {[k: string]: number} = {};
  const sorted = items.slice().sort(layerCompare);
  let innerBulk = 0;
  for (const g of sorted) {
    if (g.zone !== zone || ROLE_ZONE[g.role] !== zone) return false;
    counts[g.role] = (counts[g.role] || 0) + 1;
    if (counts[g.role] > ROLE_LIMIT[g.role]) return false;
    if (g.maxInnerBulk + 1e-9 < innerBulk) return false;
    innerBulk += g.bulk;
  }
  // Lower outer garments and shoes may not be duplicated.
  return true;
}

export function validOutfit(items: LayerGarment[]): boolean {
  return compatibleZone(items.filter(g=>g.zone==='upper'),'upper') &&
    compatibleZone(items.filter(g=>g.zone==='lower'),'lower') &&
    compatibleZone(items.filter(g=>g.zone==='feet'),'feet');
}
