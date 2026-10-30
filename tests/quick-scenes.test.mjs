import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickBlocks, toggleQuickStatus, buildQuickPlanRequest, suggestIndoorAdjustments } from '../build/core/quick-scenes.js';
import { planLayeredOutfit } from '../build/core/outfit-planner.js';
import { matchWardrobe } from '../build/core/wardrobe-match.js';

const date='2026-11-02';
const now='2026-11-02T06:00:00+08:00';
const profile={schemaVersion:1,revision:1,cityId:'cn-xian',thermalPreference:'neutral',
  excludedCategories:[],carryPreference:'normal'};
function weather(){
  const hourly=[];
  for(let h=0;h<24;h++){
    const temp=h<10?11:h<16?24:14;
    hourly.push({time:`${date}T${String(h).padStart(2,'0')}:00:00+08:00`,
      temperatureC:temp,windSpeedMs:3,precipitationProbability:0.1,precipitationMm:0});
  }
  return {cityId:'cn-xian',timeZone:'Asia/Shanghai',source:'fixture',sourceMode:'live',
    fetchedAt:now,coverageStart:hourly[0].time,coverageEnd:`${date}T23:59:59+08:00`,hourly};
}
const wardrobe=[
  {id:'tee',name:'T恤',category:'top',warmth:'薄款'},
  {id:'knit',name:'针织衫',category:'top',warmth:'适中'},
  {id:'coat',name:'外套',category:'outer',warmth:'厚款',maxInnerBulk:4},
  {id:'pants',name:'长裤',category:'bottom',warmth:'适中'},
  {id:'shoes',name:'鞋',category:'shoes',warmth:'适中'}
];
test('weather windows cover 07–23 without overlaps, splitting temperature swings',()=>{
  const blocks=makeQuickBlocks(date,weather());
  assert.equal(blocks[0].startHHmm,'07:00');
  assert.equal(blocks.at(-1).endHHmm,'23:00');
  assert.ok(blocks.length>=4);
  for(let i=1;i<blocks.length;i++)assert.equal(blocks[i-1].endHHmm,blocks[i].startHHmm);
  assert.ok(blocks.every(b=>b.statuses.length===0));
});
test('missing forecast still produces fixed click-only windows with unknown temperatures',()=>{
  const blocks=makeQuickBlocks(date,null);
  assert.ok(blocks.length>0);
  assert.ok(blocks.every(b=>b.minTempC===null&&b.maxTempC===null));
});
test('per-window multi-select preserves indoor and outdoor; incompatible settings remain exclusive',()=>{
  let b=makeQuickBlocks(date,weather())[0];
  b=toggleQuickStatus(b,'indoor');b=toggleQuickStatus(b,'outdoor');
  assert.deepEqual(b.statuses,['indoor','outdoor']);
  b=toggleQuickStatus(b,'coolIndoor');b=toggleQuickStatus(b,'warmIndoor');
  assert.equal(b.statuses.includes('coolIndoor'),false);
  b=toggleQuickStatus(b,'noChange');b=toggleQuickStatus(b,'privateChange');
  assert.equal(b.statuses.includes('noChange'),false);
});
test('quick input produces a realistic V2 planner request and honors day states',()=>{
  const blocks=makeQuickBlocks(date,weather()).map((b,i)=>({
    ...b,statuses:i===0?['outdoor','walk']:i===1?['indoor','sit','coolIndoor']:['indoor','outdoor','active']
  }));
  const result=buildQuickPlanRequest(date,now,blocks,weather(),profile,wardrobe,[],9,0.8);
  assert.ok(result.request);
  const req=result.request;
  assert.equal(req.scenes.length,blocks.length);
  assert.equal(req.scenes[0].temperatureC,11);
  assert.equal(req.scenes[1].temperatureC,18);
  assert.equal(req.preference.carryCapacityUnits,9);
  assert.equal(req.preference.actionCost,0.8);
  assert.ok(result.warnings.some(x=>x.includes('切换点')));
  const planned=planLayeredOutfit(req);
  assert.notEqual(planned.status,'unavailable',planned.warnings.join('; '));
  assert.ok(planned.initialWornIds.length>0);
  assert.ok(planned.timeline.every(t=>t.wornIds.length>0));
});
test('an unknown time block is explicitly labeled conservative; old weather is rejected',()=>{
  const blocks=makeQuickBlocks(date,weather());blocks[0].statuses=['indoor'];
  const result=buildQuickPlanRequest(date,now,blocks,weather(),profile,wardrobe);
  assert.ok(result.warnings.some(x=>x.includes('尚未选择状态')));
  assert.ok(result.request);
  assert.equal(result.request.scenes[1].environment,'outdoor');
  const old={...weather(),fetchedAt:`${date}T01:00:00+08:00`};
  const rejected=buildQuickPlanRequest(date,now,blocks,old,profile,wardrobe);
  assert.equal(rejected.request,null);
});
test('unavailable wardrobe items are excluded from old matching results',()=>{
  const outfit={base:[{categoryId:'shortSleeve',label:'短袖',requiredAttributes:[]}],
    outer:[],bottoms:[],footwear:[]};
  const result=matchWardrobe(outfit,[{id:'dirty',category:'top',warmth:'薄款',status:'unavailable'},
    {id:'clean',category:'top',warmth:'薄款',status:'ready'}]);
  assert.deepEqual(result[0].candidateIds,['clean']);
});

test('mixed indoor/outdoor windows get event-triggered removable layers without inventing switch times',()=>{
  const w=weather();
  for(const h of w.hourly)h.temperatureC=5;
  const blocks=makeQuickBlocks(date,w).map(b=>({...b,statuses:['indoor','outdoor','sit','warmIndoor']}));
  const richerWardrobe=[...wardrobe];
  const req=buildQuickPlanRequest(date,now,blocks,w,profile,richerWardrobe,[],9,0.1).request;
  const plan=planLayeredOutfit(req);
  assert.notEqual(plan.status,'unavailable');
  const tips=suggestIndoorAdjustments(req,plan,blocks);
  assert.ok(tips.length>0,'cold outdoor + warm indoor should yield removable layers');
  assert.ok(tips.every(t=>t.removeIds.length>0&&t.afterDiscomfort<t.beforeDiscomfort));
  assert.ok(tips.every(t=>!Object.hasOwn(t,'switchTimestamp')));
  const blocked=blocks.map(b=>({...b,statuses:b.statuses.concat('noChange')}));
  assert.deepEqual(suggestIndoorAdjustments(req,plan,blocked),[]);
});
