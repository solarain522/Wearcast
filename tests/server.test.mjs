import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptOpenMeteo, InvalidUpstream } from '../server/adapter.mjs';
import {createServer,dateAllowed} from '../server/index.mjs';
const upstream={timezone:'Asia/Shanghai',hourly_units:{temperature_2m:'°C',wind_speed_10m:'m/s',precipitation:'mm',precipitation_probability:'%'},
  hourly:{time:['2026-10-29T07:00','2026-10-29T08:00'],temperature_2m:[15,16],wind_speed_10m:[5,6],precipitation_probability:[70,20],precipitation:[1,2]}};
test('adapter preserves units, probability, prior-hour precipitation mapping and fetchedAt',()=>{
  const data=adaptOpenMeteo(upstream,'cn-xian','2026-10-29T00:00:00Z');
  assert.equal(data.hourly[0].precipitationProbability,0.7);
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
  const fake={...upstream,hourly:{...upstream.hourly,time:['2026-10-29T07:00','2026-10-29T08:00']}};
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
