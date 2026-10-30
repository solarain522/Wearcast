/** Partial real-wardrobe matching. This is explicitly upper-body only.
 * It never manufactures trousers/shoes or reports a whole-body comfort score.
 * Per-scene outfits are independent references, not an executable change timeline.
 */
import {assessComfort} from './comfort';
import {compatibleZone,layerCompare} from './layering';
import {LayerGarment, PlanRequest, PlanScene} from './layered-types';

export interface PartialUpperScene {
  sceneId: string;
  label: string;
  startTime: string;
  endTime: string;
  wornIds: string[];
  upperRelativeDiscomfort: number;
}
export interface PartialUpperPlan {
  scenes: PartialUpperScene[];
  missingZones: string[];
  limitations: string[];
}

function upperPenalty(scene: PlanScene, items: LayerGarment[], req: PlanRequest): number {
  const comfort=assessComfort(scene,req.preference,items);
  let penalty=comfort.regionalDiscomfort.torso*0.7+
    comfort.regionalDiscomfort.arms*0.3+comfort.heatBurdenPenalty;
  if(scene.environment==='outdoor') {
    if((scene.windSpeedMs??0)>=5&&!items.some(g=>g.windproof)) penalty+=1.4;
    if((scene.precipitationProbability??0)>=0.5&&!items.some(g=>g.rainproof)) penalty+=2.5;
  }
  if(scene.dressCode==='smartCasual'&&!items.some(g=>g.smartCasual)) penalty+=1.5;
  // Tiny, deterministic tie-breaker prefers fewer, less bulky clothes.
  return penalty+0.018*items.reduce((sum,g)=>sum+g.carryUnits,0)+0.012*items.length;
}

export function planPartialUpper(req:PlanRequest):PartialUpperPlan|null {
  if(!req.scenes.length)return null;
  const excluded=new Set(req.excludedIds??[]);
  const all=req.garments.filter(g=>g.status==='ready'&&!excluded.has(g.id));
  const upper=all.filter(g=>g.zone==='upper').sort(layerCompare).slice(0,10);
  if(!upper.length)return null;
  const combinations:LayerGarment[][]=[];
  for(let mask=1;mask<(1<<upper.length);mask++) {
    const worn=upper.filter((_,i)=>(mask&(1<<i))!==0);
    if(compatibleZone(worn,'upper'))combinations.push(worn);
  }
  if(!combinations.length)return null;
  const scenes:PartialUpperScene[]=[];
  for(const scene of req.scenes) {
    const sorted=combinations.map(items=>({items,score:upperPenalty(scene,items,req)}))
      .sort((a,b)=>a.score-b.score||a.items.length-b.items.length||
        a.items.map(g=>g.id).join('|').localeCompare(b.items.map(g=>g.id).join('|')));
    const best=sorted[0];
    scenes.push({sceneId:scene.id,label:scene.label,startTime:scene.start,endTime:scene.end,
      wornIds:best.items.map(g=>g.id),upperRelativeDiscomfort:Math.round(best.score*100)/100});
  }
  const missingZones:string[]=[];
  if(!all.some(g=>g.zone==='lower'))missingZones.push('下装');
  if(!all.some(g=>g.zone==='feet'))missingZones.push('鞋履');
  return {scenes,missingZones,limitations:[
    '仅比较已录入上装的相对保暖、透气、覆盖与叠穿兼容性；无法评价下装或鞋履的舒适度',
    '各时段推荐独立计算，尚未进行全天携带容量和穿脱动作的联合优化',
    '衣物属性为分类经验估计；照片无法可靠确定面料热阻、实际防风和防雨性能'
  ]};
}
