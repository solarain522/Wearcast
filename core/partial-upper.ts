/** Partial real-wardrobe matching. This is explicitly upper-body only.
 * It never manufactures trousers/shoes or reports a whole-body comfort score.
 * Per-scene outfits are independent references, not an executable change timeline.
 */
import {assessComfort} from './comfort';
import {layeringPenalty,protectionForZone} from './weather-exposure';
import {compatibleZone} from './layering';
import {chooseCatalog,thermalGap} from './outfit-planner';
import {applyGarmentCalibration} from './garment-calibration';
import {LayerGarment, PlanRequest, PlanScene} from './layered-types';

export interface PartialUpperScene {
  sceneId: string;
  label: string;
  startTime: string;
  endTime: string;
  wornIds: string[];
  upperRelativeDiscomfort: number;
  warning?: string;
}
export interface PartialUpperPlan {
  scenes: PartialUpperScene[];
  missingZones: string[];
  limitations: string[];
}

function upperScore(scene: PlanScene, items: LayerGarment[], req: PlanRequest) {
  const comfort=assessComfort(scene,req.preference,items);
  let penalty=comfort.regionalDiscomfort.torso*0.7+
    comfort.regionalDiscomfort.arms*0.3+comfort.heatBurdenPenalty+layeringPenalty(scene,items);
  if(scene.environment==='outdoor') {
    penalty+=protectionForZone(scene,items,'upper');
  }
  if(scene.dressCode==='smartCasual'&&!items.some(g=>g.smartCasual)) penalty+=1.5;
  // All candidates for this scene lack the same lower-body and footwear
  // inputs, so their blended estimates can be compared within this scene.
  if(comfort.mixed) penalty=comfort.discomfort;
  // Tiny, deterministic tie-breaker prefers fewer, less bulky clothes.
  return {items,gap:thermalGap(scene,comfort,'upper'),
    score:penalty+0.018*items.reduce((sum,g)=>sum+g.carryUnits,0)+0.012*items.length};
}

export function planPartialUpper(req:PlanRequest):PartialUpperPlan|null {
  if(!req.scenes.length)return null;
  const excluded=new Set(req.excludedIds??[]);
  const calibrated=req.garmentCalibration?applyGarmentCalibration(req.garments,req.garmentCalibration):req.garments;
  const all=calibrated.filter(g=>g.status==='ready'&&!excluded.has(g.id));
  const upper=chooseCatalog(all.filter(g=>g.zone==='upper'),req.requiredIds,req.scenes,req.preference).catalog;
  if(!upper.length)return null;
  const combinations:LayerGarment[][]=[];
  for(let mask=1;mask<(1<<upper.length);mask++) {
    const worn=upper.filter((_,i)=>(mask&(1<<i))!==0);
    if(compatibleZone(worn,'upper'))combinations.push(worn);
  }
  if(!combinations.length)return null;
  const scenes:PartialUpperScene[]=[];
  for(const scene of req.scenes) {
    const sorted=combinations.map(items=>upperScore(scene,items,req))
      .sort((a,b)=>Number(!!a.gap)-Number(!!b.gap)||a.score-b.score||a.items.length-b.items.length||
        a.items.map(g=>g.id).join('|').localeCompare(b.items.map(g=>g.id).join('|')));
    const best=sorted[0];
    scenes.push({sceneId:scene.id,label:scene.label,startTime:scene.start,endTime:scene.end,
      wornIds:best.items.map(g=>g.id),upperRelativeDiscomfort:Math.round(best.score*100)/100,
      warning:best.gap==='cold'?'现有上装保暖不足，请补充保暖衣物':best.gap==='hot'?'现有上装过厚，请补充轻薄上衣':undefined});
  }
  const missingZones:string[]=[];
  if(!all.some(g=>g.role==='lowerOuter'||g.role==='lowerShell'))missingZones.push('下装');
  if(!all.some(g=>g.zone==='feet'))missingZones.push('鞋履');
  return {scenes,missingZones,limitations:[
    '仅比较已录入上装的相对保暖、透气、覆盖与叠穿兼容性；无法评价下装或鞋履的舒适度',
    '各时段推荐独立计算，尚未进行全天携带容量和穿脱动作的联合优化',
    '衣物属性为分类经验估计；照片无法可靠确定面料热阻、实际防风和防雨性能'
  ]};
}
