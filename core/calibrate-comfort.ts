import {PlannerPreference, ThermalCalibration, ThermalFeedback, BodyRegion} from './layered-types';

const ZERO_REGIONS = {torso:0,arms:0,legs:0,feet:0};
const REGIONS:BodyRegion[]=['torso','arms','legs','feet'];
function clamp(x:number,min:number,max:number):number {return Math.max(min,Math.min(max,x));}

/** Explicit, bounded personal feedback update. Never infer preference from photos.
 * An observed sensation is not a measurement of clothing insulation or room temperature.
 */
export function applyThermalFeedback(preference:PlannerPreference,
  feedback:ThermalFeedback):PlannerPreference {
  const steps:{[key:string]:number}={tooCold:0.30,slightlyCold:0.15,
    comfortable:0,slightlyHot:-0.15,tooHot:-0.30};
  const delta=steps[feedback.sensation];
  if(delta===undefined || (feedback.region!=='overall' && !REGIONS.includes(feedback.region))) {
    throw new Error('Invalid explicit thermal feedback');
  }
  const old=preference.calibration;
  const regions={
    torso:old?.regionalOffset.torso??ZERO_REGIONS.torso,
    arms:old?.regionalOffset.arms??ZERO_REGIONS.arms,
    legs:old?.regionalOffset.legs??ZERO_REGIONS.legs,
    feet:old?.regionalOffset.feet??ZERO_REGIONS.feet
  };
  let overall=old?.overallOffset??0;
  if(feedback.region==='overall') overall=clamp(overall+delta,-1.5,1.5);
  else regions[feedback.region]=clamp(regions[feedback.region]+delta,-1.2,1.2);
  const calibration:ThermalCalibration={
    overallOffset:Math.round(overall*100)/100,
    regionalOffset:regions,
    samples:Math.min(10000,(old?.samples??0)+1)
  };
  return {...preference,calibration};
}
