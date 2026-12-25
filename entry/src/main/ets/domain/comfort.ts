import {BodyRegion, ComfortBreakdown, LayerGarment, PlanScene, PlannerPreference, Zone} from './layered-types';
import {coveragePenalty,layeringPenalty,protectionForZone} from './weather-exposure';
import {compatibleZone,layerCompare} from './layering';

const clamp=(x:number,lo:number,hi:number):number=>Math.max(lo,Math.min(hi,x));
const round=(x:number):number=>Math.round(x*100)/100;
const regions:BodyRegion[]=['torso','arms','legs','feet'];

// Relative warmth targets, inherited from V2.1. DO NOT interpret as clo, PMV or PPD.
function upperTarget(t:number):number {
  // Continue the cold curve below -10°C, tapering before the model ceiling.
  if(t<=-10) return 6.1+Math.min(1.2,(-10-t)*0.075);
  if(t<=0) return 5.2-t*0.09;
  if(t<=10) return 5.2-t*0.19;
  if(t<=20) return 3.3-(t-10)*0.17;
  if(t<=28) return 1.6-(t-20)*0.13;
  return 0.56;
}
function activityMet(s:PlanScene):number {
  return s.metabolicRateMet??(s.activity==='moderate'?3.0:s.activity==='light'?1.8:1.2);
}
/** Optional radiation/humidity effects are deliberately small, empirical proxies.
 * Wind is represented through dynamic insulation reduction and outdoor demand.
 * This is NOT UTCI, operative temperature, SET, or a wind-chill formula.
 */
function sceneEffects(s:PlanScene):{temp:number;wind:number;met:number;hotHumid:boolean} {
  const measured=s.temperatureC??(s.environment==='indoor'?22:15);
  const apparentFallback=s.temperatureSource==='apparentFallback';
  // Apparent temperature may already incorporate wind/humidity; avoid double counting.
  const wind=s.environment==='outdoor'&&!apparentFallback?s.windSpeedMs??0:0;
  const solar=s.environment==='outdoor'&&!apparentFallback?
    (s.solarExposure==='direct'?2:s.solarExposure==='partial'?0.8:0):0;
  const humid=!apparentFallback&&s.relativeHumidityPct!==undefined&&measured>=24&&s.relativeHumidityPct>70?
    Math.min(0.7,(s.relativeHumidityPct-70)*0.024):0;
  return {temp:measured+solar+humid,wind,met:activityMet(s),
    hotHumid:s.relativeHumidityPct!==undefined&&s.relativeHumidityPct>=70&&measured>=24};
}
function coverage(g:LayerGarment,region:BodyRegion):number {
  if(region==='torso') return g.zone==='upper'?1:0;
  if(region==='arms') return g.zone==='upper'?(g.armCoverage??0.75):0;
  if(region==='legs') return g.zone==='lower'?(g.legCoverage??0.85):0;
  return g.zone==='feet'?(g.footCoverage??0.9):0;
}
function zoneWarmth(items:LayerGarment[],zone:Zone,region:BodyRegion,wind:number,met:number):number {
  const chosen=items.filter(g=>g.zone===zone);
  const raw=chosen.reduce((sum,g)=>sum+g.warmth*coverage(g,region),0);
  const layers=Math.max(0,chosen.length-1);
  // Diminishing-returns proxy for compressed and shared air gaps.
  const layeringFactor=1-Math.min(0.19,layers*0.045);
  const windproof=chosen.some(g=>g.windproof);
  // Air penetration & motion reduce effective insulation (direction consistent
  // with ISO 9920); coefficients are not copied from / compliant with ISO 9920.
  const windLoss=windproof?Math.min(0.07,Math.max(0,wind-3)*0.008):
    Math.min(0.27,Math.max(0,wind-2)*0.035);
  const motionLoss=Math.min(0.10,Math.max(0,met-1.2)*0.035);
  return Math.max(0,raw*layeringFactor*(1-windLoss)*(1-motionLoss));
}
function squareLoss(provided:number,need:number):number {
  const error=provided-need;
  return (error>=0?1.30:1.0)*error*error;
}
// In freezing outdoor segments, a long indoor stay should not outweigh
// concentrated cold on the legs and feet. Allow a small deficit for layering.
function coldExtremities(scene:PlanScene,legs:number,feet:number):number {
  if(scene.environment!=='outdoor'||scene.temperatureC===null) return 0;
  const exposure=clamp((-5-scene.temperatureC)/10,0,1);
  return exposure*(0.45*Math.max(0,legs-0.6)**2+0.6*Math.max(0,feet-0.45)**2);
}
function target(s:PlanScene,p:PlannerPreference,effects:{temp:number;wind:number;met:number}) {
  const bias=p.thermalBias==='coldSensitive'?0.5:p.thermalBias==='heatSensitive'?-0.5:0;
  const user=p.calibration;
  const windNeed=s.environment==='outdoor'?Math.min(0.65,Math.max(0,effects.wind-3)*0.065):0;
  const base=clamp(upperTarget(effects.temp)+bias+(user?.overallOffset??0)-
    Math.max(0,effects.met-1.2)*0.54+windNeed,0.35,7.5);
  return {
    torso:clamp(base+(user?.regionalOffset.torso??0),0.25,8),
    arms:clamp(base*0.82+(user?.regionalOffset.arms??0),0.2,7),
    legs:clamp(base*0.53+0.15+(user?.regionalOffset.legs??0),0.35,4.5),
    feet:clamp(base*0.30+0.25+(user?.regionalOffset.feet??0),0.3,3.2)
  };
}
function singleComfort(scene:PlanScene,preference:PlannerPreference,
  worn:LayerGarment[]):ComfortBreakdown {
  const e=sceneEffects(scene);
  const need=target(scene,preference,e);
  const have={
    torso:zoneWarmth(worn,'upper','torso',e.wind,e.met),
    arms:zoneWarmth(worn,'upper','arms',e.wind,e.met),
    legs:zoneWarmth(worn,'lower','legs',e.wind,e.met),
    feet:zoneWarmth(worn,'feet','feet',e.wind,e.met)
  };
  const regional={torso:0,arms:0,legs:0,feet:0};
  for(const r of regions) regional[r]=round(squareLoss(have[r],need[r]));
  // Feet are modelled separately rather than assumed warm when upper/lower are warm.
  const thermal=regional.torso*0.50+regional.arms*0.20+
    regional.legs*0.23+regional.feet*0.07+
    coldExtremities(scene,need.legs-have.legs,need.feet-have.feet)+
    coveragePenalty(scene,worn,'lower')+coveragePenalty(scene,worn,'feet');
  let protection=0;
  if(scene.environment==='outdoor') {
    protection+=protectionForZone(scene,worn.filter(g=>g.zone==='upper'),'upper');
    protection+=protectionForZone(scene,worn.filter(g=>g.zone==='feet'),'feet');
  }
  if(scene.dressCode==='smartCasual'&&!worn.some(g=>g.zone==='upper'&&g.smartCasual)) protection+=1.5;
  // Breathability is a tagged estimate, not a measured permeability index.
  const upper=worn.filter(g=>g.zone==='upper');
  const bottleneck=upper.length?Math.min(...upper.map(g=>g.breathability)):1;
  const heatPotential=Math.max(0,e.temp-22)*0.06+Math.max(0,e.met-1.7)*0.12;
  const heatBurden=heatPotential*(1-bottleneck)*Math.min(1.6,0.5+upper.length*0.15)*
    (e.hotHumid?1.25:1);
  const completeScene=scene.temperatureC!==null&&scene.temperatureSource!=='apparentFallback'&&
    (scene.environment==='indoor'||scene.windSpeedMs!==null)&&
    scene.relativeHumidityPct!==undefined;
  const completeGarments=worn.every(g=>g.zone==='upper'?g.armCoverage!==undefined:
    g.zone==='lower'?g.legCoverage!==undefined:g.footCoverage!==undefined);
  return {upperNeed:round(need.torso),upperProvided:round(have.torso),
    lowerNeed:round(need.legs),lowerProvided:round(have.legs),
    feetNeed:round(need.feet),feetProvided:round(have.feet),
    regionalDiscomfort:regional,regionalWarmthBalance:{torso:round(have.torso-need.torso),
      arms:round(have.arms-need.arms),legs:round(have.legs-need.legs),
      feet:round(have.feet-need.feet)},effectiveTemperatureC:round(e.temp),
    heatBurdenPenalty:round(heatBurden),
    discomfort:round(thermal+heatBurden+protection+layeringPenalty(scene,upper)),protectionPenalty:round(protection),
    confidence:completeScene&&completeGarments?'medium':'low'};
}

/** Keep outdoor regional balances for hard cold/heat checks. Only the search
 * cost blends both environments; never average air temperatures or invent
 * timed changes. Only accessible outer layers may be removed on entry. */
export function assessComfort(scene:PlanScene,preference:PlannerPreference,
  worn:LayerGarment[]):ComfortBreakdown {
  const outside=singleComfort(scene,preference,worn);
  const mixed=scene.mixed;
  if(!mixed||scene.environment!=='outdoor') return outside;
  const indoors:PlanScene={id:scene.id,label:scene.label,start:scene.start,end:scene.end,
    environment:'indoor',temperatureC:mixed.indoorTemperatureC,windSpeedMs:null,precipitationProbability:null,
    activity:scene.activity,changeOpportunity:'public',dressCode:scene.dressCode};
  const upper=worn.filter(g=>g.zone==='upper').sort(layerCompare);
  const rest=worn.filter(g=>g.zone!=='upper');
  const fraction=mixed.outdoorMinutes/mixed.durationMinutes;
  let best=singleComfort(indoors,preference,worn).discomfort;
  let stowUnits=0,units=0;
  const removed:string[]=[];
  let removeIndoorsIds:string[]=[];
  while(upper.length>1) {
    const g=upper.pop()!;
    units+=g.carryUnits;
    if(g.changePrivacy!=='easy'||units>preference.carryCapacityUnits+1e-9||!compatibleZone(upper,'upper')) break;
    removed.push(g.id);
    const indoor=singleComfort(indoors,preference,upper.concat(rest)).discomfort;
    if(indoor+0.05*removed.length<best+0.05*removeIndoorsIds.length) {
      best=indoor;stowUnits=units;removeIndoorsIds=removed.slice();
    }
  }
  const thermal=Math.max(0,outside.discomfort-outside.protectionPenalty);
  // A brief but very cold exposure still matters. Rain, wind and verified
  // protection requirements remain active even for a short outdoor portion.
  const blended=thermal*fraction+best*(1-fraction);
  const coldReserve=0.25*(1-fraction)*Math.max(0,thermal-best);
  return {...outside,confidence:'low',
    discomfort:round(outside.protectionPenalty+blended+coldReserve),
    mixed:{outdoorDiscomfort:outside.discomfort,indoorDiscomfort:best,removeIndoorsIds,stowUnits}};
}
