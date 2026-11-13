import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptV1ToLayered} from '../build/core/layered-adapter.js';
import {weatherExposure,protectionForZone} from '../build/core/weather-exposure.js';
import {assessComfort} from '../build/core/comfort.js';
import {upgradeWardrobe} from '../build/core/layering.js';
import {planLayeredOutfit} from '../build/core/outfit-planner.js';

const timestamp='2026-12-01T07:00:00+08:00';
const weatherHour={time:timestamp,temperatureC:12,apparentTemperatureC:9,
  windSpeedMs:2,windGustMs:11,precipitationProbability:0.1,precipitationMm:0.3,
  rainMm:0.3,showersMm:0,snowfallCm:0,relativeHumidityPct:88,
  cloudCoverPct:20,uvIndex:7,isDay:true,weatherCode:61};
function req(weatherPatch={}){
  return {context:{now:'2026-12-01T07:05:00+08:00',targetDate:'2026-12-01',
      cityId:'101110101',timeZone:'Asia/Shanghai'},
    profile:{thermalPreference:'neutral',carryPreference:'normal'},
    itinerary:{mode:'personalized',segments:[{id:'commute',label:'通勤',
      start:'2026-12-01T07:05:00+08:00',end:'2026-12-01T07:45:00+08:00',
      environment:'outdoor',activity:'light',dressCode:'casual',outdoorMinutes:40,
      transport:'walk',indoorClimate:'unknown'}]},
    weather:{fetchedAt:'2026-12-01T07:04:00+08:00',hourly:[{...weatherHour,...weatherPatch}]}};
}
const wardrobe=()=>upgradeWardrobe([
  {id:'shirt',name:'上衣',category:'top',warmth:'薄款'},
  {id:'shell',name:'防风外套',category:'outer',warmth:'适中',windproof:true,rainproof:true},
  {id:'pants',name:'裤子',category:'bottom',warmth:'适中'},
  {id:'shoes',name:'鞋子',category:'shoes',warmth:'适中',rainReady:true}
]);
const normalPref={thermalBias:'neutral',carryCapacityUnits:8,actionCost:0.25};

test('Wearcast hourly extras pass through V1→V2 adapter without changing existing models',()=>{
  const adapted=adaptV1ToLayered(req(),[]);
  assert.ok(adapted.request);
  const s=adapted.request.scenes[0];
  assert.equal(s.temperatureC,12);
  assert.equal(s.temperatureSource,'air');
  assert.equal(s.windGustMs,11);
  assert.equal(s.precipitationMm,0.3);
  assert.equal(s.rainMm,0.3);
  assert.equal(s.relativeHumidityPct,88);
  assert.equal(s.uvIndex,7);
  assert.equal(s.solarExposure,'direct');
  assert.equal(s.isDay,true);
  assert.equal(s.apparentTemperatureC,9);
  assert.equal(weatherExposure(s).windy,true);
  assert.equal(weatherExposure(s).wet,true);
});

test('Strong gust raises wind shell risk even when sustained wind is light',()=>{
  const s=adaptV1ToLayered(req({precipitationMm:0,rainMm:0,precipitationProbability:0}),[]).request.scenes[0];
  const plain=wardrobe().filter(g=>g.zone==='upper'&&g.id!=='shell');
  const protectedItems=wardrobe().filter(g=>g.zone==='upper');
  assert.equal(protectionForZone(s,plain,'upper'),1.4);
  assert.equal(protectionForZone(s,protectedItems,'upper'),0);
  assert.equal(protectionForZone({...s,windGustMs:4},plain,'upper'),0);
});

test('Observed rain amount triggers wet-weather protection at low precipitation probability',()=>{
  const s=adaptV1ToLayered(req(),[]).request.scenes[0];
  assert.equal(s.precipitationProbability,0.1);
  assert.ok(protectionForZone(s,wardrobe().filter(g=>g.id==='shirt'),'upper')>=2.5);
  assert.equal(protectionForZone(s,wardrobe().filter(g=>g.zone==='feet'),'feet'),0);
});

test('Snow weather code creates a snow hazard, not an invented snowfall amount',()=>{
  const s=adaptV1ToLayered(req({weatherCode:73,snowfallCm:null,precipitationMm:null,
    rainMm:null,showersMm:null,precipitationProbability:0.05}),[]).request.scenes[0];
  assert.equal(s.snowfallCm,undefined);
  assert.equal(s.snowRisk,true);
  assert.equal(weatherExposure(s).snow,true);
  const unprotectedFootwear=wardrobe().filter(g=>g.zone==='feet').map(g=>({...g,rainReady:false}));
  assert.equal(protectionForZone(s,unprotectedFootwear,'feet'),1.3);
});

test('Nighttime UV is not treated as solar or high-UV exposure',()=>{
  const s=adaptV1ToLayered(req({isDay:false,uvIndex:8,cloudCoverPct:10}),[]).request.scenes[0];
  assert.equal(s.solarExposure,'shade');
  assert.equal(weatherExposure(s).highUV,false);
});

test('Apparent temperature fallback avoids duplicate wind, solar and humidity heating/cooling',()=>{
  const s=adaptV1ToLayered(req({temperatureC:null,apparentTemperatureC:5,
    windSpeedMs:10,windGustMs:12,relativeHumidityPct:95}),[]).request.scenes[0];
  assert.equal(s.temperatureC,5);
  assert.equal(s.temperatureSource,'apparentFallback');
  const comfort=assessComfort(s,normalPref,wardrobe());
  assert.equal(comfort.effectiveTemperatureC,5);
  assert.equal(comfort.confidence,'low');
  assert.ok(adaptV1ToLayered(req({temperatureC:null,apparentTemperatureC:5}),[])
    .warnings.some(w=>w.includes('体感温度')));
});

test('Missing extra observations remain missing, not zeroes',()=>{
  const s=adaptV1ToLayered(req({windGustMs:null,relativeHumidityPct:null,uvIndex:null,
    cloudCoverPct:null,precipitationMm:null,rainMm:null,showersMm:null,
    snowfallCm:null,isDay:null}),[]).request.scenes[0];
  assert.equal(s.windGustMs,undefined);
  assert.equal(s.relativeHumidityPct,undefined);
  assert.equal(s.uvIndex,undefined);
  assert.equal(s.solarExposure,undefined);
  assert.equal(s.precipitationMm,undefined);
});

test('Planner consumes enhanced weather and reports UV advisory without inventing UV garment proof',()=>{
  const adapted=adaptV1ToLayered(req(),[
    {id:'shirt',name:'上衣',category:'top',warmth:'薄款'},
    {id:'shell',name:'外套',category:'outer',warmth:'适中',windproof:true,rainproof:true},
    {id:'pants',name:'裤子',category:'bottom',warmth:'适中'},
    {id:'shoes',name:'鞋子',category:'shoes',warmth:'适中',rainReady:true}
  ]);
  const result=planLayeredOutfit(adapted.request);
  assert.notEqual(result.status,'unavailable');
  assert.equal(result.timeline.length,1);
  assert.ok(result.warnings.some(w=>w.includes('UV')&&w.includes('UPF')));
});

test('Stale inputs still rejected by the untouched bridge freshness guard',()=>{
  const sample=req();sample.weather.fetchedAt='2026-11-30T00:00:00+08:00';
  assert.equal(adaptV1ToLayered(sample,[]).request,null);
});

test('Nonfinite optional weather values are ignored and do not poison optimizer',()=>{
  const s=adaptV1ToLayered(req({windGustMs:Infinity,relativeHumidityPct:120,
    cloudCoverPct:-10,uvIndex:NaN}),[]).request.scenes[0];
  assert.equal(s.windGustMs,undefined);
  assert.equal(s.relativeHumidityPct,undefined);
  assert.equal(s.uvIndex,undefined);
  assert.equal(s.cloudCoverPct,undefined);
});
