import test from 'node:test';
import assert from 'node:assert/strict';
import { planLayeredHome } from '../build/core/layered-home.js';
import { readFileSync } from 'node:fs';

function wardrobe() {
  return [
    {id:'top-1',name:'自己的长袖',category:'top',warmth:'适中',photoPath:'/files/1.jpg'},
    {id:'outer-1',name:'自己的外套',category:'outer',warmth:'厚款',rainproof:true,windproof:true},
    {id:'bottom-1',name:'自己的长裤',category:'bottom',warmth:'适中'},
    {id:'shoes-1',name:'自己的鞋',category:'shoes',warmth:'适中',rainReady:true}
  ];
}
const start='2026-12-01T07:00:00+08:00';
const end='2026-12-01T08:00:00+08:00';
const now='2026-12-01T07:10:00+08:00';
const fetched='2026-12-01T07:08:00+08:00';
const hour={time:start,temperatureC:10,windSpeedMs:2,windGustMs:3,
  precipitationProbability:0,precipitationMm:0};
function weather() {
  return {cityId:'city-a',sourceMode:'live',timeZone:'Asia/Shanghai',source:'test',
    fetchedAt:fetched,issuedAt:fetched,coverageStart:start,coverageEnd:end,
    hourly:[structuredClone(hour)],daily:[],missingFields:[]};
}
function request() {
  return {schemaVersion:1,inputRevision:1,
    context:{targetDate:'2026-12-01',now,timeZone:'Asia/Shanghai',cityId:'city-a'},
    profile:{schemaVersion:1,revision:1,cityId:'city-a',thermalPreference:'neutral',
      excludedCategories:[],carryPreference:'normal'},
    itinerary:{mode:'personalized',segments:[{id:'out-1',label:'上午通勤',start,end,
      environment:'outdoor',outdoorMinutes:60,activity:'light',transport:'walk',
      dressCode:'casual',indoorClimate:'neutral'}]},
    today:{excludedCategories:[],goal:'comfort'},sceneAdjustments:[],weather:weather()};
}

test('V2 uses real wardrobe IDs, leaving saved garments and V1 request unchanged',()=>{
  const items=wardrobe(),req=request();const before=JSON.stringify([req,items]);
  const result=planLayeredHome(req,items);
  assert.ok(result.plan);
  assert.equal(result.weatherSource,'daily');
  assert.ok(result.plan.initialWornIds.length>=3);
  assert.ok(result.plan.initialWornIds.every(id=>items.some(item=>item.id===id)));
  assert.equal(JSON.stringify([req,items]),before);
});

test('fresh same-city extended forecast reaches the actual planner with UV and gusts',()=>{
  const req=request();const extended=weather();
  extended.hourly[0].windGustMs=13;
  extended.hourly[0].uvIndex=8;
  extended.hourly[0].isDay=true;
  extended.hourly[0].cloudCoverPct=15;
  const result=planLayeredHome(req,wardrobe(),extended);
  assert.ok(result.plan);
  assert.equal(result.weatherSource,'forecast');
  assert.ok(result.warnings.some(w=>w.includes('UV')));
});

test('different city, mode or expired forecast never overwrites current city weather',()=>{
  for(const field of ['cityId','sourceMode','fetchedAt']) {
    const req=request();const extended=weather();
    extended[field]=field==='cityId'?'other-city':field==='sourceMode'?'demo':'2026-11-30T10:00:00+08:00';
    const result=planLayeredHome(req,wardrobe(),extended);
    assert.equal(result.weatherSource,'daily');
    assert.ok(result.plan);
  }
});

test('partial extended forecast does not silently remove hourly coverage',()=>{
  const req=request(),extended=weather();
  req.itinerary.segments[0].end='2026-12-01T09:00:00+08:00';
  req.weather.hourly.push({time:end,temperatureC:11,windSpeedMs:2,
    precipitationProbability:0,precipitationMm:0});
  const result=planLayeredHome(req,wardrobe(),extended);
  assert.equal(result.weatherSource,'daily');
});

test('a mixed indoor/outdoor activity is not assigned invented transition times',()=>{
  const req=request();req.itinerary.segments[0].environment='mixed';
  const result=planLayeredHome(req,wardrobe(),weather());
  assert.equal(result.plan,null);
  assert.match(result.reason,/混合室内外/);
});

test('missing or unavailable shoes produces explicit V1 fallback, not fake items',()=>{
  const items=wardrobe().filter(item=>item.category!=='shoes');
  const result=planLayeredHome(request(),items);
  assert.equal(result.plan,null);
  assert.match(result.reason,/鞋履/);
  const unavailable=wardrobe();unavailable[3].status='unavailable';
  assert.equal(planLayeredHome(request(),unavailable).plan,null);
});

test('V4 template recommendation is primary; V2 card is only a pre-recommendation fallback',()=>{
  const today=readFileSync(new URL('../entry/src/main/ets/components/today/TodayOverview.ets',import.meta.url),'utf8');
  const page=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
  assert.ok(today.includes('if(this.layeredPlan!==null && this.current===null)'));
  assert.ok(today.includes('this.layeredPlan===null && this.feedbackOptions.length>0'));
  assert.ok(page.includes('planLayeredHome(req,this.wardrobeItems,this.homeForecast(),this.v2Personalization)'));
  assert.ok(page.includes('this.refreshLayeredPlan(w)'));
});

test('city switch clears old outfit while new weather is loading and home renders real wardrobe slots inline',()=>{
  const page=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
  const today=readFileSync(new URL('../entry/src/main/ets/components/today/TodayOverview.ets',import.meta.url),'utf8');
  assert.ok(page.includes('const cityChanged=p.cityId!==city'));
  assert.ok(page.includes('this.current=null;this.layeredPlan=null;this.layeredPartial=null'));
  assert.ok(today.includes('this.wardrobeOutfit()'));
  assert.ok(!today.includes('if(this.outfitDetailsOpen)'));
});
