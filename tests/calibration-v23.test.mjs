import test from 'node:test';
import assert from 'node:assert/strict';
import {recordGarmentComparison,applyGarmentCalibration,validateGarmentCalibration}
  from '../build/core/garment-calibration.js';
import {validatePlannedOutfit,evaluateThermalDiary} from '../build/core/plan-validation.js';
import {upgradeWardrobe} from '../build/core/layering.js';
import {planLayeredOutfit} from '../build/core/outfit-planner.js';

const garments=()=>upgradeWardrobe([
  {id:'base',name:'基础长袖',category:'top',warmth:'薄款',layerRole:'base',armCoverage:1},
  {id:'mid1',name:'卫衣A',category:'top',warmth:'适中',layerRole:'mid',armCoverage:1},
  {id:'mid2',name:'卫衣B',category:'top',warmth:'适中',layerRole:'mid',armCoverage:1},
  {id:'coat',name:'羽绒服',category:'outer',warmth:'厚款',layerRole:'insulation',armCoverage:1},
  {id:'pants',name:'长裤',category:'bottom',warmth:'适中',legCoverage:1},
  {id:'shoes',name:'鞋',category:'shoes',warmth:'适中',footCoverage:1}
]);
const scene=(id,temp,env='outdoor',start='2026-12-01T07:00:00+08:00',end='2026-12-01T07:40:00+08:00')=>({
  id,label:id,start,end,environment:env,temperatureC:temp,
  windSpeedMs:env==='outdoor'?4:null,precipitationProbability:env==='outdoor'?0.1:null,
  relativeHumidityPct:55,activity:'light',changeOpportunity:'public',dressCode:'casual'
});
const pref={thermalBias:'neutral',carryCapacityUnits:9,actionCost:0.3};
const request=()=>({schemaVersion:2,garments:garments(),scenes:[scene('morning',6),
  scene('class',23,'indoor','2026-12-01T08:00:00+08:00','2026-12-01T17:00:00+08:00'),
  scene('evening',5,'outdoor','2026-12-01T18:00:00+08:00','2026-12-01T18:40:00+08:00')],preference:pref});

const compare=(warmer='first')=>({firstId:'mid1',secondId:'mid2',warmer,strength:'clear',comparableConditions:true});

test('Paired comparison adjusts relative units without modifying original items',()=>{
  const items=garments();
  const profile=recordGarmentComparison(items,{entries:[]},compare());
  const modified=applyGarmentCalibration(items,profile);
  assert.ok(modified.find(x=>x.id==='mid1').warmth>items.find(x=>x.id==='mid1').warmth);
  assert.ok(modified.find(x=>x.id==='mid2').warmth<items.find(x=>x.id==='mid2').warmth);
  assert.equal(items.find(x=>x.id==='mid1').warmth,1.45);
  assert.deepEqual(profile.entries.map(x=>x.comparisons),[1,1]);
});

test('Repeated comparisons have bounded and diminishing adjustments',()=>{
  const items=garments();
  let profile={entries:[]};
  for(let i=0;i<100;i++) profile=recordGarmentComparison(items,profile,compare());
  assert.equal(profile.entries.find(x=>x.garmentId==='mid1').offset,0.8);
  assert.equal(profile.entries.find(x=>x.garmentId==='mid2').offset,-0.8);
  assert.equal(profile.entries.find(x=>x.garmentId==='mid1').comparisons,100);
});

test('Similar comparison collects evidence without fabricating a difference',()=>{
  const p=recordGarmentComparison(garments(),{entries:[]},compare('similar'));
  assert.ok(p.entries.every(e=>e.offset===0&&e.comparisons===1));
});

test('Dissimilar environmental conditions are rejected',()=>{
  assert.throws(()=>recordGarmentComparison(garments(),{entries:[]},
    {...compare(),comparableConditions:false}),/comparable conditions/);
});

test('Comparisons across role or against an unknown garment are rejected',()=>{
  assert.throws(()=>recordGarmentComparison(garments(),{entries:[]},
    {...compare(),secondId:'pants'}),/same layer role/);
  assert.throws(()=>recordGarmentComparison(garments(),{entries:[]},
    {...compare(),secondId:'missing'}),/same layer role/);
});

test('Invalid, duplicated, nonfinite and stale calibration entries are rejected',()=>{
  const good={entries:[{garmentId:'mid1',offset:0.1,comparisons:1}]};
  assert.equal(validateGarmentCalibration(good,garments()),true);
  assert.equal(validateGarmentCalibration({entries:[...good.entries,...good.entries]},garments()),false);
  assert.equal(validateGarmentCalibration({entries:[{...good.entries[0],offset:NaN}]},garments()),false);
  assert.equal(validateGarmentCalibration({entries:[{...good.entries[0],offset:2}]},garments()),false);
  assert.equal(validateGarmentCalibration({entries:[{...good.entries[0],garmentId:'removed'}]},garments()),false);
});

test('Planner actually uses calibrated warmth values in comfort estimates',()=>{
  const r=request();
  const profile={entries:[{garmentId:'base',offset:0.6,comparisons:4}]};
  const baseline=planLayeredOutfit({...r,requiredIds:['base']});
  const calibrated=planLayeredOutfit({...r,requiredIds:['base'],garmentCalibration:profile});
  assert.notEqual(baseline.status,'unavailable');
  assert.notEqual(calibrated.status,'unavailable');
  // The single named base layer is in both plans, and its calibrated insulation
  // must flow through the planner into the actual comfort report.
  assert.ok(calibrated.timeline[0].wornIds.includes('base'));
  assert.ok(calibrated.validation.garmentEvidence.comparedItemCount>=1);
  assert.notEqual(calibrated.timeline[0].comfort.upperProvided,baseline.timeline[0].comfort.upperProvided);
});

test('Planner rejects malformed calibration instead of using it silently',()=>{
  const r=request();
  const plan=planLayeredOutfit({...r,garmentCalibration:{entries:[{garmentId:'mid1',offset:99,comparisons:1}]}});
  assert.equal(plan.status,'unavailable');
  assert.match(plan.warnings.join(),/校准/);
});

test('Planner includes four named perturbations and a fixed-path validation report',()=>{
  const r=request();
  const out=planLayeredOutfit(r);
  assert.notEqual(out.status,'unavailable');
  assert.equal(out.engineVersion,'layered-v2.3-prototype');
  assert.deepEqual(out.validation.scenarios.map(x=>x.id),['baseline','cooler','warmer','windier']);
  assert.ok(out.validation.scenarios.every(x=>x.discomfortHours>=0&&x.worstSceneId));
  assert.equal(out.validation.garmentEvidence.comparedItemCount,0);
  assert.ok(out.validation.limitations.some(x=>x.includes('概率')));
  assert.deepEqual(planLayeredOutfit(r),out);
});

test('Paired evidence is passed through to daily validation counts',()=>{
  const r=request();
  const p={entries:[{garmentId:'base',offset:0.12,comparisons:2},
    {garmentId:'mid2',offset:-0.12,comparisons:2}]};
  const out=planLayeredOutfit({...r,garmentCalibration:p});
  assert.notEqual(out.status,'unavailable');
  assert.ok(out.validation.garmentEvidence.comparedItemCount>=1);
});

test('Weather stress test changes discomfort without changing chosen wardrobe IDs',()=>{
  const r=request();
  const out=planLayeredOutfit(r);
  const before=out.timeline.map(s=>s.wornIds.slice());
  const report=validatePlannedOutfit(r.scenes,r.preference,r.garments,out.timeline);
  assert.equal(report.scenarios[0].peakDiscomfort,out.peakDiscomfort);
  assert.ok(report.scenarios.some(x=>x.discomfortHours!==report.scenarios[0].discomfortHours));
  assert.deepEqual(out.timeline.map(s=>s.wornIds),before);
});

test('Missing weather values are explicitly reported, not assigned a confidence probability',()=>{
  const r=request();
  const s={...r.scenes[0],temperatureC:null,windSpeedMs:null,relativeHumidityPct:undefined};
  const out=planLayeredOutfit({...r,scenes:[s,...r.scenes.slice(1)]});
  assert.notEqual(out.status,'unavailable');
  assert.deepEqual(out.validation.missingSceneData[0],{
    sceneId:'morning',fields:['temperatureC','windSpeedMs','relativeHumidityPct']});
});

test('Diary audit compares only actual garments used in a matching scene',()=>{
  const r=request();
  const out=planLayeredOutfit(r);
  const first=out.timeline[0];
  const diary=[
    {sceneId:first.sceneId,wornIds:first.wornIds.slice(),sensation:'tooCold',region:'overall'},
    {sceneId:first.sceneId,wornIds:['other'],sensation:'comfortable',region:'overall'},
    {sceneId:'not-in-plan',wornIds:[],sensation:'comfortable',region:'torso'}
  ];
  const report=evaluateThermalDiary(out,diary);
  assert.equal(report.entries,3);
  assert.equal(report.comparable,1);
  assert.equal(report.skipped,2);
  assert.equal(report.observations[0].sensation,'tooCold');
});
