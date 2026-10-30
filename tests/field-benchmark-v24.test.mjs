import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateFieldBenchmark,labelFromWarmthBalance} from '../build/core/field-benchmark.js';
import {assessComfort} from '../build/core/comfort.js';
import {upgradeWardrobe} from '../build/core/layering.js';

const clothes=()=>upgradeWardrobe([
  {id:'long',name:'长袖',category:'top',warmth:'薄款',layerRole:'base',armCoverage:1},
  {id:'mid',name:'卫衣',category:'top',warmth:'适中',layerRole:'mid',armCoverage:1},
  {id:'coat',name:'外套',category:'outer',warmth:'厚款',layerRole:'insulation',armCoverage:1},
  {id:'pants',name:'长裤',category:'bottom',warmth:'适中',legCoverage:1},
  {id:'shoes',name:'鞋',category:'shoes',warmth:'适中',footCoverage:1}
]);
const pref=()=>({thermalBias:'neutral',carryCapacityUnits:8,actionCost:0.3});
const scene=()=>({id:'walking',label:'步行',start:'2026-12-01T07:30:00+08:00',
  end:'2026-12-01T08:00:00+08:00',environment:'outdoor',temperatureC:2,windSpeedMs:5,
  precipitationProbability:0.1,relativeHumidityPct:53,activity:'light',
  changeOpportunity:'public',dressCode:'casual'});
const record=(id='r1',person='p1',split='holdout')=>({id,participantId:person,split,
  scene:scene(),garments:clothes(),wornIds:['long','mid','pants','shoes'],
  preference:pref(),feedback:{region:'torso',sensation:'tooCold'},
  explicitLocalEvaluationConsent:true});
const data=(records,kind='field')=>({schemaVersion:1,dataKind:kind,records});

test('Fixed signed-balance-to-ordinal mapping is monotonic and handles edges',()=>{
  assert.deepEqual([-3,-1.6,-1,-0.6,-0.2,0,0.59,0.6,1.59,1.6,3].map(labelFromWarmthBalance),
    ['tooCold','tooCold','slightlyCold','slightlyCold','comfortable','comfortable',
      'comfortable','slightlyHot','slightlyHot','tooHot','tooHot']);
  assert.throws(()=>labelFromWarmthBalance(Number.NaN),/Nonfinite/);
});
test('Regional signed balance is part of the existing comfort calculation',()=>{
  const c=assessComfort(scene(),pref(),clothes());
  assert.ok(c.regionalWarmthBalance.torso>c.regionalWarmthBalance.arms-15);
  assert.ok(['torso','arms','legs','feet'].every(k=>Number.isFinite(c.regionalWarmthBalance[k])));
  const noSleeves=clothes().map(x=>x.zone==='upper'?{...x,armCoverage:0}:x);
  const exposed=assessComfort(scene(),pref(),noSleeves);
  assert.ok(exposed.regionalWarmthBalance.arms<c.regionalWarmthBalance.arms);
});
test('Independent holdout metrics include neutral baseline and do not mutate records',()=>{
  const obs=[record('d1','p-dev','development'),record('h1','p-test','holdout'),
    {...record('h2','p-test','holdout'),feedback:{region:'arms',sensation:'comfortable'}}];
  const before=JSON.stringify(obs);
  const report=evaluateFieldBenchmark(data(obs));
  assert.equal(report.development.evaluated,1);
  assert.equal(report.holdout.evaluated,2);
  assert.equal(report.holdout.metrics.participants,1);
  assert.equal(report.holdout.metrics.count,2);
  assert.equal(report.holdout.metrics.confusion.reduce((s,row)=>s+row.reduce((a,b)=>a+b,0),0),2);
  assert.deepEqual(report.holdout.metrics.byRegion.map(x=>x.region),['torso','arms']);
  assert.equal(JSON.stringify(obs),before);
  assert.deepEqual(report,evaluateFieldBenchmark(data(obs)));
});
test('Rejects record duplication and participant leakage across development and holdout',()=>{
  assert.throws(()=>evaluateFieldBenchmark(data([record('same'),record('same')])),/Duplicate observation ID/);
  assert.throws(()=>evaluateFieldBenchmark(data([
    record('a','same-person','development'),record('b','same-person','holdout')])),/leakage/);
});
test('Real records require explicit consent, synthetic demo does not',()=>{
  const r=record();delete r.explicitLocalEvaluationConsent;
  assert.throws(()=>evaluateFieldBenchmark(data([r])),/consent/);
  const demo=evaluateFieldBenchmark(data([r],'synthetic'));
  assert.ok(demo.warnings.some(x=>x.includes('合成')));
});
test('Excludes missing weather or arm/leg/foot coverage from primary metrics',()=>{
  const r=record();
  const noWeather={...record('w2','p2'),scene:{...scene(),temperatureC:null}};
  const noCoverage={...record('w3','p3'),garments:clothes().map(g=>({...g,armCoverage:undefined,legCoverage:undefined,footCoverage:undefined}))};
  const out=evaluateFieldBenchmark(data([r,noWeather,noCoverage]));
  assert.equal(out.holdout.records,3);
  assert.equal(out.holdout.evaluated,1);
  assert.equal(out.holdout.excludedLowCompleteness,2);
  assert.ok(out.warnings.some(x=>x.includes('选择偏差')));
});
test('No holdout records gives null metrics instead of invented accuracy',()=>{
  const out=evaluateFieldBenchmark(data([record('dev','person','development')]));
  assert.equal(out.holdout.metrics,null);
  assert.ok(out.warnings.some(x=>x.includes('泛化性能')));
});
test('Unknown or duplicate worn garment ID fails rather than using a fallback',()=>{
  assert.throws(()=>evaluateFieldBenchmark(data([{...record(),wornIds:['long','ghost']}])) ,/unknown or duplicated/);
  assert.throws(()=>evaluateFieldBenchmark(data([{...record(),wornIds:['long','long']}])) ,/unknown or duplicated/);
});
test('Validates environmental bounds, sensation labels and field identifiers',()=>{
  assert.throws(()=>evaluateFieldBenchmark(data([{...record(),scene:{...scene(),temperatureC:100}}])),/temperature/);
  assert.throws(()=>evaluateFieldBenchmark(data([{...record(),feedback:{region:'torso',sensation:'unknown'}}])),/invalid sensation/);
  assert.throws(()=>evaluateFieldBenchmark(data([{...record(),participantId:'Person full name'}])),/pseudonymous/);
});
test('Low completeness exclusion can leave a split with no metrics',()=>{
  const out=evaluateFieldBenchmark(data([{...record(),scene:{...scene(),relativeHumidityPct:undefined}}]));
  assert.equal(out.holdout.evaluated,0);
  assert.equal(out.holdout.metrics,null);
});
test('Different participants are not pooled into a single participant macro without weighting',()=>{
  const obs=[record('r1','alpha'),record('r2','alpha'),record('r3','alpha'),
    {...record('r4','beta'),feedback:{region:'feet',sensation:'tooHot'}}];
  const m=evaluateFieldBenchmark(data(obs)).holdout.metrics;
  assert.equal(m.participants,2);
  assert.ok(m.participantMacroMAE>=0);
  assert.ok(m.severeColdMisses>=0&&m.severeHotMisses>=0);
});
test('Invalid header and too-large local input are rejected',()=>{
  assert.throws(()=>evaluateFieldBenchmark({schemaVersion:2,dataKind:'field',records:[]}),/header/);
  assert.throws(()=>evaluateFieldBenchmark({schemaVersion:1,dataKind:'field',records:null}),/header/);
});
