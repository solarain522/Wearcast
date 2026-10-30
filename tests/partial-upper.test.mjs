import test from 'node:test';
import assert from 'node:assert/strict';
import {upgradeWardrobe} from '../build/core/layering.js';
import {planPartialUpper} from '../build/core/partial-upper.js';

const wardrobe=[
  {id:'shell',name:'冲锋衣',category:'outer',warmth:'适中',subtypeId:'rain_shell',windproof:true,rainproof:true},
  {id:'hoodie',name:'卫衣',category:'top',warmth:'适中'},
  {id:'sweater',name:'针织衫',category:'top',warmth:'适中'},
  {id:'shirt',name:'衬衫',category:'top',warmth:'薄款'}
];
function request(temp=12,excludedIds=[]) {
  return {schemaVersion:2,garments:upgradeWardrobe(wardrobe),
    scenes:[{id:'one',label:'参考天气',start:'2026-10-31T00:00:00Z',end:'2026-10-31T01:00:00Z',
      environment:'outdoor',temperatureC:temp,windSpeedMs:3,precipitationProbability:0.1,
      activity:'light',changeOpportunity:'none',dressCode:'casual'}],
    preference:{thermalBias:'neutral',carryCapacityUnits:5,actionCost:0.3},excludedIds};
}
test('partial upper still recommends real worn IDs when lower/feet absent',()=>{
  const result=planPartialUpper(request());
  assert.ok(result);
  assert.deepEqual(result.missingZones,['下装','鞋履']);
  assert.equal(result.scenes.length,1);
  assert.ok(result.scenes[0].wornIds.length>0);
  assert.ok(result.scenes[0].wornIds.every(id=>wardrobe.some(g=>g.id===id)));
  assert.ok(result.limitations.length>=2);
});
test('partial upper honors exclusion, does not silently return excluded item',()=>{
  const result=planPartialUpper(request(7,['shell','hoodie','sweater']));
  assert.deepEqual(result.scenes[0].wornIds,['shirt']);
});
test('all upper items excluded => no partial plan',()=>{
  assert.equal(planPartialUpper(request(7,wardrobe.map(x=>x.id))),null);
});
test('temperature changes upper choice in test wardrobe',()=>{
  const cold=planPartialUpper(request(-2));
  const hot=planPartialUpper(request(30));
  assert.ok(cold && hot);
  assert.notDeepEqual(cold.scenes[0].wornIds,hot.scenes[0].wornIds);
});
test('accessory-only wardrobe generates no upper suggestion',()=>{
  const req=request();req.garments=[];
  assert.equal(planPartialUpper(req),null);
});
test('unavailable upper items are not recommended',()=>{
  const req=request();
  req.garments=req.garments.map(g=>g.id==='shell'?{...g,status:'unavailable'}:g);
  const result=planPartialUpper(req);
  assert.ok(result);
  assert.ok(result.scenes[0].wornIds.every(id=>id!=='shell'));
});
test('adds no invented garments: required missing lower and shoes remain flagged',()=>{
  const req=request();
  req.garments.push(...upgradeWardrobe([
    {id:'pants',name:'牛仔裤',category:'bottom',warmth:'适中'}
  ]));
  const result=planPartialUpper(req);
  assert.ok(result);
  assert.deepEqual(result.missingZones,['鞋履']);
  assert.ok(result.scenes[0].wornIds.every(id=>id!=='pants'));
});
