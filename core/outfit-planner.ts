import {assessComfort} from './comfort';
import {CLOSED_SHOE_COVERAGE,LONG_LIMB_COVERAGE} from './garment-catalog';
import {coveragePenalty,layeringPenalty,protectionForZone,rainCovered,umbrellaSuitable,weatherExposure,weatherGuidance} from './weather-exposure';
import {applyGarmentCalibration,validateGarmentCalibration} from './garment-calibration';
import {validatePlannedOutfit} from './plan-validation';
import {compatibleZone,layerCompare,layerOrder} from './layering';
import {BodyRegion, CarryAccessory, ComfortBreakdown, LayerGarment, LayeredOutfitPlan, PlanRequest,
  PlannedScene, PlannerPreference, PlanScene, Zone} from './layered-types';

interface State {mask:number; comfort:ComfortBreakdown;}
interface BeamNode {
  states:State[]; kit:number; peak:number; discomfort:number;
  actions:number; cost:number;
}
const BEAM_WIDTH=65;
const CHOICES_PER_SCENE=320;
// Do not let brief mild discomfort always dominate many hours of worse discomfort.
// Strong non-linear penalty begins only when estimated peak discomfort is large.
function peakCost(peak:number):number {
  const serious=Math.max(0,peak-2.5);
  return peak*6+serious*serious*25;
}
function bits(mask:number, catalog:LayerGarment[]):LayerGarment[] {
  return catalog.filter((_,i)=>(mask&(1<<i))!==0);
}
function ids(mask:number,catalog:LayerGarment[]):string[] {
  return bits(mask,catalog).sort(layerCompare).map(g=>g.id);
}
function carriedUnits(kit:number,worn:number,catalog:LayerGarment[]):number {
  return bits(kit&~worn,catalog).reduce((v,g)=>v+g.carryUnits,0);
}
function sumUnits(mask:number,catalog:LayerGarment[]):number {
  return bits(mask,catalog).reduce((v,g)=>v+g.carryUnits,0);
}
function needsColdCoverage(scene:PlanScene):boolean {
  return scene.environment==='outdoor' && scene.temperatureC!==null && scene.temperatureC<=12;
}
function coversZone(g:LayerGarment):boolean {
  return g.zone==='lower' ? (g.legCoverage??1)>=LONG_LIMB_COVERAGE :
    g.zone==='feet' ? (g.footCoverage??1)>=CLOSED_SHOE_COVERAGE : true;
}
// Preserve representation of layer roles and warmth ranges before beam search.
// Never infer waterproofing: only verified garment flags contribute protection.
export function chooseCatalog(items:LayerGarment[],requiredIds:string[]=[],scenes:PlanScene[]=[],
  preference:PlannerPreference={thermalBias:'neutral',carryCapacityUnits:5,actionCost:0.3}):
  {catalog:LayerGarment[];truncated:boolean} {
  const maxRole:{[key:string]:number}={
    skin:1,base:2,mid:2,insulation:3,shell:2,
    lowerBase:1,lowerOuter:2,lowerShell:1,shoes:3
  };
  // These caps also keep the bitmask search below 31 items.
  const limits:{[key:string]:number}={upper:9,lower:4,feet:2};
  const roles:string[]=['skin','base','mid','insulation','shell',
    'lowerBase','lowerOuter','lowerShell','shoes'];
  const pool=items.filter(g=>g.status==='ready').slice().sort((a,b)=>
    a.zone.localeCompare(b.zone)||layerOrder(a)-layerOrder(b)||a.id.localeCompare(b.id));
  const selected:LayerGarment[]=[];
  const chosenIds=new Set<string>();
  const count:{[key:string]:number}={};
  const zoned:{[key:string]:number}={};
  const requested=new Set(requiredIds);
  const wet=scenes.some(s=>weatherExposure(s).wet);
  const gusty=scenes.some(s=>weatherExposure(s).windy);
  const chilly=scenes.some(s=>s.temperatureC!==null&&s.temperatureC<10);
  const hot=scenes.some(s=>s.temperatureC!==null&&s.temperatureC>=24);
  function canAdd(g:LayerGarment):boolean {
    // Round-robin still reserves space for different roles. With an itinerary,
    // let extra trousers, shirts etc. use any remaining slots in their zone.
    return !chosenIds.has(g.id) && (scenes.length>0 || (count[g.role]||0)<maxRole[g.role]) &&
      (zoned[g.zone]||0)<limits[g.zone];
  }
  function add(g:LayerGarment):void {
    chosenIds.add(g.id);selected.push(g);
    count[g.role]=(count[g.role]||0)+1;
    zoned[g.zone]=(zoned[g.zone]||0)+1;
  }
  // Pin explicitly requested pieces first; they must not disappear due to
  // trimming. If there are more requested than the caps allow, caller rejects.
  for(const g of pool) if(requested.has(g.id)&&canAdd(g)) add(g);
  // Reserve a representative that fits the actual day before diversifying.
  // Legs and feet normally cannot change in public. Score the whole day,
  // including its worst exposure, not just the thinnest and thickest pieces.
  const dailyFit=new Map<string,number>();
  const needsCoverage=scenes.some(needsColdCoverage);
  for(const g of pool) {
    if(!scenes.length || (g.role!=='lowerOuter' && g.role!=='shoes')) continue;
    if(needsCoverage&&!coversZone(g)) {
      dailyFit.set(g.id,Number.NEGATIVE_INFINITY);
      continue;
    }
    let peak=0,total=0;
    for(const scene of scenes) {
      const c=assessComfort(scene,preference,[g]);
      const loss=g.zone==='lower'?c.regionalDiscomfort.legs*0.23+coveragePenalty(scene,[g],'lower'):
        c.regionalDiscomfort.feet*0.07+coveragePenalty(scene,[g],'feet')+protectionForZone(scene,[g],'feet');
      peak=Math.max(peak,loss);
      total+=loss;
    }
    dailyFit.set(g.id,-peak-total/scenes.length);
  }
  function candidateScore(g:LayerGarment):number {
    const peers=selected.filter(x=>x.role===g.role);
    if(peers.length===0 && dailyFit.has(g.id)) return dailyFit.get(g.id)!;
    const weatherFit=(wet&&(g.rainproof||g.rainReady)?2:0)+
      (gusty&&g.windproof?1.5:0)+(hot?g.breathability:0)+
      (chilly?g.warmth*0.10:0);
    if(peers.length===0) {
      // Select a useful representative of each role first, instead of
      // exhausting the total upper-body cap on heavy base layers.
      const group=pool.filter(x=>x.role===g.role);
      let low=Number.POSITIVE_INFINITY;
      let high=Number.NEGATIVE_INFINITY;
      for(const item of group){low=Math.min(low,item.warmth);high=Math.max(high,item.warmth);}
      const target=maxRole[g.role]>1&&group.length>1
        ? (chilly&&!hot?high:low)
        : (hot&&!chilly?low:chilly&&!hot?high:(low+high)/2);
      return weatherFit-Math.abs(g.warmth-target)*0.6;
    }
    let minDistance=Number.POSITIVE_INFINITY;
    for(const prev of peers) {
      const distance=Math.abs(g.warmth-prev.warmth)*2+
        Math.abs(g.breathability-prev.breathability)+
        (g.windproof!==prev.windproof?1.1:0)+
        (g.rainproof!==prev.rainproof?1.3:0)+
        (g.rainReady!==prev.rainReady?1.3:0)+
        Math.abs((g.armCoverage||0)-(prev.armCoverage||0))*0.4+
        Math.abs((g.legCoverage||0)-(prev.legCoverage||0))*0.4;
      minDistance=Math.min(minDistance,distance);
    }
    // Diversify the second/third item within each role; weather suitability
    // only breaks close comparisons rather than eliminating thin alternatives.
    return minDistance+weatherFit*0.1;
  }
  // Round-robin across roles, so shells and breathable options survive even
  // when the wardrobe contains many more sweaters or heavy coats.
  let changed=true;
  while(changed) {
    changed=false;
    for(const role of roles) {
      const choices=pool.filter(g=>g.role===role&&canAdd(g));
      if(choices.length===0)continue;
      // Pool order already breaks ties by ID. Score each item once per round.
      let best=choices[0],bestScore=candidateScore(best);
      for(let i=1;i<choices.length;i++) {
        const score=candidateScore(choices[i]);
        if(score>bestScore){best=choices[i];bestScore=score;}
      }
      add(best);changed=true;
    }
  }
  return {catalog:selected.sort(layerCompare),truncated:selected.length<pool.length};
}
function sceneLayeringCompatible(items:LayerGarment[],scene:PlanScene,zone:Zone):boolean {
  if(zone!=='upper'||scene.temperatureC===null||scene.temperatureC>=10)return true;
  const hasBase=items.some(g=>g.role==='skin'||g.role==='base');
  const hasInsulation=items.some(g=>g.role==='mid'||g.role==='insulation');
  return hasBase&&hasInsulation;
}
const ZONE_REGIONS:Record<Zone,BodyRegion[]>={upper:['torso','arms'],lower:['legs'],feet:['feet']};
const REGION_LABEL:Record<BodyRegion,string>={torso:'躯干',arms:'手臂',legs:'腿部',feet:'脚部'};
interface ThermalGaps {cold:Set<string>;hot:Set<string>;}
export function thermalGap(scene:PlanScene,score:ComfortBreakdown,zone:Zone,gaps?:ThermalGaps):'cold'|'hot'|null {
  let gap:'cold'|'hot'|null=null;
  for(const region of ZONE_REGIONS[zone]) {
    if(score.regionalDiscomfort[region]<3.5) continue;
    if(score.regionalWarmthBalance[region]<0) {
      gaps?.cold.add(REGION_LABEL[region]);
      gap='cold';
    }
    // Do not offer obvious winter-only outfits as a complete hot-weather plan.
    else if(scene.temperatureC!==null&&scene.temperatureC>=25&&
      (scene.environment==='outdoor'||score.regionalWarmthBalance[region]>=2)) {
      gaps?.hot.add(REGION_LABEL[region]);
      gap='hot';
    }
  }
  return gap;
}
function zoneStates(catalog:LayerGarment[],scene:PlanScene,preference:PlanRequest['preference'],
  zone:Zone,limit:number,gaps:ThermalGaps):number[] {
  const indices:number[]=[];
  const rejected:ThermalGaps={cold:new Set(),hot:new Set()};
  for(let i=0;i<catalog.length;i++) if(catalog[i].zone===zone) indices.push(i);
  const ranked:{mask:number;score:number;key:string}[]=[];
  for(let sub=1;sub<(1<<indices.length);sub++) {
    let mask=0;
    for(let k=0;k<indices.length;k++) if(sub&(1<<k)) mask|=(1<<indices[k]);
    const items=bits(mask,catalog);
    if(!compatibleZone(items,zone)||!sceneLayeringCompatible(items,scene,zone)) continue;
    // Explicitly short/open items cannot substitute for covering legs or feet
    // on a cold outing. Unknown coverage keeps the legacy fallback.
    if(needsColdCoverage(scene) && !items.some(coversZone)) {
      rejected.cold.add(zone==='lower'?'腿部':'脚部');
      continue;
    }
    const score=assessComfort(scene,preference,items);
    // Regional warmth depends only on pieces in that zone. Reject a severe
    // deficit before pruning, not after picking one winner for the whole day.
    if(thermalGap(scene,score,zone,rejected)) continue;
    let value=zone==='upper' ? score.regionalDiscomfort.torso*0.7 + score.regionalDiscomfort.arms*0.3 + score.heatBurdenPenalty :
      (zone==='lower' ? score.regionalDiscomfort.legs*0.23 : score.regionalDiscomfort.feet*0.07)+coveragePenalty(scene,items,zone);
    if(zone==='upper') {
      value+=protectionForZone(scene,items,'upper')+layeringPenalty(scene,items);
    }
    if(zone==='upper' && scene.dressCode==='smartCasual' && !items.some(g=>g.smartCasual)) value+=1.5;
    if(zone==='feet') value+=protectionForZone(scene,items,'feet');
    value+=0.018*sumUnits(mask,catalog) + 0.012*items.length;
    ranked.push({mask,score:value,key:ids(mask,catalog).join(',')});
  }
  if(!ranked.length) {
    rejected.cold.forEach(label=>gaps.cold.add(label));
    rejected.hot.forEach(label=>gaps.hot.add(label));
  }
  ranked.sort((a,b)=>a.score-b.score||a.key.localeCompare(b.key));
  return ranked.slice(0,limit).map(x=>x.mask);
}
function possibleStates(scene:PlanScene,pref:PlanRequest['preference'],catalog:LayerGarment[],
  gaps:ThermalGaps):State[] {
  const upper=zoneStates(catalog,scene,pref,'upper',20,gaps);
  const lower=zoneStates(catalog,scene,pref,'lower',8,gaps);
  const shoes=zoneStates(catalog,scene,pref,'feet',2,gaps);
  const result:State[]=[];
  for(const u of upper) for(const l of lower) for(const f of shoes) {
    const mask=u|l|f;
    const comfort=assessComfort(scene,pref,bits(mask,catalog));
    result.push({mask,comfort});
  }
  result.sort((a,b)=>a.comfort.discomfort-b.comfort.discomfort||
    sumUnits(a.mask,catalog)-sumUnits(b.mask,catalog)||a.mask-b.mask);
  return result.slice(0,CHOICES_PER_SCENE);
}
function permittedChange(previous:number,current:number,opportunity:PlanScene['changeOpportunity'],
  catalog:LayerGarment[]):boolean {
  const changed=previous^current;
  if(changed===0) return true;
  if(opportunity==='none') return false;
  for(let i=0;i<catalog.length;i++) if(changed&(1<<i)) {
    const item=catalog[i];
    if(item.changePrivacy==='fixed') return false;
    if(opportunity==='public' && item.changePrivacy==='private') return false;
    if(opportunity==='public') {
      // Public changing cannot access an inner layer through a *still-worn*
      // outer garment. Conservative approximation avoids impossible actions.
      for(let j=0;j<catalog.length;j++) {
        if(i===j || !(previous&(1<<j)) || !(current&(1<<j))) continue;
        const outer=catalog[j];
        if(outer.zone===item.zone && layerOrder(outer)>layerOrder(item)) return false;
      }
    }
  }
  return true;
}
function peakLoad(states:State[],kit:number,catalog:LayerGarment[]):number {
  let peak=0;
  for(const s of states) peak=Math.max(peak,carriedUnits(kit,s.mask,catalog)+(s.comfort.mixed?.stowUnits??0));
  return peak;
}
function loadCost(peak:number,preference:PlannerPreference):number {
  const target=preference.preferredCarryUnits;
  if(target===undefined) return 0;
  // Bounded preference, not a veto on carrying an important winter layer.
  return Math.min(1.5,0.18*peak+0.45*Math.max(0,peak-target));
}
function sceneReason(s:PlanScene,c:ComfortBreakdown):string {
  const origin=s.mixed?'混合活动 · 室外':s.environment==='outdoor'?'室外':'室内';
  const extra=c.protectionPenalty>0?'；部分防寒、风雨或着装要求尚未得到满足':'';
  return origin+' '+(s.temperatureC===null?'温度待确认':s.temperatureC+'℃')+
    '，按活动量与分层保暖需求调整衣物'+extra;
}
function noPlan(warnings:string[]):LayeredOutfitPlan {
  return {schemaVersion:2,engineVersion:'layered-v2.3-prototype',status:'unavailable',
    wardrobeItemIds:[],initialWornIds:[],initialCarriedIds:[],timeline:[],
    peakDiscomfort:0,totalActions:0,warnings};
}

/** Pure, deterministic V2 prototype. All clothing is brought at departure.
 *  It remains either worn or packed at every scene; no teleportation or storage.
 *  A bounded beam search is a heuristic, not an optimality proof.
 */
export function planLayeredOutfit(request:PlanRequest):LayeredOutfitPlan {
  const umbrella=request.umbrella;
  const plain=search(request);
  if(!umbrella||request.excludeUmbrella||!umbrella.id||!Number.isFinite(umbrella.carryUnits)||
    umbrella.carryUnits<0||umbrella.carryUnits>request.preference.carryCapacityUnits||
    request.excludedIds?.includes(umbrella.id)||request.garments.some(g=>g.id===umbrella.id)||
    !request.scenes.some(umbrellaSuitable)) return plain;
  // Compare two complete itineraries. Reserve the umbrella's volume even
  // before the first shower and after the last one.
  const packed=search(request,umbrella);
  return (packed.selectionCost??Infinity)<(plain.selectionCost??Infinity)?packed:plain;
}

function search(input:PlanRequest,umbrella?:CarryAccessory):LayeredOutfitPlan {
  const reserved=umbrella?.carryUnits??0;
  const extra=umbrella?[umbrella.id]:[];
  const request:PlanRequest={...input,
    preference:{...input.preference,carryCapacityUnits:input.preference.carryCapacityUnits-reserved},
    scenes:input.scenes.map(s=>({...s,umbrellaInUse:!!umbrella&&umbrellaSuitable(s)}))};
  const warnings:string[]=[];
  if(request.schemaVersion!==2 || request.scenes.length===0) return noPlan(['需要至少一个有效行程时段']);
  const scenes=request.scenes.slice().sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  const unique=new Set<string>();
  for(const s of scenes) {
    if(unique.has(s.id)||!Number.isFinite(Date.parse(s.start))||!Number.isFinite(Date.parse(s.end))||
      Date.parse(s.start)>=Date.parse(s.end)||
      (s.mixed!==undefined&&(s.environment!=='outdoor'||!Number.isFinite(s.mixed.indoorTemperatureC)||
        !Number.isFinite(s.mixed.durationMinutes)||!Number.isFinite(s.mixed.outdoorMinutes)||
        s.mixed.outdoorMinutes<=0||s.mixed.outdoorMinutes>=s.mixed.durationMinutes))||
      (s.temperatureC!==null&&!Number.isFinite(s.temperatureC))||
      (s.precipitationProbability!==null&&(s.precipitationProbability<0||s.precipitationProbability>1))||
      (s.windSpeedMs!==null&&(!Number.isFinite(s.windSpeedMs)||s.windSpeedMs<0))||
      (s.relativeHumidityPct!==undefined&&(!Number.isFinite(s.relativeHumidityPct)||s.relativeHumidityPct<0||s.relativeHumidityPct>100))||
      (s.metabolicRateMet!==undefined&&(!Number.isFinite(s.metabolicRateMet)||s.metabolicRateMet<0.8||s.metabolicRateMet>8))||
      (s.solarExposure!==undefined&&!['shade','partial','direct'].includes(s.solarExposure))||
      (s.temperatureSource!==undefined&&!['air','apparentFallback'].includes(s.temperatureSource))||
      [s.windGustMs,s.precipitationMm,s.rainMm,s.showersMm,s.snowfallCm,s.uvIndex].some(v=>
        v!==undefined&&(!Number.isFinite(v)||v<0))||
      (s.cloudCoverPct!==undefined&&(!Number.isFinite(s.cloudCoverPct)||s.cloudCoverPct<0||s.cloudCoverPct>100))||
      (s.apparentTemperatureC!==undefined&&!Number.isFinite(s.apparentTemperatureC)))
      return noPlan(['行程时间、天气或时段 ID 无效']);
    unique.add(s.id);
  }
  for(let i=1;i<scenes.length;i++) if(Date.parse(scenes[i].start)<Date.parse(scenes[i-1].end)) {
    return noPlan(['行程时段重叠；请将室内外活动拆成不重叠的连续场景']);
  }
  if(!Number.isFinite(request.preference.carryCapacityUnits)||request.preference.carryCapacityUnits<0||
    (request.preference.preferredCarryUnits!==undefined&&(!Number.isFinite(request.preference.preferredCarryUnits)||
      request.preference.preferredCarryUnits<0))||
    !Number.isFinite(request.preference.actionCost)||request.preference.actionCost<0) return noPlan(['个人携带容量或动作成本无效']);
  const cal=request.preference.calibration;
  if(cal!==undefined && (!Number.isFinite(cal.overallOffset)||Math.abs(cal.overallOffset)>1.5||
    !Number.isInteger(cal.samples)||cal.samples<0||cal.samples>10000||
    [cal.regionalOffset.torso,cal.regionalOffset.arms,
      cal.regionalOffset.legs,cal.regionalOffset.feet].some(x=>!Number.isFinite(x)||Math.abs(x)>1.2))) return noPlan(['个人冷热校准参数无效']);
  const excluded=new Set(request.excludedIds||[]);
  const knownIds=new Set<string>();
  for(const g of request.garments) {
    if(!g.id||knownIds.has(g.id)||!Number.isFinite(g.warmth)||!Number.isFinite(g.bulk)||
      !Number.isFinite(g.maxInnerBulk)||!Number.isFinite(g.carryUnits)||g.warmth<0||g.bulk<0||g.carryUnits<0||
      !Number.isFinite(g.breathability)||g.breathability<0||g.breathability>1||
      [g.armCoverage,g.legCoverage,g.footCoverage].some(x=>x!==undefined&&(!Number.isFinite(x)||x<0||x>1)))
      return noPlan(['衣物属性无效或存在重复 ID']);
    knownIds.add(g.id);
  }
  if(request.garmentCalibration!==undefined&&
    !validateGarmentCalibration(request.garmentCalibration,request.garments))
    return noPlan(['衣物相对保暖校准资料无效或与当前衣柜不匹配']);
  const calibrated=request.garmentCalibration===undefined?request.garments:
    applyGarmentCalibration(request.garments,request.garmentCalibration);
  const {catalog,truncated}=chooseCatalog(calibrated.filter(g=>!excluded.has(g.id)),request.requiredIds||[],scenes,request.preference);
  if(truncated) warnings.push('衣柜衣物较多，本次按层级、保暖跨度和防护属性选取部分候选，结果可能不是最优');
  for(const zone of ['upper','lower','feet']) if(!catalog.some(g=>g.zone===zone)) {
    return noPlan(['衣柜缺少可用的上装、下装或鞋履，无法生成完整真实衣物穿搭']);
  }
  const required=(request.requiredIds||[]).filter(id=>!extra.includes(id));
  if(required.some(id=>!catalog.some(g=>g.id===id))) return noPlan(['指定保留的衣物不存在、不可用或超出本次搜索范围']);
  const requiredMask=catalog.reduce((mask,g,i)=>required.includes(g.id)?mask|(1<<i):mask,0);
  if(scenes.some(s=>s.temperatureC===null)) warnings.push('部分时段温度未知，使用临时估计，需由用户确认');
  if(scenes.some(s=>s.temperatureSource==='apparentFallback')) warnings.push('部分时段使用体感温度代替缺失的气温，已禁用该时段的重复风寒和日照修正');
  if(scenes.some(s=>weatherExposure(s).highUV)) warnings.push('部分室外时段 UV 较高，请另行做好防晒；本模型没有衣物 UPF 评级');
  if(scenes.some(s=>s.environment==='outdoor' &&
    (s.windSpeedMs===null||s.precipitationProbability===null)))
    warnings.push('部分室外风雨数据缺失，防护判断可能不充分');
  // Durations weight accumulated discomfort. Peak exposure retains its own priority.
  const hours=scenes.map(s=>Math.max(0.10,(Date.parse(s.end)-Date.parse(s.start))/3600000));
  const gaps:ThermalGaps={cold:new Set(),hot:new Set()};
  const allStates=scenes.map(s=>possibleStates(s,request.preference,catalog,gaps));
  if(allStates.some(states=>states.length===0)) {
    if(scenes.some(s=>s.temperatureC!==null&&s.temperatureC<10) &&
      (!catalog.some(g=>g.zone==='upper'&&(g.role==='skin'||g.role==='base')) ||
       !catalog.some(g=>g.zone==='upper'&&(g.role==='mid'||g.role==='insulation'))))
      return noPlan(['低温场景缺少完整上半身分层：需要基础层（贴身层）和保暖中间层或保暖层']);
    if(catalog.some(g=>g.zone==='lower'&&g.role==='lowerBase')&&
      !catalog.some(g=>g.zone==='lower'&&(g.role==='lowerOuter'||g.role==='lowerShell')))
      return noPlan(['衣柜缺少可外穿下装：秋裤或保暖内搭不能单独作为完整裤装']);
    if(gaps.cold.size>0) return noPlan(['当前可用衣物在部分场景的局部保暖缺口较大：'+
      Array.from(gaps.cold).join('、')+'；请检查衣物覆盖、保暖量或排除设置']);
    if(gaps.hot.size>0) return noPlan(['高温时段可用衣物过厚：'+
      Array.from(gaps.hot).join('、')+'；请补充轻薄单品或检查保暖量']);
    return noPlan(['没有可穿的分层组合，检查衣物尺寸、版型或叠穿角色']);
  }
  let beam:BeamNode[]=[];
  for(const state of allStates[0]) {
    const kit=state.mask;
    beam.push({states:[state],kit,peak:state.comfort.discomfort,
      discomfort:state.comfort.discomfort*hours[0],actions:0,
      cost:peakCost(state.comfort.discomfort)+state.comfort.discomfort*hours[0]+(sumUnits(kit,catalog)+reserved)*0.025+
        loadCost(reserved+(state.comfort.mixed?.stowUnits??0),request.preference)});
  }
  beam.sort((a,b)=>a.cost-b.cost||a.kit-b.kit);
  beam=beam.slice(0,BEAM_WIDTH);
  for(let t=1;t<scenes.length;t++) {
    const next:BeamNode[]=[];
    for(const p of beam) {
      const prev=p.states[p.states.length-1];
      for(const choice of allStates[t]) {
        if(!permittedChange(prev.mask,choice.mask,scenes[t].changeOpportunity,catalog)) continue;
        const kit=p.kit|choice.mask;
        const states=p.states.concat([choice]);
        const load=peakLoad(states,kit,catalog);
        if(load>request.preference.carryCapacityUnits+1e-9) continue;
        const newActions=bits(prev.mask^choice.mask,catalog).length;
        const peak=Math.max(p.peak,choice.comfort.discomfort);
        const discomfort=p.discomfort+choice.comfort.discomfort*hours[t];
        const actions=p.actions+newActions;
        const cost=peakCost(peak)+discomfort+actions*request.preference.actionCost+
          (sumUnits(kit,catalog)+reserved)*0.025+loadCost(load+reserved,request.preference);
        next.push({states,kit,peak,discomfort,actions,cost});
      }
    }
    next.sort((a,b)=>a.cost-b.cost||a.actions-b.actions||a.kit-b.kit);
    // Same last outfit and kit share the future options: only retain better prefix.
    const seen=new Set<string>();
    beam=[];
    for(const n of next) {
      const key=n.kit+':'+n.states[n.states.length-1].mask;
      if(seen.has(key)) continue;
      seen.add(key);beam.push(n);
      if(beam.length===BEAM_WIDTH) break;
    }
    if(beam.length===0) return noPlan(['穿脱条件或背包容量无法满足全天行程；可增加更衣机会或携带容量']);
  }
  const eligible=beam.filter(node=>(node.kit&requiredMask)===requiredMask &&
    peakLoad(node.states,node.kit,catalog)<=request.preference.carryCapacityUnits+1e-9);
  eligible.sort((a,b)=>a.cost-b.cost||a.actions-b.actions||a.kit-b.kit);
  if(eligible.length===0) return noPlan(['指定保留衣物与全天舒适、穿脱或容量约束无法同时满足']);
  const winner=eligible[0];
  const timeline:PlannedScene[]=[];
  for(let i=0;i<scenes.length;i++) {
    const scene=scenes[i],state=winner.states[i];
    const previous=i===0?state.mask:winner.states[i-1].mask;
    const taken=bits(previous&~state.mask,catalog).sort((a,b)=>-layerCompare(a,b)).map(g=>g.id);
    const put=bits(state.mask&~previous,catalog).sort(layerCompare).map(g=>g.id);
    timeline.push({sceneId:scene.id,scene:scene.label,startTime:scene.start,endTime:scene.end,
      wornIds:ids(state.mask,catalog),carriedIds:ids(winner.kit&~state.mask,catalog).concat(extra),
      putOnIds:put,takeOffIds:taken,reason:sceneReason(scene,state.comfort),comfort:state.comfort});
  }
  // Protection penalties can dominate the score even at a comfortable
  // temperature. Give a specific action instead of suggesting more layers.
  const wetGaps=new Set<string>();
  const guidance=new Set<string>();
  const peakCarryUnits=peakLoad(winner.states,winner.kit,catalog)+reserved;
  if(request.preference.preferredCarryUnits!==undefined&&peakCarryUnits>request.preference.preferredCarryUnits+1e-9)
    guidance.add('已优先保证穿着与防护，预计携带量超过轻便目标，请预留收纳空间。');
  for(let i=0;i<scenes.length;i++) {
    const scene=scenes[i],mixed=scene.mixed;
    if(mixed) {
      const remove=timeline[i].comfort.mixed!.removeIndoorsIds.map(id=>catalog.find(g=>g.id===id)!.name);
      guidance.add(scene.label+'：共 '+mixed.durationMinutes+' 分钟，室外约 '+mixed.outdoorMinutes+
        ' 分钟，室内按 '+mixed.indoorTemperatureC+'℃ 估算。按室外搭配准备，'+
        (remove.length?'进屋后可脱下'+remove.join('、')+'，外出前穿回。':'室内外保持同一套穿着。'));
    }
    if(!weatherExposure(scene).wet) continue;
    const worn=bits(winner.states[i].mask,catalog);
    const covered=rainCovered(worn);
    for(const tip of weatherGuidance(scene,!!request.excludeUmbrella,!!request.excludeCyclingGear,covered))
      guidance.add(scene.label+'：'+tip);
    if(!scene.umbrellaInUse&&!covered) wetGaps.add('上装防雨');
    if(!worn.some(g=>g.zone==='feet'&&g.rainReady)) wetGaps.add('鞋履防湿');
  }
  if(wetGaps.size) warnings.unshift('有雨雪风险，尚未确认'+Array.from(wetGaps).join('、')+'能力，请核实相应防护。');
  if(timeline.some(x=>x.comfort.discomfort-x.comfort.protectionPenalty>=2.5))
    warnings.push('部分场景预计存在明显冷热不适；请调整衣物、场景温度或行程设置');
  if(timeline.some(x=>{
    const d=x.comfort.regionalDiscomfort;
    return Math.max(d.torso,d.arms,d.legs,d.feet)>=3.5;
  }))
    warnings.push('部分身体部位的局部不适较高，请核实衣物覆盖情况并考虑替换单品');
  if(timeline.some(x=>x.comfort.protectionPenalty>0)) warnings.push('部分场景的防寒、防风、防雨或着装要求不能由已确认属性的衣物完全满足');
  if(timeline.some(x=>x.comfort.confidence==='low')) warnings.push('部分天气或衣物覆盖信息未录入，局部舒适度估计可信度较低');
  const validation=validatePlannedOutfit(scenes,request.preference,catalog,timeline,request.garmentCalibration);
  if(validation.sensitiveSceneIds.length>0)
    warnings.push('部分场景对气温或风速变化敏感，需关注天气变化并准备穿脱备选方案');
  if(validation.garmentEvidence.comparedItemCount===0)
    warnings.push('本次衣物尚无同类对照穿着反馈，保暖值仍主要来自默认分类估计');
  warnings.push('穿搭采用经验保暖估算；天气变化测试不代表实际预报范围，也不保证全天舒适');
  return {schemaVersion:2,engineVersion:'layered-v2.3-prototype',
    status:warnings.length>1?'limited':'ok',wardrobeItemIds:ids(winner.kit,catalog).concat(extra),
    peakCarryUnits,selectionCost:winner.cost,guidance:Array.from(guidance),
    initialWornIds:timeline[0].wornIds.slice(),initialCarriedIds:timeline[0].carriedIds.slice(),
    timeline,peakDiscomfort:winner.peak,totalActions:winner.actions,validation,warnings};
}
