import {ComfortBreakdown, LayerGarment, PlanScene, PlannerPreference} from './layered-types';

function clamp(x: number, min: number, max: number): number {return Math.min(max, Math.max(min, x));}
function round(x: number): number {return Math.round(x*100)/100;}

// V2.1 is a deterministic engineering heuristic in *relative warmth units*.
// It must NOT be labelled clo, PMV, PPD, or "guaranteed comfortable".
function upperTarget(temp: number): number {
  if (temp <= -10) return 6.1;
  if (temp <= 0) return 5.2 + (0-temp)*0.09;
  if (temp <= 10) return 5.2-(temp*0.19);
  if (temp <= 20) return 3.3-(temp-10)*0.17;
  if (temp <= 28) return 1.6-(temp-20)*0.13;
  return 0.56;
}
function want(scene:PlanScene,p:PlannerPreference): {upper:number;lower:number} {
  const temp = scene.temperatureC === null ? (scene.environment==='indoor'?22:15) : scene.temperatureC;
  const bias = p.thermalBias==='coldSensitive'?0.5:p.thermalBias==='heatSensitive'?-0.5:0;
  const activity = scene.activity==='moderate'?-0.85:scene.activity==='light'?-0.30:0;
  const target = clamp(upperTarget(temp)+bias+activity,0.40,7.0);
  return {upper:target,lower:clamp(target*0.53+0.15,0.4,3.6)};
}
function ensembleWarmth(items:LayerGarment[],zone:'upper'|'lower'):number {
  const chosen = items.filter(g=>g.zone===zone);
  const base = chosen.reduce((s,g)=>s+g.warmth,0);
  // Mild diminishing-returns factor: don't pretend each layer adds linearly.
  return Math.max(0,base*(1-Math.min(0.18, Math.max(0,chosen.length-1)*0.045)));
}
function thermalLoss(actual:number,needed:number):number {
  const delta=actual-needed;
  return (delta>=0?1.2:1.0)*delta*delta;
}
export function assessComfort(scene:PlanScene, preference:PlannerPreference,
  worn:LayerGarment[]): ComfortBreakdown {
  const needed=want(scene,preference);
  const up=ensembleWarmth(worn,'upper');
  const down=ensembleWarmth(worn,'lower');
  let protection=0;
  if(scene.environment==='outdoor') {
    if((scene.windSpeedMs || 0)>=5 && !worn.some(g=>g.zone==='upper'&&g.windproof)) protection+=1.4;
    if((scene.precipitationProbability || 0)>=0.5) {
      if(!worn.some(g=>g.zone==='upper'&&g.rainproof)) protection+=2.5;
      if(!worn.some(g=>g.zone==='feet'&&g.rainReady)) protection+=0.9;
    }
  }
  if (scene.dressCode==='smartCasual' && !worn.some(g=>g.zone==='upper'&&g.smartCasual)) protection+=1.5;
  const discomfort=thermalLoss(up,needed.upper)+0.8*thermalLoss(down,needed.lower)+protection;
  return {upperNeed:round(needed.upper),upperProvided:round(up),
    lowerNeed:round(needed.lower),lowerProvided:round(down),
    discomfort:round(discomfort),protectionPenalty:round(protection)};
}
