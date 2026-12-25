import {LayerGarment, PlanScene, Zone} from './layered-types';
import {CLOSED_SHOE_COVERAGE,LONG_LIMB_COVERAGE} from './garment-catalog';
import {RAIN_PROBABILITY} from './config';

export interface WeatherExposure {
  windy: boolean;
  wet: boolean;
  snow: boolean;
  highUV: boolean;
}

/** Observed precipitation does not require a high predicted probability.
 * Isolated gusts signal outer-shell risk, NOT sustained cooling. Missing
 * precipitation is unknown; do not assume that a 0 value was observed.
 */
export function weatherExposure(scene:PlanScene):WeatherExposure {
  if(scene.environment!=='outdoor') return {windy:false,wet:false,snow:false,highUV:false};
  const snow=(scene.snowfallCm!==undefined&&scene.snowfallCm>0)||scene.snowRisk===true;
  const liquid=(scene.rainMm!==undefined&&scene.rainMm>0)||
    (scene.showersMm!==undefined&&scene.showersMm>0);
  // Generic amount may be melted snow. Don't classify snow-only weather as rain.
  const amountWet=scene.precipitationMm!==undefined&&scene.precipitationMm>0;
  const wet=liquid||amountWet||snow||(scene.precipitationProbability!==null&&
    scene.precipitationProbability>=RAIN_PROBABILITY);
  return {windy:(scene.windSpeedMs!==null&&scene.windSpeedMs>=5)||
      (scene.windGustMs!==undefined&&scene.windGustMs>=8),
    wet,snow,highUV:scene.isDay!==false&&scene.uvIndex!==undefined&&scene.uvIndex>=6};
}

// Supplement the small regional weights: thin long trousers and shorts are
// not interchangeable in cool weather. Taper instead of jumping at 12°C.
export function coveragePenalty(scene:PlanScene,items:LayerGarment[],zone:'lower'|'feet'):number {
  const garments=items.filter(g=>g.zone===zone);
  if(!garments.length || scene.temperatureC===null) return 0;
  const exposed=zone==='feet' ? garments.every(g=>(g.footCoverage??1)<CLOSED_SHOE_COVERAGE) :
    garments.every(g=>(g.legCoverage??1)<LONG_LIMB_COVERAGE);
  if(!exposed) return 0;
  const cool=Math.max(0,Math.min(1,(22-scene.temperatureC)/10));
  if(zone==='lower') return 0.55*cool;
  const wet=weatherExposure(scene).wet;
  return 0.30*cool+(wet?0.18:0);
}

/** Shared risk penalty for candidate ranking and final comfort scoring. */
export function protectionForZone(scene:PlanScene,garments:LayerGarment[],zone:Zone):number {
  const exposure=weatherExposure(scene);
  if(scene.environment!=='outdoor') return 0;
  if(zone==='upper') {
    // In cold outdoor scenes prefer an outer layer to equivalent stacks of
    // indoor tops. This is a soft preference, not proof of wind resistance.
    const cold=scene.temperatureC===null?0:Math.min(1,Math.max(0,(10-scene.temperatureC)/10));
    const hasOuter=garments.some(g=>g.isOuter || g.role==='insulation' || g.role==='shell');
    // Below 5°C a thin shell alone is a weaker substitute for an insulating coat.
    const insulation=garments.find(g=>g.role==='insulation');
    const insulated=insulation!==undefined;
    const outerPenalty=hasOuter?(insulated?0:Math.max(0,cold-0.5)):cold;
    // Weight the actual insulating layer in deep cold, not the number of
    // shirts underneath. Respect manual warmth and calibration, not the name.
    const freeze=Math.max(0,Math.min(1,(-(scene.temperatureC??0))/15));
    const insulationGap=Math.max(0,3.5-(insulation?.warmth??0));
    return (exposure.windy&&!garments.some(g=>g.windproof)?1.4:0)+
      (exposure.wet&&!garments.some(g=>g.rainproof)?2.5:0)+
      outerPenalty+0.35*freeze*insulationGap;
  }
  if(zone==='feet') return (exposure.wet&&!garments.some(g=>g.rainReady)?0.9:0)+
    (exposure.snow&&!garments.some(g=>g.rainReady)?0.4:0);
  return 0;
}

// These are outfit preferences, not missing protection. Keep them out of
// protectionPenalty so they do not trigger a false wind/rain advisory.
export function layeringPenalty(scene:PlanScene,upper:LayerGarment[]):number {
  const exposure=weatherExposure(scene);
  const skinOnly=upper.some(g=>g.role==='skin')&&!upper.some(g=>g.role!=='skin'&&!g.isOuter);
  const spareShell=!exposure.wet&&!exposure.windy&&upper.some(g=>g.role==='insulation')&&
    upper.some(g=>g.role==='shell');
  const shortBase=upper.some(g=>g.role==='base' && (g.armCoverage??1)<LONG_LIMB_COVERAGE);
  const cool=scene.environment==='outdoor'?Math.max(0,Math.min(1,(15-(scene.temperatureC??15))/15)):0;
  return (skinOnly?0.25:0)+(spareShell?0.12:0)+(shortBase?0.5*cool:0);
}
