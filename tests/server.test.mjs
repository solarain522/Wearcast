import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptOpenMeteo, adaptAirQuality, InvalidUpstream } from '../server/adapter.mjs';
import {createServer,dateAllowed,chinaDate} from '../server/index.mjs';
const upstream={timezone:'Asia/Shanghai',hourly_units:{temperature_2m:'°C',wind_speed_10m:'m/s',precipitation:'mm',precipitation_probability:'%'},
  hourly:{time:['2026-10-29T07:00','2026-10-29T08:00'],temperature_2m:[15,16],wind_speed_10m:[5,6],precipitation_probability:[70,20],precipitation:[1,2]}};
test('adapter preserves units, probability, prior-hour precipitation mapping and fetchedAt',()=>{
  const data=adaptOpenMeteo(upstream,'cn-xian','2026-10-29T00:00:00Z');
  assert.equal(data.hourly[0].precipitationProbability,0.2);
  assert.equal(data.hourly[0].precipitationMm,2);
  assert.equal(data.hourly[1].precipitationMm,null);
  assert.equal(data.fetchedAt,'2026-10-29T00:00:00Z');
});
test('adapter rejects unexpected units instead of silently producing wrong values',()=>{
  assert.throws(()=>adaptOpenMeteo({...upstream,hourly_units:{...upstream.hourly_units,wind_speed_10m:'km/h'}},'x','2026-10-29T00:00:00Z'),InvalidUpstream);
});
test('allowed date window is bounded',()=>{
  assert.equal(dateAllowed('2026-10-29','2026-10-29'),true);
  assert.equal(dateAllowed('2026-11-04','2026-10-29'),true);
  assert.equal(dateAllowed('2026-11-05','2026-10-29'),false);
});
test('local API health, cities and error format (no upstream required)',async()=>{
  const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
  try {
    const port=s.address().port,base='http://127.0.0.1:'+port;
    let r=await fetch(base+'/health');assert.equal(r.status,200);assert.equal((await r.json()).status,'ok');
    r=await fetch(base+'/v1/cities?q=%E8%A5%BF%E5%AE%89');const cities=await r.json();assert.equal(cities.items[0].id,'cn-xian');
    r=await fetch(base+'/v1/weather?cityId=invalid&date=2026-10-29');assert.equal(r.status,404);assert.equal((await r.json()).error.code,'CITY_NOT_SUPPORTED');
  } finally {await new Promise(r=>s.close(r));}
});

test('S22 repeated weather requests share cache without resetting fetchedAt',async()=>{
  const originalFetch=globalThis.fetch;
  let calls=0;
  const fake={...upstream,hourly:{...upstream.hourly,time:[chinaDate()+'T07:00',chinaDate()+'T08:00']}};
  globalThis.fetch=(url,options)=>{
    if(String(url).includes('api.open-meteo.com')) {calls++;return Promise.resolve(new Response(JSON.stringify(fake),{status:200}));}
    return originalFetch(url,options);
  };
  const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try {
    const base='http://127.0.0.1:'+server.address().port;
    const {chinaDate}=await import('../server/index.mjs');
    const url=base+'/v1/weather?cityId=cn-xian&date='+chinaDate();
    const [a,b]=await Promise.all([originalFetch(url).then(r=>r.json()),originalFetch(url).then(r=>r.json())]);
    const c=await originalFetch(url).then(r=>r.json());
    assert.equal(calls,1);
    assert.equal(a.weather.fetchedAt,b.weather.fetchedAt);
    assert.equal(a.weather.fetchedAt,c.weather.fetchedAt);
  } finally {globalThis.fetch=originalFetch;await new Promise(r=>server.close(r));}
});

test('Region endpoints: fallback labels and invalid arguments are explicit',async()=>{
  const {catalogMode,searchRegions,listRegions}=await import('../server/catalog.mjs');
  if(catalogMode==='six-city-fallback') {
    assert.equal(listRegions('').length,6);
    assert.equal(searchRegions('西安')[0].id,'cn-xian');
  }
  const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
  try {
    const base='http://127.0.0.1:'+s.address().port;
    let r=await fetch(base+'/v1/regions');
    assert.equal(r.status,200);
    const body=await r.json();assert.equal(body.schemaVersion,1);
    assert.equal(body.catalogMode,catalogMode);
    r=await fetch(base+'/v1/regions/search?q=%E8%A5%BF%E5%AE%89');
    assert.equal(r.status,200);
    assert.ok((await r.json()).items.length>0);
    r=await fetch(base+'/v1/regions?parentId=../foo');
    assert.equal(r.status,400);
    r=await fetch(base+'/v1/regions/search?q=');
    assert.equal(r.status,400);
  }finally {await new Promise(r=>s.close(r));}
});

const richUpstream={
  timezone:'Asia/Shanghai',
  hourly_units:{temperature_2m:'°C',apparent_temperature:'°C',relative_humidity_2m:'%',dew_point_2m:'°C',
    wind_speed_10m:'m/s',wind_gusts_10m:'m/s',wind_direction_10m:'°',precipitation:'mm',precipitation_probability:'%',
    rain:'mm',showers:'mm',snowfall:'cm',cloud_cover:'%',visibility:'m'},
  hourly:{time:['2026-10-30T08:00','2026-10-30T09:00','2026-10-30T10:00'],temperature_2m:[16,17,18],
    apparent_temperature:[14,15,17],relative_humidity_2m:[88,82,70],dew_point_2m:[13,13,12],wind_speed_10m:[3,4,2],
    wind_gusts_10m:[7,9,5],wind_direction_10m:[90,110,130],precipitation_probability:[80,60,20],precipitation:[0,0.4,0.8],
    rain:[0,0.4,0.8],showers:[0,0,0],snowfall:[0,0,0],weather_code:[61,61,3],cloud_cover:[90,86,60],visibility:[9000,8000,12000],
    uv_index:[1,2,3],is_day:[1,1,1]},
  daily_units:{temperature_2m_max:'°C',temperature_2m_min:'°C',apparent_temperature_max:'°C',apparent_temperature_min:'°C',
    precipitation_probability_max:'%',precipitation_sum:'mm',rain_sum:'mm',snowfall_sum:'cm',sunshine_duration:'s',wind_speed_10m_max:'m/s',wind_gusts_10m_max:'m/s'},
  daily:{time:['2026-10-30'],weather_code:[61],temperature_2m_max:[22],temperature_2m_min:[13],apparent_temperature_max:[21],apparent_temperature_min:[11],
    precipitation_probability_max:[80],precipitation_sum:[4.2],rain_sum:[4.2],snowfall_sum:[0],uv_index_max:[6.5],sunshine_duration:[21600],wind_speed_10m_max:[5.4],
    wind_gusts_10m_max:[9.2],sunrise:['2026-10-30T06:18'],sunset:['2026-10-30T17:42']}
};

test('Stage5 adapter normalizes rich weather metrics and daily forecast',()=>{
  const data=adaptOpenMeteo(richUpstream,'330108','2026-10-30T00:00:00Z');
  assert.equal(data.hourly[0].apparentTemperatureC,14);
  assert.equal(data.hourly[0].relativeHumidityPct,88);
  assert.equal(data.hourly[0].windGustMs,9);
  assert.equal(data.hourly[0].precipitationProbability,0.6);
  assert.equal(data.hourly[0].rainMm,0.4);
  assert.equal(data.daily.length,1);
  assert.equal(data.daily[0].precipitationProbabilityMax,0.8);
  assert.equal(data.daily[0].uvIndexMax,6.5);
  assert.equal(data.daily[0].sunshineDurationSec,21600);
  assert.equal(data.daily[0].sunset,'2026-10-30T17:42:00+08:00');
});

test('Stage5 forecast endpoint requests seven-day rich weather fields',async()=>{
  const originalFetch=globalThis.fetch;let upstreamUrl='';
  globalThis.fetch=(url,options)=>{
    if(String(url).includes('api.open-meteo.com')){upstreamUrl=String(url);return Promise.resolve(new Response(JSON.stringify(richUpstream).replaceAll('2026-10-30',chinaDate()),{status:200}));}
    return originalFetch(url,options);
  };
  const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
  try{
    const base='http://127.0.0.1:'+s.address().port;
    const r=await originalFetch(base+'/v1/forecast?cityId=cn-xian');assert.equal(r.status,200);
    const body=await r.json();assert.equal(body.forecast.daily[0].uvIndexMax,6.5);
    const params=new URL(upstreamUrl).searchParams;
    assert.equal((Date.parse(params.get('end_date'))-Date.parse(params.get('start_date')))/86400000,7);
    assert.ok(upstreamUrl.includes('relative_humidity_2m'));
    assert.ok(upstreamUrl.includes('wind_gusts_10m'));
    assert.ok(upstreamUrl.includes('uv_index_max'));
    assert.ok(upstreamUrl.includes('sunshine_duration'));
    assert.ok(upstreamUrl.includes('sunrise'));
  }finally{globalThis.fetch=originalFetch;await new Promise(r=>s.close(r));}
});


const airUpstream={timezone:'Asia/Shanghai',hourly:{time:['2026-10-30T08:00','2026-10-30T09:00'],us_aqi:[48,72],pm2_5:[12,24],pm10:[26,42],nitrogen_dioxide:[18,31],ozone:[54,92]}};
test('Stage5 air quality adapter keeps AQI and pollutant units as reported',()=>{
  const data=adaptAirQuality(airUpstream,'330108','2026-10-30T00:00:00Z');
  assert.equal(data.hourly[1].usAqi,72);assert.equal(data.hourly[1].pm25,24);assert.equal(data.hourly[1].ozone,92);
  assert.match(data.source,/CAMS/);
});

test('Stage5 air-quality endpoint is separate from clothing thermal weather',async()=>{
  const originalFetch=globalThis.fetch;let requested='';
  globalThis.fetch=(url,options)=>{
    if(String(url).includes('air-quality-api.open-meteo.com')){requested=String(url);return Promise.resolve(new Response(JSON.stringify(airUpstream),{status:200}));}
    return originalFetch(url,options);
  };
  const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
  try{
    const base='http://127.0.0.1:'+s.address().port;const r=await originalFetch(base+'/v1/air-quality?cityId=cn-xian');
    assert.equal(r.status,200);const body=await r.json();assert.equal(body.airQuality.hourly[0].usAqi,48);
    assert.ok(requested.includes('us_aqi'));assert.ok(requested.includes('pm2_5'));assert.ok(requested.includes('forecast_days=7'));
  }finally{globalThis.fetch=originalFetch;await new Promise(r=>s.close(r));}
});

test('morning, evening and midnight use interval-end readings, without leaking the boundary day',()=>{
  const date='2026-10-31';
  const time=Array.from({length:25},(_,i)=>new Date(Date.parse(date)+i*3600000).toISOString().slice(0,16));
  const values=time.map((_,i)=>i);
  const h={time,temperature_2m:values,wind_speed_10m:values,precipitation:values,precipitation_probability:values,
    rain:values,showers:values,snowfall:values,wind_gusts_10m:values,uv_index:values,relative_humidity_2m:time.map(()=>null)};
  const data=adaptOpenMeteo({timezone:'Asia/Shanghai',hourly:h,daily:{time:[date,'2026-11-01']}},'x',date+'T00:00:00Z',date,date);
  assert.equal(data.hourly.length,24);
  assert.deepEqual(data.daily.map(d=>d.date),[date]);
  for(const i of [8,18,23]) {
    const row=data.hourly[i];
    assert.equal(row.temperatureC,i);
    for(const name of ['windGustMs','uvIndex','precipitationMm','rainMm','showersMm','snowfallCm'])assert.equal(row[name],i+1,name);
    assert.equal(row.precipitationProbability,(i+1)/100);
  }
  assert.ok(data.missingFields.includes('relativeHumidityPct'));
  assert.ok(!data.missingFields.includes('precipitationMm'));
  h.time[9]='2026-10-31T09:30';
  assert.throws(()=>adaptOpenMeteo({timezone:'Asia/Shanghai',hourly:h},'x',date),InvalidUpstream);
});

test('missing adjacent hour cannot shift later interval values across a gap',()=>{
  const data=adaptOpenMeteo({...upstream,hourly:{...upstream.hourly,time:['2026-10-29T07:00','2026-10-29T09:00']}},'x','2026-10-29T00:00:00Z');
  assert.equal(data.hourly[0].precipitationProbability,null);
  assert.equal(data.hourly[0].precipitationMm,null);
});

test('custom air relay receives its configured token',async()=>{
  const original=globalThis.fetch,env=process.env;
  const previous=[env.OPEN_METEO_AIR_UPSTREAM_URL,env.OPEN_METEO_RELAY_TOKEN];
  env.OPEN_METEO_AIR_UPSTREAM_URL='https://air-relay.invalid/test';
  env.OPEN_METEO_RELAY_TOKEN='fixture-only';
  let headers;
  globalThis.fetch=(url,options)=>{
    if(String(url).startsWith(env.OPEN_METEO_AIR_UPSTREAM_URL)){headers=options.headers;return Promise.resolve(Response.json(airUpstream));}
    return original(url,options);
  };
  const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
  try {
    const r=await original('http://127.0.0.1:'+s.address().port+'/v1/air-quality?cityId=cn-beijing');
    assert.equal(r.status,200);assert.equal(headers['X-Wearcast-Token'],'fixture-only');
  }finally{
    globalThis.fetch=original;
    ['OPEN_METEO_AIR_UPSTREAM_URL','OPEN_METEO_RELAY_TOKEN'].forEach((key,i)=>{
      if(previous[i]===undefined)delete env[key];else env[key]=previous[i];
    });
    await new Promise(r=>s.close(r));
  }
});
