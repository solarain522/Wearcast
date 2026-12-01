import test from 'node:test';
import assert from 'node:assert/strict';
import { recommend, temperatureBand, weatherDataStatus } from '../build/core/recommend.js';
import { proposeCalibration, acceptCalibration, upsertFeedback } from '../build/core/calibration.js';
import { RAIN_PROBABILITY } from '../build/core/config.js';
const date='2026-10-29';
function stamp(day,h) {return day+'T'+String(h).padStart(2,'0')+':00:00+08:00';}
function seg(day,start,end,environment='outdoor',transport='walk',climate='neutral') {
  return {id:'s'+start,label:'场景'+start,start:stamp(day,start),end:stamp(day,end),environment,
    outdoorMinutes:environment==='indoor'?0:60,activity:'light',transport,indoorClimate:climate,dressCode:'casual'};
}
function fixture({day=date,temps=()=>15,rain=()=>0,wind=()=>2,prob=()=>0.05,segments=[seg(day,8,9),seg(day,13,14),seg(day,18,19)],now=stamp(day,7),excludes=[],mode='personalized',thermal='neutral'}={}) {
  const hourly=Array.from({length:24},(_,h)=>({time:stamp(day,h),temperatureC:temps(h),windSpeedMs:wind(h),
    precipitationProbability:prob(h),precipitationMm:rain(h)}));
  return {schemaVersion:1,inputRevision:1,context:{targetDate:day,now,timeZone:'Asia/Shanghai',cityId:'cn-xian'},
    profile:{schemaVersion:1,revision:1,cityId:'cn-xian',thermalPreference:thermal,excludedCategories:excludes,carryPreference:'normal'},
    itinerary:{mode,segments:mode==='general'?[]:segments},today:{excludedCategories:[],goal:'comfort'},
    weather:{cityId:'cn-xian',timeZone:'Asia/Shanghai',source:'fixture',sourceMode:'live',issuedAt:null,fetchedAt:now,
      coverageStart:stamp(day,0),coverageEnd:stamp(day,0).replace('00:00:00+08:00','00:00:00+08:00'),
      hourly,missingFields:[]},sceneAdjustments:[]};
}
function req(options={}) {const x=fixture(options);x.weather.coverageEnd=new Date(Date.parse(stamp(x.context.targetDate,23))+3600000).toISOString();return x;}
test('S14 temperature bands include exact boundaries',()=>{
  assert.deepEqual([4.99,5,11.99,12,18.99,19,24.99,25].map(temperatureBand),[4,3,3,2,2,1,1,0]);
});
test('cold template bands require long sleeves and outer trousers below 12C',()=>{
  const cool=recommend(req({segments:[seg(date,8,9)],temps:()=>8}));
  assert.equal(cool.outfit?.base[0].categoryId,'longSleeve');
  assert.equal(cool.outfit?.outer[0].categoryId,'mediumOuter');
  assert.equal(cool.outfit?.bottoms[0].categoryId,'trousers');
  const freezing=recommend(req({segments:[seg(date,8,9)],temps:()=>0}));
  assert.equal(freezing.outfit?.base[0].categoryId,'thermalBase');
  assert.equal(freezing.outfit?.base[1].categoryId,'warmMidLayer');
  assert.equal(freezing.outfit?.outer[0].categoryId,'thickOuter');
  assert.deepEqual(freezing.outfit?.bottoms.map(x=>x.categoryId),['thermalLeggings','trousers']);
});
test('Cool-weather template layers autumn leggings under regular trousers',()=>{
  const r=recommend(req({segments:[seg(date,8,9)],temps:()=>8}));
  assert.equal(r.outfit?.templateId,'O4');
  assert.deepEqual(r.outfit?.bottoms.map(x=>x.categoryId),['thermalLeggings','trousers']);
});
test('Freezing template includes thermal underwear, a mid-layer, autumn leggings and outer trousers',()=>{
  const r=recommend(req({segments:[seg(date,8,9)],temps:()=>0}));
  assert.deepEqual(r.outfit?.base.map(x=>x.categoryId),['thermalBase','warmMidLayer']);
  assert.deepEqual(r.outfit?.bottoms.map(x=>x.categoryId),['thermalLeggings','trousers']);
  assert.equal(r.outfit?.outer[0].categoryId,'thickOuter');
});
test('Warm Guangzhou-like daytime range does not select the freezing template',()=>{
  const r=recommend(req({segments:[seg(date,8,9)],temps:h=>h<10?19:27}));
  assert.notEqual(r.outfit?.templateId,'O6');
  assert.ok(r.outfit?.base.every(x=>x.categoryId!=='thermalBase'));
});
test('S01 hour-aligned layers and evening rain',()=>{
  const x=req({temps:h=>h<12?15:h<17?26:18,prob:h=>h===18?0.7:0.05});const r=recommend(x);
  assert.equal(r.status,'ok');assert.ok(r.outfit.outer.length===1);
  assert.ok(r.timeline[1].actions.some(a=>a.includes('脱下')));
  assert.ok(r.timeline[2].actions.some(a=>a.includes('雨具')));
  assert.ok(r.reasons.some(x=>x.code==='RAIN_WINDOW'));
});

test('rain probability threshold is a 0-1 ratio shared by the recommendation engine',()=>{
  assert.equal(RAIN_PROBABILITY,0.4);
  const atThreshold=recommend(req({segments:[seg(date,8,9)],prob:()=>RAIN_PROBABILITY,rain:()=>0}));
  assert.ok(atThreshold.reasons.some(r=>r.code==='RAIN_WINDOW'));
  const below=recommend(req({segments:[seg(date,8,9)],prob:()=>RAIN_PROBABILITY-0.001,rain:()=>0}));
  assert.equal(below.reasons.some(r=>r.code==='RAIN_WINDOW'),false);
});
test('S02 different thermal preferences monotonic in demand in a fixed scene',()=>{
  const x=req({temps:()=>19});
  assert.ok(recommend({...x,profile:{...x.profile,thermalPreference:'coldSensitive'}}).outfit?.outer.length>=
    recommend({...x,profile:{...x.profile,thermalPreference:'heatSensitive'}}).outfit?.outer.length);
});
test('S03 indoors never causes umbrella or outdoor wind protection',()=>{
  const x=req({temps:()=>-2,prob:()=>0.95,wind:()=>18,segments:[seg(date,8,9,'indoor','none','neutral')]});
  const r=recommend(x);assert.equal(r.carry.length,0);
  assert.equal(r.reasons.some(x=>x.code==='WIND_CYCLING'),false);
  assert.equal(r.reasons.some(x=>x.code==='RAIN_WINDOW'),false);
});
test('S04 cycle rain does not suggest umbrella, asks for suitable rain protection',()=>{
  const x=req({segments:[seg(date,8,9,'outdoor','cycle')],wind:()=>6,prob:()=>0.8});
  const r=recommend(x);
  assert.ok(r.carry.some(c=>c.categoryId==='cyclingRainGear'));
  assert.equal(r.carry.some(c=>c.categoryId==='umbrella'),false);
  assert.ok(r.reasons.some(c=>c.code==='WIND_CYCLING'));
});
test('S05 unknown rain does not become no-rain assertion',()=>{
  const x=req({prob:()=>null,rain:()=>null});const r=recommend(x);
  assert.ok(r.warnings.some(w=>w.code==='UNKNOWN_RAIN'));
});
test('S06 hard exclusion of every outer conflicts instead of silently overriding',()=>{
  const x=req({temps:()=>5,excludes:['thinOuter','windproofOuter','rainShellOuter','mediumOuter','thickOuter']});
  const r=recommend(x);assert.equal(r.status,'conflict');assert.equal(r.outfit,null);
});
test('S07 late night temperature cannot dominate morning',()=>{
  const x=req({temps:h=>h===23?-20:26,segments:[seg(date,8,9)]});
  assert.equal(recommend(x).outfit?.outer.length,0);
});
test('S08 missing temperature marks partial and avoids asserting complete result',()=>{
  const x=req({temps:h=>h===8?null:17});const r=recommend(x);
  assert.equal(r.status,'limited');assert.ok(r.warnings.some(w=>w.code==='MISSING_TEMPERATURE'));
});
test('S09/S10 weather freshness thresholds and clock skew',()=>{
  const x=req();let w=x.weather;
  const at=m=>new Date(Date.parse(w.fetchedAt)+m*60000).toISOString();
  for(const [m,expected] of [[60,'fresh'],[61,'recentCache'],[180,'recentCache'],[181,'expired'],[-6,'expired']])
    assert.equal(weatherDataStatus(w,at(m)),expected);
});
test('S11 malformed activity is rejected',()=>{
  const x=req({segments:[seg(date,8,8)]});assert.equal(recommend(x).status,'conflict');
});
test('S12 past segments omitted from recalculated timeline',()=>{
  const x=req({now:stamp(date,12)});assert.equal(recommend(x).timeline.length,2);
});
test('S15 same input and version yields stable content',()=>{
  const x=req();assert.deepEqual(recommend(x),recommend(x));
});
test('S16 general mode is explicitly limited and has no invented activity',()=>{
  const r=recommend(req({mode:'general'}));assert.equal(r.status,'limited');assert.equal(r.timeline.length,0);
});
test('R09 alternative never contains long term or today excluded category',()=>{
  const x=req();x.today.excludedCategories=['thinOuter'];const r=recommend(x);
  assert.ok(!r.outfit?.outer.some(o=>o.categoryId==='thinOuter'));
});
test('S17-S20 calibration deduplicates days, requires live followed matching snapshots, confirmation',()=>{
  const snaps=[],feedback=[];
  for(let i=0;i<3;i++) {
    const day='2026-10-'+String(25+i);
    const x=req({day,segments:[seg(day,8,9)],now:stamp(day,7)});
    const r=recommend(x);assert.equal(r.status,'ok');
    const snap={schemaVersion:1,id:r.id,request:x,response:r,createdAt:x.context.now};
    snaps.push(snap);
    const f={id:'f-'+i,recommendationId:r.id,segmentId:'s8',recordedAt:stamp(day,10),followed:'yes',feeling:'cold',sourceMode:'live',reason:null};
    feedback.push(f);
  }
  const profile=snaps[0].request.profile;
  const now=stamp('2026-10-28',10);
  assert.equal(proposeCalibration([feedback[0],feedback[0],feedback[0]],snaps,profile,[],now).length,0);
  const candidate=proposeCalibration(feedback,snaps,profile,[],now);
  assert.equal(candidate.length,1);assert.equal(candidate[0].delta,1);
  const rejected=proposeCalibration(feedback.map((f,i)=>i===0?{...f,followed:'no'}:f),snaps,profile,[],now);
  assert.equal(rejected.length,0);
  const accepted=acceptCalibration(candidate[0],profile,[],now);
  assert.equal(accepted[0].delta,1);
  assert.equal(proposeCalibration(feedback,snaps,profile,accepted,now).length,0);
  assert.equal(proposeCalibration(feedback,snaps,{...profile,revision:2},accepted,now).length,0);
  // Repeated submit to same snapshot/segment updates, never counts as a new day.
  assert.equal(upsertFeedback([feedback[0]],{...feedback[0],feeling:'hot'},snaps[0]).length,1);
});
test('R07 reasons only appear for matching input conditions',()=>{
  const mild=req({wind:()=>1,prob:()=>0.05,rain:()=>0,thermal:'neutral'});
  const r1=recommend(mild);
  assert.equal(r1.reasons.some(r=>r.code==='WIND_CYCLING'||r.code==='RAIN_WINDOW'),false);
  const strong=req({wind:()=>7,prob:()=>0.7,thermal:'coldSensitive'});
  const r2=recommend(strong);
  assert.ok(r2.reasons.some(r=>r.code==='RAIN_WINDOW'));
  assert.ok(r2.reasons.some(r=>r.code==='COLD_PREFERENCE'));
});
test('smart casual dress code is a hard category filter',()=>{
  const s=seg(date,8,9);s.dressCode='smartCasual';
  const out=recommend(req({segments:[s],temps:()=>21}));
  assert.notEqual(out.status,'unavailable');
  assert.equal(out.outfit?.base[0].categoryId,'longSleeve');
  assert.ok(out.outfit?.base[0].requiredAttributes.includes('得体'));
});
test('S24 unavailable weather cannot masquerade as valid daily forecast',()=>{
  const x=req();x.weather.hourly=[];x.weather.fetchedAt='2026-10-28T00:00:00Z';
  assert.equal(recommend(x).status,'unavailable');
  assert.equal(recommend(x).outfit,null);
});

test('Stage5 apparent temperature is the thermal basis without double-counting humidity or wind',()=>{
  const x=req({segments:[seg(date,8,9)],temps:()=>21,wind:()=>1,prob:()=>0.05,rain:()=>0});
  x.weather.hourly.forEach(h=>{h.apparentTemperatureC=11;h.relativeHumidityPct=90;h.windGustMs=2;});
  const r=recommend(x);
  assert.ok(r.outfit?.outer.length===1);
  assert.equal(r.environmentAdvice?.thermalSource,'apparent');
  assert.ok(r.reasons.some(reason=>reason.code==='APPARENT_TEMPERATURE'));
});

test('Stage5 strong gust drives wind protection even when mean wind is mild',()=>{
  const x=req({segments:[seg(date,8,9)],wind:()=>1});
  x.weather.hourly.forEach(h=>{h.windGustMs=h.time.includes('08:00')?9:2;});
  const r=recommend(x);
  assert.equal(r.environmentAdvice?.windProtection,'recommended');
  assert.ok(r.reasons.some(reason=>reason.code==='GUST_EXPOSURE'));
});

test('Stage5 warm high humidity creates breathability advice without changing thermal band directly',()=>{
  const x=req({segments:[seg(date,8,9)],temps:()=>24});
  x.weather.hourly.forEach(h=>{h.apparentTemperatureC=24;h.relativeHumidityPct=88;});
  const r=recommend(x);
  assert.equal(r.environmentAdvice?.breathability,'high');
  assert.ok(r.reasons.some(reason=>reason.code==='HIGH_HUMIDITY'));
});

test('Stage5 high UV adds sun protection carry advice for outdoor activity',()=>{
  const x=req({segments:[seg(date,8,9)]});
  x.weather.daily=[{date,weatherCode:1,temperatureMaxC:22,temperatureMinC:14,apparentMaxC:22,apparentMinC:14,
    precipitationProbabilityMax:0,precipitationSumMm:0,rainSumMm:0,snowfallSumCm:0,windSpeedMaxMs:2,windGustMaxMs:3,uvIndexMax:7,sunrise:stamp(date,6),sunset:stamp(date,18)}];
  const r=recommend(x);
  assert.equal(r.environmentAdvice?.sunProtection,'recommended');
  assert.ok(r.carry.some(g=>g.categoryId==='sunProtection'));
  assert.ok(r.reasons.some(reason=>reason.code==='UV_EXPOSURE'));
});

test('Stage5 snowfall prefers rain-ready footwear and does not invent umbrella for snow-only weather',()=>{
  const x=req({segments:[seg(date,8,9)],prob:()=>0,rain:()=>0,temps:()=>5});
  x.weather.hourly.forEach(h=>{h.snowfallCm=h.time.includes('08:00')?0.8:0;h.weatherCode=h.time.includes('08:00')?71:3;});
  const r=recommend(x);
  assert.equal(r.outfit?.footwear[0].categoryId,'rainSuitableShoes');
  assert.equal(r.carry.some(g=>g.categoryId==='umbrella'),false);
  assert.ok(r.reasons.some(reason=>reason.code==='SNOW_WINDOW'));
});

test('daily peak UV does not create a sun alert for nighttime or unconfirmed daylight',()=>{
  for(const [hour,isDay,expected] of [[22,false,'none'],[22,undefined,'none'],[8,true,'recommended']]) {
    const x=req({segments:[seg(date,hour,hour+1)]});
    x.weather.hourly.forEach(h=>{h.isDay=isDay;});
    x.weather.daily=[{date,uvIndexMax:9,sunrise:null,sunset:null}];
    assert.equal(recommend(x).environmentAdvice.sunProtection,expected);
  }
});
