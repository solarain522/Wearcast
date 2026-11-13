import {LayerGarment, PlanScene, Zone} from './layered-types';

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
    scene.precipitationProbability>=0.5);
  return {windy:(scene.windSpeedMs!==null&&scene.windSpeedMs>=5)||
      (scene.windGustMs!==undefined&&scene.windGustMs>=8),
    wet,snow,highUV:scene.isDay!==false&&scene.uvIndex!==undefined&&scene.uvIndex>=6};
}

/** Shared risk penalty for candidate ranking and final comfort scoring. */
export function protectionForZone(scene:PlanScene,garments:LayerGarment[],zone:Zone):number {
  const exposure=weatherExposure(scene);
  if(scene.environment!=='outdoor') return 0;
  if(zone==='upper') return (exposure.windy&&!garments.some(g=>g.windproof)?1.4:0)+
    (exposure.wet&&!garments.some(g=>g.rainproof)?2.5:0);
  if(zone==='feet') return (exposure.wet&&!garments.some(g=>g.rainReady)?0.9:0)+
    (exposure.snow&&!garments.some(g=>g.rainReady)?0.4:0);
  return 0;
}
