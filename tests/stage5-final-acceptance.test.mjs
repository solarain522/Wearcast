import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planLayeredHome} from '../build/core/layered-home.js';
import {findV2Alternatives} from '../build/core/layered-alternatives.js';
import {auditSavedThermalFeedback} from '../build/core/field-benchmark.js';
import {parseImageDataUrl,normalizeGarmentSuggestion,recognizeGarment} from '../server/garment-vision.mjs';
import {createServer} from '../server/index.mjs';
const file=url=>readFileSync(new URL(url,import.meta.url),'utf8');
const now='2026-12-01T07:10:00+08:00';
function data(){
  const start='2026-12-01T07:00:00+08:00',end='2026-12-01T08:00:00+08:00';
  const weather={schemaVersion:1,cityId:'cn-xian',timeZone:'Asia/Shanghai',sourceMode:'live',source:'test',
    fetchedAt:'2026-12-01T07:09:00+08:00',issuedAt:'2026-12-01T07:09:00+08:00',coverageStart:start,coverageEnd:end,
    hourly:[{time:start,temperatureC:12,windSpeedMs:3,precipitationProbability:0.1,precipitationMm:0.1}],daily:[],missingFields:[]};
  const req={schemaVersion:1,inputRevision:2,context:{targetDate:'2026-12-01',now,timeZone:'Asia/Shanghai',cityId:'cn-xian'},
    profile:{schemaVersion:1,revision:1,cityId:'cn-xian',thermalPreference:'neutral',excludedCategories:[],carryPreference:'normal'},
    itinerary:{mode:'personalized',segments:[{id:'walk',label:'散步',start,end,environment:'outdoor',
      outdoorMinutes:60,activity:'light',transport:'walk',dressCode:'casual',indoorClimate:'neutral'}]},
    today:{excludedCategories:[],goal:'comfort'},weather,sceneAdjustments:[]};
  const items=[
    {id:'t1',name:'自己的衬衫',category:'top',warmth:'薄款'},
    {id:'t2',name:'自己的厚卫衣',category:'top',warmth:'厚款'},
    {id:'o1',name:'自己的外套',category:'outer',warmth:'适中'},
    {id:'p1',name:'自己的裤子',category:'bottom',warmth:'适中'},
    {id:'p2',name:'自己的厚裤',category:'bottom',warmth:'厚款'},
    {id:'s1',name:'自己的鞋',category:'shoes',warmth:'适中'},
    {id:'s2',name:'自己的靴子',category:'shoes',warmth:'厚款'}];
  return {req,items};
}

test('stage 5: missing shoes outputs limited real upper only, never invents a full V2 plan',()=>{
  const {req,items}=data();const only=items.filter(x=>!['shoes','bottom'].includes(x.category));
  const before=JSON.stringify(only);
  const decision=planLayeredHome(req,only);
  assert.equal(decision.plan,null);assert.ok(decision.partial);
  assert.deepEqual(decision.partial.missingZones,['下装','鞋履']);
  assert.ok(decision.partial.scenes.every(s=>s.wornIds.every(id=>only.some(x=>x.id===id))));
  assert.equal(JSON.stringify(only),before);
});

test('stage 5: mixed activity uses conservative outdoor exposure without inventing transition times',()=>{
  const {req,items}=data();req.itinerary.segments[0].environment='mixed';
  const tops=items.filter(x=>x.category==='top');
  const decision=planLayeredHome(req,tops);
  assert.equal(decision.plan,null);
  assert.ok(decision.partial);
  assert.ok(decision.partial.scenes.every(s=>s.wornIds.every(id=>tops.some(item=>item.id===id))));
  assert.ok(decision.warnings.some(w=>w.includes('按整个时段的室外天气保守估计')));
});

test('stage 5: full alternatives replan with a real item removed and no invented IDs',()=>{
  const {req,items}=data();const base=planLayeredHome(req,items);
  assert.ok(base.plan);
  const candidates=findV2Alternatives(req,items,base.plan);
  assert.ok(candidates.length<=3);
  for(const c of candidates){
    assert.ok(base.plan.initialWornIds.includes(c.excludedId));
    assert.ok(c.replacementIds.every(id=>items.some(x=>x.id===id)));
    assert.ok(!c.replacementIds.includes(c.excludedId));
    const rerun=planLayeredHome(req,items.filter(x=>x.id!==c.excludedId));
    assert.ok(rerun.plan);
    assert.deepEqual(c.replacementIds,rerun.plan.initialWornIds);
  }
  assert.deepEqual(findV2Alternatives(req,items,base.plan).map(x=>x.excludedId),candidates.map(x=>x.excludedId));
});

test('stage 5: field audit skips legacy feedback without recorded outfit/prediction',()=>{
  const rows=[
    {sensation:'comfortable',wornIds:['x'],predictedDiscomfort:1},
    {sensation:'tooHot',wornIds:['x'],predictedDiscomfort:0.3},
    {sensation:'comfortable',wornIds:['y'],predictedDiscomfort:4},
    {sensation:'tooCold'},
    {sensation:'comfortable',wornIds:[],predictedDiscomfort:1}
  ];
  const report=auditSavedThermalFeedback(rows);
  assert.equal(report.total,5);assert.equal(report.comparable,3);
  assert.equal(report.skipped,2);assert.equal(report.strongDisagreements,2);
  assert.equal(report.disagreementRate,0.667);
});

test('stage 5: image requires real bytes and category; never trusts rainproof flags',()=>{
  const bytes=Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4]);
  const url='data:image/png;base64,'+bytes.toString('base64');
  assert.equal(parseImageDataUrl(url).bytes.length,bytes.length);
  assert.throws(()=>parseImageDataUrl('https://attacker.test/cat.png'),/IMAGE_INVALID/);
  assert.throws(()=>parseImageDataUrl('data:image/jpeg;base64,'+bytes.toString('base64')),/IMAGE_INVALID/);
  assert.equal(normalizeGarmentSuggestion({name:'test',category:'garbage'}),null);
  const recognized=normalizeGarmentSuggestion({name:'防水夹克',category:'outer',warmth:'厚款',color:'黑色',rainproof:true,windproof:true});
  assert.ok(recognized);assert.equal(recognized.rainproof,undefined);
});

test('stage 5: optional vision backend uses model key only server-side and validates output',async()=>{
  const key=process.env.ARK_API_KEY,model=process.env.ARK_VISION_MODEL;
  try {
    process.env.ARK_API_KEY='unit-test-only-key';process.env.ARK_VISION_MODEL='test-model';
    const dataUrl='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4]).toString('base64');
    const recognized=await recognizeGarment(dataUrl,async (url,opts)=>{
      assert.match(url,/ark.cn-beijing.volces.com/);
      assert.equal(opts.headers.Authorization,'Bearer unit-test-only-key');
      assert.match(opts.body,/data:image\/png;base64/);
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({name:'灰色毛衣',category:'top',warmth:'适中',color:'灰色'})}}]}),{status:200});
    });
    assert.equal(recognized.name,'灰色毛衣');
  }finally{
    if(key===undefined)delete process.env.ARK_API_KEY;else process.env.ARK_API_KEY=key;
    if(model===undefined)delete process.env.ARK_VISION_MODEL;else process.env.ARK_VISION_MODEL=model;
  }
});

test('stage 5: app exposes explicit AI preview and partial/alternatives, no new permissions',()=>{
  const wardrobe=file('../entry/src/main/ets/components/WardrobePage.ets');
  const today=file('../entry/src/main/ets/components/today/TodayOverview.ets');
  const layer=file('../entry/src/main/ets/components/today/LayeredPlanCard.ets');
  const server=file('../server/index.mjs');
  const module=file('../entry/src/main/module.json5');
  assert.match(wardrobe,/采纳到表单/);assert.match(wardrobe,/不采用/);
  assert.match(wardrobe,/AI 识别这件衣物/);assert.match(wardrobe,/防雨、防风/);
  assert.match(today,/PartialUpperCard/);assert.match(layer,/换一套试试/);
  assert.match(server,/handleVision/);assert.doesNotMatch(module,/READ_MEDIA/);
});

test('stage 5: backend disabled does not break existing weather endpoints',async()=>{
  const savedKey=process.env.ARK_API_KEY,savedModel=process.env.ARK_VISION_MODEL;
  delete process.env.ARK_API_KEY;delete process.env.ARK_VISION_MODEL;
  const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try {
    const base='http://127.0.0.1:'+server.address().port;
    const stat=await fetch(base+'/v1/garment-vision/status');
    assert.equal((await stat.json()).enabled,false);
    const image=await fetch(base+'/v1/garment-vision',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
    assert.equal(image.status,503);
    const health=await fetch(base+'/health');assert.equal(health.status,200);
  }finally{
    await new Promise(r=>server.close(r));
    if(savedKey!==undefined)process.env.ARK_API_KEY=savedKey;
    if(savedModel!==undefined)process.env.ARK_VISION_MODEL=savedModel;
  }
});

test('stage 5: HTTPS vision proxy validates body and returns only bounded suggestion',async()=>{
  const oldKey=process.env.ARK_API_KEY,oldModel=process.env.ARK_VISION_MODEL,oldFetch=globalThis.fetch;
  process.env.ARK_API_KEY='local-unit-test-only';process.env.ARK_VISION_MODEL='vision-test-endpoint';
  let seen=0;
  globalThis.fetch=(url,opts)=>{
    if(String(url).startsWith('https://ark.cn-beijing.volces.com/')){
      seen++;
      return Promise.resolve(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({
        name:'蓝色夹克',category:'outer',warmth:'薄款',color:'蓝',rainproof:true,windproof:true
      })}}]}),{status:200}));
    }
    return oldFetch(url,opts);
  };
  const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const valid='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,4,3,2,1]).toString('base64');
    const r=await oldFetch(base+'/v1/garment-vision',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({dataUrl:valid})
    });
    assert.equal(r.status,200);
    const parsed=await r.json();
    assert.equal(parsed.recognized.name,'蓝色夹克');
    assert.ok(!('rainproof' in parsed.recognized));
    const bad=await oldFetch(base+'/v1/garment-vision',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({dataUrl:'http://internal'})
    });
    assert.equal(bad.status,400);assert.equal(seen,1);
  }finally{
    await new Promise(r=>server.close(r));
    globalThis.fetch=oldFetch;
    if(oldKey===undefined)delete process.env.ARK_API_KEY;else process.env.ARK_API_KEY=oldKey;
    if(oldModel===undefined)delete process.env.ARK_VISION_MODEL;else process.env.ARK_VISION_MODEL=oldModel;
  }
});
