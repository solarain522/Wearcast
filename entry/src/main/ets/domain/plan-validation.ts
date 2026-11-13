import {assessComfort} from './comfort';
import {BodyRegion, DiaryEvaluation, GarmentCalibrationProfile, LayerGarment,
  LayeredOutfitPlan, PlanScene, PlannerPreference, PlanValidationReport,
  StressScenarioResult, ThermalDiaryEntry} from './layered-types';
const round=(n:number):number=>Math.round(n*100)/100;
type Variant=StressScenarioResult['id'];
const variants:Variant[]=['baseline','cooler','warmer','windier'];
function perturb(s:PlanScene,v:Variant):PlanScene {
  if(v==='cooler') return {...s,temperatureC:s.temperatureC===null?null:s.temperatureC-3};
  if(v==='warmer') return {...s,temperatureC:s.temperatureC===null?null:s.temperatureC+3};
  if(v==='windier'&&s.environment==='outdoor') return {...s,
    windSpeedMs:s.windSpeedMs===null?null:s.windSpeedMs+4};
  return s;
}
/** Bounded perturbation study of a fixed outfit path; not a weather ensemble.
 * Calls the *same* scorer as the planner to avoid divergent validation logic.
 */
export function validatePlannedOutfit(scenes:PlanScene[],preference:PlannerPreference,
  garments:LayerGarment[],timeline:LayeredOutfitPlan['timeline'],
  calibration?:GarmentCalibrationProfile):PlanValidationReport {
  const lookup=new Map(garments.map(g=>[g.id,g]));
  const worn=new Map(timeline.map(s=>[s.sceneId,s.wornIds]));
  const report:StressScenarioResult[]=[];
  const perScene=new Map<string,number[]>();
  const missingSceneData:{sceneId:string;fields:string[]}[]=[];
  for(const scene of scenes) {
    const fields:string[]=[];
    if(scene.temperatureC===null) fields.push('temperatureC');
    if(scene.temperatureSource==='apparentFallback') fields.push('temperatureC(air)');
    if(scene.environment==='outdoor'&&scene.windSpeedMs===null) fields.push('windSpeedMs');
    if(scene.environment==='outdoor'&&scene.precipitationProbability===null) fields.push('precipitationProbability');
    if(scene.relativeHumidityPct===undefined) fields.push('relativeHumidityPct');
    if(fields.length) missingSceneData.push({sceneId:scene.id,fields});
  }
  for(const variant of variants) {
    let peak=0,total=0,worstSceneId='';
    for(const scene of scenes) {
      const ids=worn.get(scene.id);
      if(ids===undefined||ids.some(id=>!lookup.has(id))) throw new Error('Plan references unknown garments or scenes');
      const selected=ids.map(id=>lookup.get(id)!);
      const cost=assessComfort(perturb(scene,variant),preference,selected).discomfort;
      const hours=Math.max(0.10,(Date.parse(scene.end)-Date.parse(scene.start))/3600000);
      total+=cost*hours;
      if(cost>peak||worstSceneId==='') {peak=cost;worstSceneId=scene.id;}
      const previous=perScene.get(scene.id)??[];
      previous.push(cost);perScene.set(scene.id,previous);
    }
    report.push({id:variant,peakDiscomfort:round(peak),
      discomfortHours:round(total),worstSceneId});
  }
  const sensitiveSceneIds:string[]=[];
  for(const scene of scenes) {
    const costs=perScene.get(scene.id)!;
    if(Math.max(...costs)-Math.min(...costs)>=1.5) sensitiveSceneIds.push(scene.id);
  }
  const compared=new Set(calibration?.entries.filter(e=>e.comparisons>0).map(e=>e.garmentId)??[]);
  const used=new Set(timeline.flatMap(t=>t.wornIds));
  const comparedItemCount=Array.from(used).filter(id=>compared.has(id)).length;
  return {
    scenarios:report,sensitiveSceneIds,missingSceneData,
    garmentEvidence:{comparedItemCount,totalComparedItems:used.size},
    limitations:[
      '温度±3℃、室外风速+4m/s是人为压力测试，不是预报误差区间',
      '热舒适分数仍为经验相对值，敏感性不等于真实舒适概率',
      '衣物热阻未实测；配对反馈只能调整相对排序，不能推出clo'
    ]
  };
}

/** Out-of-sample *field diary* audit. Only compare a report with the outfit
 * that was actually worn in that scene. No automatic learning or diagnosis.
 * The 2.5 cutoff is an engineering flag, not a calibrated discomfort threshold.
 */
export function evaluateThermalDiary(plan:LayeredOutfitPlan,
  diary:ThermalDiaryEntry[]):DiaryEvaluation {
  const byScene=new Map(plan.timeline.map(s=>[s.sceneId,s]));
  let skipped=0,mismatches=0;
  const observations:DiaryEvaluation['observations']=[];
  for(const record of diary) {
    const scene=byScene.get(record.sceneId);
    if(!scene||!Array.isArray(record.wornIds)||
      !['tooCold','slightlyCold','comfortable','slightlyHot','tooHot'].includes(record.sensation)||
      !(['overall','torso','arms','legs','feet'] as (BodyRegion|'overall')[]).includes(record.region)||
      record.wornIds.length!==scene.wornIds.length||
      record.wornIds.slice().sort().join('|')!==scene.wornIds.slice().sort().join('|')) {
      skipped++;continue;
    }
    const regionCosts=scene.comfort.regionalDiscomfort;
    const predicted=record.region==='overall'?scene.comfort.discomfort:
      record.region==='torso'?regionCosts.torso:
      record.region==='arms'?regionCosts.arms:
      record.region==='legs'?regionCosts.legs:regionCosts.feet;
    const reportedUncomfortable=record.sensation==='tooCold'||record.sensation==='tooHot';
    const predictedHigh=predicted>=2.5;
    // Neutral/mild observations are not labelled mismatch with uncertain model.
    const discrepancy=(record.sensation==='comfortable'&&predictedHigh)||
      (reportedUncomfortable&&!predictedHigh);
    if(discrepancy) mismatches++;
    observations.push({sceneId:record.sceneId,predictedDiscomfort:predicted,
      sensation:record.sensation,discrepancy});
  }
  return {entries:diary.length,comparable:observations.length,skipped,mismatches,observations};
}
