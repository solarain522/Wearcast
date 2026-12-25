import {LayerGarment, PlanScene, Zone} from './layered-types';
import {CLOSED_SHOE_COVERAGE,LONG_LIMB_COVERAGE} from './garment-catalog';
import {CYCLING_WIND_MS,RAIN_PROBABILITY,STRONG_RAIN_MM} from './config';
import {layerOrder} from './layering';

export interface WeatherExposure {
  windy: boolean;
  wet: boolean;
  rain: boolean;
  heavyRain: boolean;
  snow: boolean;
  highUV: boolean;
}

/** Observed precipitation does not require a high predicted probability.
 * Isolated gusts signal outer-shell risk, NOT sustained cooling. Missing
 * precipitation is unknown; do not assume that a 0 value was observed.
 */
export function weatherExposure(scene:PlanScene):WeatherExposure {
  if(scene.environment!=='outdoor') return {windy:false,wet:false,rain:false,heavyRain:false,snow:false,highUV:false};
  const snow=(scene.snowfallCm!==undefined&&scene.snowfallCm>0)||scene.snowRisk===true;
  const liquid=(scene.rainMm!==undefined&&scene.rainMm>0)||
    (scene.showersMm!==undefined&&scene.showersMm>0);
  // Generic amount may be melted snow. Don't classify snow-only weather as rain.
  const amountWet=scene.precipitationMm!==undefined&&scene.precipitationMm>0;
  const rain=liquid||(!snow&&(amountWet||(scene.precipitationProbability!==null&&
    scene.precipitationProbability>=RAIN_PROBABILITY)));
  const heavyRain=rain&&Math.max(snow?0:scene.precipitationMm??0,(scene.rainMm??0)+(scene.showersMm??0))>=STRONG_RAIN_MM;
  return {windy:(scene.windSpeedMs!==null&&scene.windSpeedMs>=(scene.transport==='cycle'?CYCLING_WIND_MS:5))||
      (scene.windGustMs!==undefined&&scene.windGustMs>=8),
    wet:rain||snow,rain,heavyRain,snow,highUV:scene.isDay!==false&&scene.uvIndex!==undefined&&scene.uvIndex>=6};
}

export function umbrellaSuitable(scene:PlanScene):boolean {
  const risk=weatherExposure(scene);
  return risk.rain&&!risk.windy&&!risk.snow&&!risk.heavyRain&&scene.transport!=='cycle';
}

// A waterproof inner garment does not protect the coat worn over it.
export function rainCovered(garments:LayerGarment[]):boolean {
  let outer:LayerGarment|undefined;
  for(const g of garments) if(g.zone==='upper'&&(!outer||layerOrder(g)>layerOrder(outer))) outer=g;
  return outer?.rainproof===true;
}

export function weatherGuidance(scene:PlanScene,excludeUmbrella:boolean,excludeCyclingGear:boolean,covered:boolean):string[] {
  const risk=weatherExposure(scene);
  if(!risk.wet) return [];
  const tips:string[]=[];
  if(risk.snow) tips.push((risk.rain?'雨雪混合，注意外层防湿，':'有降雪风险，')+
    '优先选择保暖防湿的包覆鞋，核实鞋底防滑性，留意积雪结冰。');
  if(scene.transport==='cycle') {
    tips.push(excludeCyclingGear||!risk.rain?'骑行勿撑伞，路面湿滑时考虑改乘公共交通。':
      '骑行勿撑伞，请使用贴合的骑行防雨装备，路滑时考虑改乘公共交通。');
  }
  if(risk.heavyRain) tips.push('小时雨量较大，优先防雨外层和防湿鞋，避免只靠雨伞。');
  if(risk.windy&&risk.rain&&scene.transport!=='cycle') tips.push('风雨较强，优先贴合的防风防雨外层，不建议撑伞。');
  if(umbrellaSuitable(scene)) {
    const when=scene.transport==='car'?'上下车步行时':scene.transport==='transit'?'候车和换乘时':'步行时';
    if(scene.umbrellaInUse) tips.push(when+'遇雨可使用随身雨伞，注意鞋履防湿。');
    else if(covered) tips.push(when+'可能遇雨，已选用你确认过防雨的外层。');
    else if(!excludeUmbrella) tips.push(when+'可能遇雨，请确认外层防雨或另备雨伞。');
    else tips.push(when+'可能遇雨，请确认外层防雨。');
  }
  return tips;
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
    const canUseUmbrella=scene.umbrellaInUse&&umbrellaSuitable(scene);
    const wetCost=canUseUmbrella?0:exposure.heavyRain?3.5:scene.transport==='cycle'?3:
      scene.transport==='car'&&!exposure.snow?1.2:2.5;
    return (exposure.windy&&!garments.some(g=>g.windproof)?1.4:0)+
      (exposure.wet&&!rainCovered(garments)?wetCost:0)+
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
