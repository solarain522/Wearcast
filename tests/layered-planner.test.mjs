import test from 'node:test';
import assert from 'node:assert/strict';
import {upgradeWardrobe,compatibleZone} from '../build/core/layering.js';
import {assessComfort} from '../build/core/comfort.js';
import {planLayeredOutfit} from '../build/core/outfit-planner.js';

function clothes() {
  return upgradeWardrobe([
    {id:'base',name:'薄打底',category:'top',warmth:'薄款',layerRole:'base'},
    {id:'sweater',name:'卫衣',category:'top',warmth:'适中',layerRole:'mid'},
    {id:'puffer',name:'羽绒服',category:'outer',warmth:'厚款',layerRole:'insulation',maxInnerBulk:4.5},
    {id:'shell',name:'防风雨外套',category:'outer',warmth:'薄款',layerRole:'shell',maxInnerBulk:6,windproof:true,rainproof:true},
    {id:'leggings',name:'秋裤',category:'bottom',warmth:'薄款',layerRole:'lowerBase'},
    {id:'pants',name:'长裤',category:'bottom',warmth:'适中',layerRole:'lowerOuter',maxInnerBulk:3},
    {id:'shoes',name:'运动鞋',category:'shoes',warmth:'适中',rainReady:true}
  ]);
}
function scene(id, hour, props={}) {
  const hh=String(hour).padStart(2,'0');
  return {id,label:id,start:`2026-12-01T${hh}:00:00+08:00`,end:`2026-12-01T${hh}:45:00+08:00`,
    environment:'outdoor',temperatureC:2,windSpeedMs:7,precipitationProbability:0,
    activity:'sedentary',changeOpportunity:'public',dressCode:'casual',...props};
}
function request(scenes=[scene('morning',7),scene('room',8,{environment:'indoor',temperatureC:23,windSpeedMs:0})],props={}) {
  return {schemaVersion:2,garments:clothes(),scenes,
    preference:{thermalBias:'neutral',carryCapacityUnits:9,actionCost:0.2},...props};
}

test('Legacy wardrobe maps same-category tops to different layer roles; two outer coats remain available',()=>{
  const c=clothes();
  assert.deepEqual(c.filter(x=>x.zone==='upper').map(x=>x.role),['base','mid','insulation','shell']);
  assert.equal(compatibleZone(c.filter(x=>x.zone==='upper'),'upper'),true);
});
test('Multi-layer winter plan can wear base + sweatshirt + two separate coats',()=>{
  const p=planLayeredOutfit(request([scene('cold',7,{temperatureC:0,windSpeedMs:9})]));
  assert.notEqual(p.status,'unavailable');
  for(const id of ['base','sweater','puffer','shell']) assert.ok(p.initialWornIds.includes(id),id);
  assert.equal(new Set(p.wardrobeItemIds).size,p.wardrobeItemIds.length);
});
test('Cold morning and warm classroom generate removals, without losing garments',()=>{
  const p=planLayeredOutfit(request());
  assert.notEqual(p.status,'unavailable');
  assert.ok(p.timeline[1].takeOffIds.length>0);
  assert.deepEqual(p.timeline[1].carriedIds.filter(id=>p.timeline[1].takeOffIds.includes(id)),p.timeline[1].takeOffIds.slice().sort((a,b)=>p.timeline[1].carriedIds.indexOf(a)-p.timeline[1].carriedIds.indexOf(b)));
  for(const t of p.timeline) assert.deepEqual(
    new Set([...t.wornIds,...t.carriedIds]),new Set(p.wardrobeItemIds));
});
test('Private inner leggings and trousers must remain on across public changes',()=>{
  const p=planLayeredOutfit(request([
    scene('cold',7,{temperatureC:-6}),
    scene('hot-room',8,{environment:'indoor',temperatureC:29,windSpeedMs:0})
  ]));
  assert.notEqual(p.status,'unavailable');
  for(const id of ['leggings','pants','base']) {
    assert.equal(p.timeline[0].wornIds.includes(id),p.timeline[1].wornIds.includes(id),id);
  }
});
test('Public transitions cannot expose inner base under an unchanged outer garment',()=>{
  const c=clothes();
  const p=planLayeredOutfit(request([
    scene('cold',7,{temperatureC:-5}),
    scene('room',8,{environment:'indoor',temperatureC:22,windSpeedMs:0})],{garments:c}));
  assert.notEqual(p.status,'unavailable');
  assert.ok(p.timeline[1].takeOffIds.every(id=>c.find(g=>g.id===id).changePrivacy==='easy'));
});
test('No bag capacity means no garments can become packed at any point',()=>{
  const r=request();r.preference.carryCapacityUnits=0;
  const p=planLayeredOutfit(r);
  assert.notEqual(p.status,'unavailable');
  for(const t of p.timeline) assert.equal(t.carriedIds.length,0);
});
test('Heavy rain requires verified flags; missing verification adds warning, not fake waterproofing',()=>{
  const items=clothes().map(g=>({...g,rainproof:false,windproof:false,rainReady:false}));
  const p=planLayeredOutfit(request([scene('rain',7,{precipitationProbability:0.9,windSpeedMs:8})],{garments:items}));
  assert.equal(p.status,'limited');
  assert.ok(p.warnings.some(x=>x.includes('防风')||x.includes('防雨')));
  assert.ok(p.timeline[0].comfort.protectionPenalty>0);
});
test('Missing essential categories produces explicit unavailable result',()=>{
  const p=planLayeredOutfit(request([scene('only',7)],{garments:clothes().filter(g=>g.zone!=='feet')}));
  assert.equal(p.status,'unavailable');
  assert.equal(p.timeline.length,0);
});
test('Thermal base leggings cannot form a complete lower-body outfit alone',()=>{
  const lower=clothes().filter(g=>g.zone==='lower'&&g.role==='lowerBase');
  assert.equal(compatibleZone(lower,'lower'),false);
  const shell=clothes().filter(g=>g.zone==='lower'&&
    (g.role==='lowerBase'||g.role==='lowerShell'));
  assert.equal(compatibleZone(shell,'lower'),true);
});
test('Cold upper-body outfit requires a base layer and an insulation layer',()=>{
  const c=clothes();
  const cold=scene('cold',7,{temperatureC:0,windSpeedMs:2});
  const baseOnly=c.filter(g=>g.zone!=='upper'||g.role==='base');
  const p=planLayeredOutfit(request([cold],{garments:baseOnly}));
  assert.equal(p.status,'unavailable');
  assert.ok(p.warnings.some(x=>x.includes('低温场景缺少完整上半身分层')));
  const layered=planLayeredOutfit(request([cold]));
  assert.notEqual(layered.status,'unavailable');
});
test('Severe local cold deficit blocks a complete recommendation',()=>{
  const weak=clothes().map(g=>({...g,warmth:0}));
  const p=planLayeredOutfit(request([scene('freezing',7,{temperatureC:-15,windSpeedMs:10})],{garments:weak}));
  assert.equal(p.status,'unavailable');
  assert.ok(p.warnings.some(x=>x.includes('局部保暖缺口较大')));
});
test('Incompatible narrow shell cannot surround bulky insulation',()=>{
  const upper=clothes().filter(g=>g.zone==='upper').map(g=>g.id==='shell'?{...g,maxInnerBulk:0.5}:g);
  assert.equal(compatibleZone(upper,'upper'),false);
});
test('Planner is deterministic for identical inputs',()=>{
  const r=request();
  assert.deepEqual(planLayeredOutfit(r),planLayeredOutfit(r));
});
test('Overlapping itinerary is rejected rather than silently re-ordered',()=>{
  const p=planLayeredOutfit(request([
    scene('a',7,{end:'2026-12-01T09:00:00+08:00'}),
    scene('b',8)
  ]));
  assert.equal(p.status,'unavailable');
  assert.ok(p.warnings.some(x=>x.includes('重叠')));
});
test('Comfort score changes with activity level, but does not pretend to be measured clo',()=>{
  const r=request();
  const still=assessComfort(r.scenes[0],r.preference,r.garments);
  const moving=assessComfort({...r.scenes[0],activity:'moderate'},r.preference,r.garments);
  assert.notEqual(still.upperNeed,moving.upperNeed);
  assert.ok(still.upperProvided>0);
});
test('Legacy clothing protection remains opt-in; unknown attributes never become true',()=>{
  const items=upgradeWardrobe([{id:'jacket',name:'冲锋衣',category:'outer',warmth:'薄款'}]);
  assert.equal(items[0].rainproof,false);
  assert.equal(items[0].windproof,false);
});
test('Excluding one item never silently brings it into selected kit',()=>{
  const p=planLayeredOutfit(request([scene('cold',7)],{excludedIds:['puffer']}));
  assert.notEqual(p.status,'unavailable');
  assert.ok(!p.wardrobeItemIds.includes('puffer'));
});

// V1 compatibility bridge: reuses the existing city/weather/itinerary shapes.
const {adaptV1ToLayered} = await import('../build/core/layered-adapter.js');
function v1Fixture() {
  return {context:{now:'2026-12-01T07:00:00+08:00',targetDate:'2026-12-01',cityId:'x',timeZone:'Asia/Shanghai'},
    profile:{thermalPreference:'neutral',carryPreference:'normal'},
    itinerary:{mode:'personalized',segments:[{id:'walk',label:'晨间步行',
      start:'2026-12-01T07:15:00+08:00',end:'2026-12-01T08:15:00+08:00',
      environment:'outdoor',activity:'light',dressCode:'casual',outdoorMinutes:60,transport:'walk',indoorClimate:'unknown'}]},
    weather:{fetchedAt:'2026-12-01T06:55:00+08:00',hourly:[
      {time:'2026-12-01T07:00:00+08:00',temperatureC:1,windSpeedMs:6,precipitationProbability:0,precipitationMm:0},
      {time:'2026-12-01T08:00:00+08:00',temperatureC:9,windSpeedMs:2,precipitationProbability:0,precipitationMm:0}]
    }};
}
test('V1 adapter expands hourly outdoor weather, preserves no-change rule inside same segment',()=>{
  const a=adaptV1ToLayered(v1Fixture(),[]);
  assert.ok(a.request);
  assert.equal(a.request.scenes.length,2);
  assert.equal(a.request.scenes[0].temperatureC,1);
  assert.equal(a.request.scenes[1].temperatureC,9);
  assert.equal(a.request.scenes[1].changeOpportunity,'none');
});
test('V1 adapter refuses to invent a mixed indoor/outdoor schedule',()=>{
  const v=v1Fixture();v.itinerary.segments[0].environment='mixed';
  v.itinerary.segments[0].outdoorMinutes=10;
  const a=adaptV1ToLayered(v,[]);
  assert.deepEqual(a.request.scenes.map(s=>[s.mixed.outdoorMinutes,s.mixed.durationMinutes,s.changeOpportunity]),
    [[10,60,'public'],[10,60,'none']]);
  assert.equal(Date.parse(a.request.scenes[1].start),Date.parse(v.weather.hourly[1].time));
  assert.ok(a.warnings[0].includes('混合'));
});
test('V1 adapter rejects stale weather',()=>{
  const v=v1Fixture();v.weather.fetchedAt='2026-11-30T10:00:00+08:00';
  assert.equal(adaptV1ToLayered(v,[]).request,null);
});
test('Lower body supports thermals beneath trousers on a sufficiently cold day',()=>{
  const p=planLayeredOutfit(request([scene('freezing',7,{temperatureC:-12,windSpeedMs:2})]));
  assert.notEqual(p.status,'unavailable');
  assert.ok(p.initialWornIds.includes('leggings'));
  assert.ok(p.initialWornIds.includes('pants'));
});
