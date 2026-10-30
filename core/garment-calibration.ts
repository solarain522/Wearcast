import {GarmentCalibrationProfile, GarmentCalibrationEntry, GarmentComparison,
  LayerGarment} from './layered-types';

const LIMIT = 0.8; // in RELATIVE warmth units, never clo
const clamp=(n:number,lo:number,hi:number):number=>Math.max(lo,Math.min(hi,n));
const round=(n:number):number=>Math.round(n*1000)/1000;

/** Apply user-supplied *comparative* evidence, not inferred warmth from a photo.
 * A comparison is eligible only when user affirms similar conditions, same
 * garment role, and a one-item swap. No objective thermal resistance is measured.
 * Store the returned profile locally; updating clothes is not destructive.
 */
export function recordGarmentComparison(items:LayerGarment[],
  previous:GarmentCalibrationProfile,comparison:GarmentComparison):GarmentCalibrationProfile {
  if(!comparison.comparableConditions) throw new Error('Comparison requires comparable conditions');
  if(comparison.firstId===comparison.secondId) throw new Error('Garments must differ');
  if(!['first','second','similar'].includes(comparison.warmer)||
    !['slight','clear'].includes(comparison.strength)) throw new Error('Invalid comparison');
  const first=items.find(x=>x.id===comparison.firstId);
  const second=items.find(x=>x.id===comparison.secondId);
  if(!first||!second||first.zone!==second.zone||first.role!==second.role) {
    throw new Error('Only garments with the same layer role can be compared');
  }
  if(!validateGarmentCalibration(previous,items)) throw new Error('Invalid prior calibration');
  const current=new Map<string,GarmentCalibrationEntry>();
  for(const e of previous.entries) current.set(e.garmentId,{...e});
  const increment=(id:string,delta:number):void=>{
    const e=current.get(id)??{garmentId:id,offset:0,comparisons:0};
    const attenuation=1/Math.sqrt(1+e.comparisons/4);
    current.set(id,{garmentId:id,offset:round(clamp(e.offset+delta*attenuation,-LIMIT,LIMIT)),
      comparisons:Math.min(10000,e.comparisons+1)});
  };
  const step=comparison.strength==='clear'?0.24:0.12;
  // Even 'similar' records evidence without changing warmth ordering.
  const sign=comparison.warmer==='first'?1:comparison.warmer==='second'?-1:0;
  increment(first.id,sign*step/2);
  increment(second.id,-sign*step/2);
  return {entries:Array.from(current.values()).sort((a,b)=>a.garmentId.localeCompare(b.garmentId))};
}

export function validateGarmentCalibration(profile:GarmentCalibrationProfile,
  garments:LayerGarment[]):boolean {
  if(!profile||!Array.isArray(profile.entries)||profile.entries.length>10000) return false;
  const valid=new Set(garments.map(g=>g.id));
  const seen=new Set<string>();
  for(const e of profile.entries) {
    if(!e||!valid.has(e.garmentId)||seen.has(e.garmentId)||!Number.isFinite(e.offset)||
      Math.abs(e.offset)>LIMIT+1e-8||!Number.isInteger(e.comparisons)||e.comparisons<0||e.comparisons>10000)
      return false;
    seen.add(e.garmentId);
  }
  return true;
}
export function applyGarmentCalibration(garments:LayerGarment[],
  profile:GarmentCalibrationProfile):LayerGarment[] {
  if(!validateGarmentCalibration(profile,garments)) throw new Error('Invalid garment calibration');
  const byId=new Map(profile.entries.map(e=>[e.garmentId,e.offset]));
  return garments.map(g=>({...g,warmth:round(Math.max(0,g.warmth+(byId.get(g.id)??0)))}));
}
