import test from 'node:test';
import assert from 'node:assert/strict';
import {assessComfort} from '../build/core/comfort.js';
import {upgradeWardrobe} from '../build/core/layering.js';
import {applyThermalFeedback} from '../build/core/calibrate-comfort.js';
import {planLayeredOutfit} from '../build/core/outfit-planner.js';

const pref={thermalBias:'neutral',carryCapacityUnits:9,actionCost:0.3};
const scene={id:'walk',label:'步行',start:'2026-12-01T07:00:00+08:00',end:'2026-12-01T07:40:00+08:00',
  environment:'outdoor',temperatureC:5,windSpeedMs:0,precipitationProbability:0,
  activity:'light',changeOpportunity:'public',dressCode:'casual'};
const clothes=()=>upgradeWardrobe([
  {id:'top',name:'长袖',category:'top',warmth:'适中',layerRole:'base',armCoverage:1},
  {id:'coat',name:'大衣',category:'outer',warmth:'厚款',layerRole:'insulation',maxInnerBulk:4.2,armCoverage:1},
  {id:'pants',name:'长裤',category:'bottom',warmth:'适中',legCoverage:1},
  {id:'shoes',name:'鞋',category:'shoes',warmth:'适中',footCoverage:1}
]);

const comfort=(overrides={},items=clothes(),p=pref)=>assessComfort({...scene,...overrides},p,items);

test('Full-length sleeves reduce arm cold exposure relative to sleeveless equivalent',()=>{
  const base=clothes();
  const exposed=base.map(g=>g.zone==='upper'?{...g,armCoverage:0}:g);
  const full=comfort({temperatureC:-8},base);
  const sleeveless=comfort({temperatureC:-8},exposed);
  assert.ok(full.regionalDiscomfort.arms<sleeveless.regionalDiscomfort.arms);
  assert.equal(full.upperProvided,sleeveless.upperProvided);
});
test('Exposed legs cause local discomfort independent of torso warmth',()=>{
  const base=clothes();
  const shorts=base.map(g=>g.zone==='lower'?{...g,legCoverage:0.2}:g);
  assert.ok(comfort({temperatureC:-8},shorts).regionalDiscomfort.legs>
    comfort({temperatureC:-8},base).regionalDiscomfort.legs);
});
test('Manual 0-12 warmth uses per-zone model scales and preserves warm-weather discrimination',()=>{
  const cotton=upgradeWardrobe([{
    id:'cotton',name:'棉裤',category:'bottom',warmth:'厚款',
    warmthUnits:7,bulk:6,legCoverage:1
  }]);
  const jeans=upgradeWardrobe([{
    id:'jeans',name:'牛仔裤',category:'bottom',warmth:'适中',subtypeId:'jeans'
  }]);
  assert.equal(cotton[0].warmth,2.625);
  const coldCotton=comfort({temperatureC:0},cotton);
  const coldJeans=comfort({temperatureC:0},jeans);
  assert.ok(coldCotton.regionalDiscomfort.legs<coldJeans.regionalDiscomfort.legs);
  const warmCotton=comfort({temperatureC:24},cotton);
  const warmJeans=comfort({temperatureC:24},jeans);
  assert.ok(warmCotton.regionalDiscomfort.legs>warmJeans.regionalDiscomfort.legs);
});

test('Wind reduces unprotected effective upper insulation',()=>{
  const cold=comfort({temperatureC:2,windSpeedMs:0});
  const windy=comfort({temperatureC:2,windSpeedMs:12});
  assert.ok(windy.upperProvided<cold.upperProvided);
  assert.ok(windy.upperNeed>cold.upperNeed);
});
test('Explicit windproof flag mitigates wind insulation loss without claiming full protection',()=>{
  const windy=comfort({windSpeedMs:12});
  const protectedClothes=clothes().map(g=>g.id==='coat'?{...g,windproof:true}:g);
  const protectedComfort=comfort({windSpeedMs:12},protectedClothes);
  assert.ok(protectedComfort.upperProvided>windy.upperProvided);
  assert.equal(protectedComfort.protectionPenalty,0);
});
test('Direct sun reduces clothing warmth target compared to shade, not changing ambient reading',()=>{
  const shadow=comfort({temperatureC:15,solarExposure:'shade'});
  const sunny=comfort({temperatureC:15,solarExposure:'direct'});
  assert.ok(sunny.upperNeed<shadow.upperNeed);
  assert.equal(sunny.effectiveTemperatureC,17);
});
test('Humid warm weather and poor breathability add heat burden',()=>{
  const heavy=clothes().map(g=>({...g,breathability:0.1}));
  const hot=comfort({temperatureC:29,relativeHumidityPct:90,activity:'moderate'},heavy);
  const dry=comfort({temperatureC:29,relativeHumidityPct:35,activity:'moderate'},heavy);
  assert.ok(hot.heatBurdenPenalty>dry.heatBurdenPenalty);
  const permeable=heavy.map(g=>({...g,breathability:0.9}));
  assert.ok(comfort({temperatureC:29,relativeHumidityPct:90,activity:'moderate'},permeable).heatBurdenPenalty<hot.heatBurdenPenalty);
});
test('Explicit metabolic rate changes target even if activity label stays unchanged',()=>{
  const still=comfort({metabolicRateMet:1.2});
  const running=comfort({metabolicRateMet:4.0});
  assert.ok(running.upperNeed<still.upperNeed);
});
test('Footwear coverage contributes its own thermal deficit',()=>{
  const full=comfort({temperatureC:-12});
  const sandals=clothes().map(g=>g.zone==='feet'?{...g,footCoverage:0.15}:g);
  assert.ok(comfort({temperatureC:-12},sandals).regionalDiscomfort.feet>full.regionalDiscomfort.feet);
});
test('Unknown coverage reports low data completeness but does not invent precision',()=>{
  const unknown=clothes().map(g=>({...g,armCoverage:undefined,legCoverage:undefined,footCoverage:undefined}));
  assert.equal(comfort({},unknown).confidence,'low');
  assert.equal(comfort({relativeHumidityPct:50}).confidence,'medium');
});
test('Repeated explicit cold feedback incrementally raises target with bounded limits',()=>{
  let p=pref;
  for(let i=0;i<20;i++)p=applyThermalFeedback(p,{region:'overall',sensation:'tooCold'});
  assert.equal(p.calibration.overallOffset,1.5);
  assert.equal(p.calibration.samples,20);
  assert.ok(comfort({},clothes(),p).upperNeed>comfort().upperNeed);
  assert.equal(pref.calibration,undefined);
});
test('Local feedback adjusts local need without altering opposite body zone',()=>{
  const p=applyThermalFeedback(pref,{region:'legs',sensation:'slightlyCold'});
  assert.ok(comfort({},clothes(),p).lowerNeed>comfort().lowerNeed);
  assert.equal(comfort({},clothes(),p).upperNeed,comfort().upperNeed);
});
test('Hot feedback moves target downward; wrong feedback rejected',()=>{
  const p=applyThermalFeedback(pref,{region:'overall',sensation:'tooHot'});
  assert.ok(comfort({},clothes(),p).upperNeed<comfort().upperNeed);
  assert.throws(()=>applyThermalFeedback(pref,{region:'overall',sensation:'invalid'}));
});
test('Planner rejects invalid humidity, coverage and metabolic rates rather than using NaN',()=>{
  const base={schemaVersion:2,garments:clothes(),scenes:[scene],preference:pref};
  assert.equal(planLayeredOutfit({...base,scenes:[{...scene,relativeHumidityPct:110}]}).status,'unavailable');
  assert.equal(planLayeredOutfit({...base,scenes:[{...scene,metabolicRateMet:NaN}]}).status,'unavailable');
  assert.equal(planLayeredOutfit({...base,scenes:[{...scene,windSpeedMs:NaN}]}).status,'unavailable');
  assert.equal(planLayeredOutfit({...base,garments:base.garments.map(g=>g.id==='top'?{...g,armCoverage:-1}:g)}).status,'unavailable');
});
test('V2.2 planner returns regional values for actual worn garments',()=>{
  const r={schemaVersion:2,garments:clothes(),scenes:[scene,{...scene,id:'room',start:'2026-12-01T08:00:00+08:00',end:'2026-12-01T12:00:00+08:00',temperatureC:23,windSpeedMs:0,environment:'indoor'}],preference:pref};
  const out=planLayeredOutfit(r);
  assert.notEqual(out.status,'unavailable');
  assert.equal(out.engineVersion,'layered-v2.3-prototype');
  assert.equal(out.timeline.length,2);
  assert.ok(out.timeline.every(t=>t.comfort.regionalDiscomfort.feet>=0));
  assert.deepEqual(planLayeredOutfit(r),out);
});

test('Eight hours of warm indoor wear can outweigh a brief cold penalty from leaving thermal leggings at home',()=>{
  const wardrobe=upgradeWardrobe([
    {id:'base',name:'base',category:'top',warmth:'薄款',layerRole:'base',armCoverage:1},
    {id:'sweat',name:'sweat',category:'top',warmth:'适中',layerRole:'mid',armCoverage:1},
    {id:'coat',name:'coat',category:'outer',warmth:'厚款',layerRole:'insulation',maxInnerBulk:4.5,armCoverage:1},
    {id:'shell',name:'shell',category:'outer',warmth:'薄款',layerRole:'shell',maxInnerBulk:6,windproof:true,armCoverage:1},
    {id:'leg',name:'leg',category:'bottom',warmth:'薄款',layerRole:'lowerBase',legCoverage:1},
    {id:'pants',name:'pants',category:'bottom',warmth:'适中',legCoverage:1},
    {id:'shoes',name:'shoes',category:'shoes',warmth:'适中',footCoverage:1}
  ]);
  const cold={...scene,id:'cold',temperatureC:-5,windSpeedMs:6};
  const warm={...scene,id:'warm',start:'2026-12-01T08:00:00+08:00',end:'2026-12-01T09:00:00+08:00',
    environment:'indoor',temperatureC:26,windSpeedMs:0};
  const request={schemaVersion:2,garments:wardrobe,scenes:[cold,warm],preference:pref};
  const short=planLayeredOutfit(request);
  const long=planLayeredOutfit({...request,scenes:[cold,{...warm,end:'2026-12-01T16:00:00+08:00'}]});
  assert.notEqual(short.status,'unavailable');
  assert.notEqual(long.status,'unavailable');
  assert.equal(short.initialWornIds.includes('leg'),true);
  assert.equal(long.initialWornIds.includes('leg'),false);
});
