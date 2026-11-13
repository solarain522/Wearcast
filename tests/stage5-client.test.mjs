// Exercise the shipped ArkTS service and page methods in Node, with NetworkKit and ArkUI bindings stubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as validation from '../build/core/validation.js';
import * as rules from '../build/core/recommend.js';
import * as config from '../build/core/config.js';

const src=path=>readFileSync(new URL('../entry/src/main/ets/'+path,import.meta.url),'utf8');
function compile(source,bindings={}) {
  const js=ts.transpile(source,{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS});
  const exports={};
  Function('exports',...Object.keys(bindings),js)(exports,...Object.values(bindings));
  return exports;
}
const response=(body,code=200)=>({responseCode:code,result:JSON.stringify(body)});
function clientFor(respond) {
  const http={RequestMethod:{GET:0},HttpDataType:{STRING:0},createHttp:()=>({
    request:async url=>respond(new URL(url)),destroy:()=>{}
  })};
  const {WeatherClient}=compile(src('data/WeatherClient.ets'),{require:id=>id.includes('NetworkKit')?{http}:validation});
  return new WeatherClient();
}
const saved=name=>JSON.parse(readFileSync(new URL('../docs/verification/'+name+'.json',import.meta.url),'utf8'));
const legacy=saved('render-before').results.find(r=>r.key==='weather').body;
const date=legacy.weather.hourly[0].time.slice(0,10);
const city=legacy.weather.cityId;
function oldDay(target) {
  const w=structuredClone(legacy.weather);
  w.hourly.forEach(h=>{h.time=target+h.time.slice(10);});
  w.coverageStart=w.hourly[0].time;
  w.coverageEnd=new Date(Date.parse(w.coverageStart)+86400000).toISOString();
  return w;
}
test('client accepts the captured live responses from the repaired server',async()=>{
  const read=key=>clientFor(()=>response(saved(key)));
  assert.equal((await read('weather').read(city,date)).hourly.length,24);
  assert.equal((await read('forecast').readForecast(city,date)).daily.length,7);
  const air=await read('airQuality').readAirQuality(city);
  assert.equal(air.hourly.length,168);assert.ok(air.missingFields.includes('usAqi'));
});
test('legacy daily amounts keep absent, partial and confirmed zero distinct',async()=>{
  const w=oldDay(date);
  w.hourly.forEach(h=>{h.snowfallCm=0;});
  const client=clientFor(()=>response({schemaVersion:1,weather:w}));
  const data=await client.read(city,date);
  assert.equal(data.daily[0].rainSumMm,null);
  assert.equal(data.daily[0].snowfallSumCm,0);
  assert.equal(data.daily[0].precipitationSumMm,null);
  assert.ok(data.missingFields.includes('absent:rainMm'));
  assert.ok(data.missingFields.includes('precipitationMm'));
});
test('one legacy day can fail without losing the other six or their chronological order',async()=>{
  let calls=0;
  const client=clientFor(url=>{
    if(url.pathname==='/v1/forecast')return response({error:{code:'INVALID_ARGUMENT',message:'未知接口'}},400);
    calls++;const target=url.searchParams.get('date');
    if(target===date)return response({},503);
    return response({schemaVersion:1,weather:oldDay(target)});
  });
  const data=await client.readForecast(city,date);
  assert.equal(calls,7);assert.equal(data.daily.length,6);
  assert.deepEqual(data.daily.map(d=>d.date),data.daily.map(d=>d.date).sort());
  assert.ok(data.missingFields.includes('date:'+date));
});
test('all legacy dates failing preserves the upstream error',async()=>{
  const client=clientFor(url=>url.pathname==='/v1/forecast'?response({},404):response({},503));
  await assert.rejects(client.readForecast(city,date),/7 天.*503/);
});
test('backend failures and unsupported cities do not initiate seven redundant requests',async()=>{
  for(const [status,code] of [[503,'404'],[404,'CITY_NOT_SUPPORTED']]) {
    let calls=0;const client=clientFor(()=>{calls++;return response({error:{code,message:'404'}},status);});
    await assert.rejects(client.readForecast(city,date));assert.equal(calls,1);
  }
});
test('client rejects malformed forecast or air payload before it reaches the dashboard',async()=>{
  for(const mutate of [w=>{w.hourly=[];},w=>{w.hourly[0].precipitationProbability=90;},w=>{w.cityId='other';},
    w=>{w.daily[0].uvIndexMax='6';},w=>{w.coverageEnd='invalid';}]) {
    const sample=saved('forecast');mutate(sample.forecast);
    await assert.rejects(clientFor(()=>response(sample)).readForecast(city,date));
  }
  const air=saved('airQuality');air.airQuality.hourly[0].usAqi='80';
  await assert.rejects(clientFor(()=>response(air)).readAirQuality(city));
});

function methods(path,from,to) {
  const text=src(path);const a=text.indexOf(from),b=text.indexOf(to,a);
  assert.ok(a>=0&&b>a);return text.slice(a,b);
}
function dashboardPage(resolver) {
  const clock={date};
  const {Page}=compile('export class Page {'+methods('pages/Index.ets','  private cacheAgeOk','  private nearestTemperature')+'}',{
    chinaNowDate:()=>clock.date,toChinaDate:validation.toChinaDate,setTimeout:()=>1,clearTimeout:()=>{}
  });
  const page=Object.assign(new Page(),{state:{profile:{cityId:city}},mode:'live',forecastSequence:0,airQualitySequence:0,
    weatherDashboardOpen:true,refreshLayeredPlan:()=>{},client:{readForecast:(...args)=>resolver('forecast',...args),readAirQuality:(...args)=>resolver('air',...args)}});
  return {page,clock};
}
function dataFor(kind,id,target=date,age=0) {
  return {cityId:id,sourceMode:'live',fetchedAt:new Date(Date.now()-age*60000).toISOString(),
    daily:[{date:target}],hourly:[{time:target+'T00:00:00+08:00'}]};
}
test('independent loads keep fresh weather usable through AQ failure and offline retries',async()=>{
  let fail=false;
  const calls=[];
  const {page}=dashboardPage(async(kind,id)=>{
    calls.push(kind);
    if(kind==='air'||fail)throw new Error('offline');
    return dataFor(kind,id);
  });
  await page.openWeatherDashboard();
  assert.ok(page.forecast);assert.equal(page.airQuality,null);assert.match(page.airError,/offline/);
  await page.openWeatherDashboard();
  assert.deepEqual(calls,['forecast','air','air']);
  fail=true;
  const cached=page.forecast;
  await page.refreshWeatherDashboard();assert.equal(page.forecast,cached);assert.match(page.forecastError,/offline/);
  cached.fetchedAt=new Date(Date.now()-181*60000).toISOString();
  await page.openWeatherDashboard();assert.equal(page.forecast,null);
});
test('a slow forecast cannot delay AQ; old city and pre-midnight results cannot overwrite the new view',async()=>{
  let finish;
  const {page,clock}=dashboardPage(async(kind,id,target)=>{
    if(kind==='forecast'&&!finish)await new Promise(r=>{finish=r;});
    return dataFor(kind,id,target||clock.date);
  });
  const first=page.openWeatherDashboard();
  await new Promise(r=>setImmediate(r));assert.ok(page.airQuality);assert.equal(page.forecast,null);
  page.state.profile.cityId='other';
  clock.date='2026-11-01';await page.openWeatherDashboard();
  finish();await first;
  assert.equal(page.forecast.cityId,'other');assert.equal(page.forecast.daily[0].date,clock.date);
  assert.equal(page.airQuality.cityId,'other');
});
test('switching from live to demo invalidates a pending live failure',async()=>{
  let reject;
  const {page}=dashboardPage((kind,id)=>kind==='air'?Promise.resolve(dataFor(kind,id)):new Promise((_,r)=>{reject=r;}));
  const pending=page.openWeatherDashboard();
  page.resetDashboard();page.closeDashboard();page.mode='demo';
  reject(new Error('old network failure'));await pending;
  assert.equal(page.forecastError,'');assert.equal(page.forecast,null);
});
test('calendar labels, selected-date AQ and snow-only vs mixed clothing advice',()=>{
  const {View}=compile('export class View {'+methods('components/weather/WeatherDashboard.ets','  private days()', '  @Builder')+'}',{RAIN_PROBABILITY:config.RAIN_PROBABILITY,STRONG_GUST_MS:config.STRONG_GUST_MS,HIGH_UV_INDEX:config.HIGH_UV_INDEX,
    isSnowCode:rules.isSnowCode,hasSnow:rules.hasSnow,hasLiquid:rules.hasLiquid});
  const view=new View();view.referenceDate=date;view.selectedDay=0;
  const d={...saved('forecast').forecast.daily[0],date,snowfallSumCm:1,weatherCode:71,rainSumMm:0,precipitationProbabilityMax:0.8};
  view.forecast={daily:[d],hourly:[]};
  view.airQuality={hourly:[{time:date+'T12:00:00+08:00',usAqi:90},{time:'2026-11-01T12:00:00+08:00',usAqi:200}]};
  assert.equal(view.dayLabel('2026-11-01'),'明天');assert.notEqual(view.dayLabel('2026-11-02'),'今天');
  assert.equal(view.airMaximum('aqi'),90);assert.match(view.clothingTrend(d),/防水包覆鞋/);assert.doesNotMatch(view.clothingTrend(d),/准备雨具/);
  d.rainSumMm=1;assert.match(view.clothingTrend(d),/准备雨具/);
});

test('midnight refresh retains only the current and future dates from a recent same-city cache on failure',async()=>{
  let fail=false;
  const tomorrow='2026-11-01';
  const {page,clock}=dashboardPage(async(kind,id)=>{
    if(fail)throw new Error('offline');
    const data=dataFor(kind,id);
    data.daily.push({date:tomorrow});data.hourly.push({time:tomorrow+'T00:00:00+08:00'});
    return data;
  });
  await page.openWeatherDashboard();clock.date=tomorrow;fail=true;
  await page.openWeatherDashboard();
  assert.deepEqual(page.forecast.daily.map(d=>d.date),[tomorrow]);
  assert.equal(page.forecast.hourly.length,1);assert.ok(page.airQuality);assert.match(page.forecastError,/offline/);
});
