import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  emptyV2Personalization, normalizeV2Personalization, recordV2Thermal,
  undoLastV2Thermal, thermalCalibrationFromHistory,
  recordV2GarmentComparison, garmentCalibrationFromHistory,
  undoLastV2GarmentComparison, comparableV2Pairs, proposeQuickActivity
} from '../build/core/personalization-v2.js';
import { planLayeredHome } from '../build/core/layered-home.js';
import { prepareWardrobeForV2 } from '../build/core/wardrobe-v2.js';

const stamp='2026-12-01T05:00:00Z';
const feedback=(id='one',region='torso',sensation='slightlyCold',sceneId='s1')=>
  ({id,cityId:'cn-xian',date:'2026-12-01',sceneId,recordedAt:stamp,region,sensation});
const clothes=[
  {id:'one',name:'长袖A',category:'top',warmth:'适中',subtypeId:'long_tee'},
  {id:'two',name:'长袖B',category:'top',warmth:'适中',subtypeId:'long_tee'},
  {id:'three',name:'长裤',category:'bottom',warmth:'适中'},
  {id:'four',name:'运动鞋',category:'shoes',warmth:'适中'}
];
const layer=()=>prepareWardrobeForV2(clothes).garments;

test('explicit actual wear confirmation required; history does not mutate input',()=>{
  const original=emptyV2Personalization();
  assert.throws(()=>recordV2Thermal(original,feedback(),false),/确认/);
  const next=recordV2Thermal(original,feedback(),true);
  assert.equal(original.thermal.length,0);
  assert.equal(next.thermal.length,1);
  assert.throws(()=>recordV2Thermal(next,feedback('again'),true),/已经反馈/);
});

test('regional and overall feedback are bounded and undo replays to prior offsets',()=>{
  let state=emptyV2Personalization();
  state=recordV2Thermal(state,feedback('one'),true);
  state=recordV2Thermal(state,feedback('two','overall','slightlyHot'),true);
  let c=thermalCalibrationFromHistory(state);
  assert.equal(c.regionalOffset.torso,0.15);
  assert.equal(c.overallOffset,-0.15);
  assert.equal(c.samples,2);
  state=undoLastV2Thermal(state);c=thermalCalibrationFromHistory(state);
  assert.equal(c.overallOffset,0);
  assert.equal(c.regionalOffset.torso,0.15);
  assert.equal(thermalCalibrationFromHistory(undoLastV2Thermal(state)),undefined);
  for(let i=0;i<50;i++) state=recordV2Thermal(state,feedback(`x${i}`,'torso','tooCold',`many-${i}`),true);
  assert.ok(thermalCalibrationFromHistory(state).regionalOffset.torso<=1.2);
});

test('serialized corrupt records are sanitized rather than crashing planner',()=>{
  const normalized=normalizeV2Personalization({schemaVersion:1,thermal:[feedback(),{
    ...feedback('bad'),region:'neck'}],garments:[{id:'bad',recordedAt:stamp,comparison:{}}]});
  assert.equal(normalized.thermal.length,1);
  assert.equal(normalized.garments.length,0);
  assert.deepEqual(normalizeV2Personalization({foo:1}),emptyV2Personalization());
});

test('garment comparison requires same body zone/layer and comparable conditions',()=>{
  const all=layer();
  const comparison={firstId:'one',secondId:'two',warmer:'first',strength:'clear',comparableConditions:true};
  const original=emptyV2Personalization();
  let next=recordV2GarmentComparison(original,all,{id:'cmp-1',recordedAt:stamp,comparison});
  const profile=garmentCalibrationFromHistory(next,all);
  assert.ok(profile.entries.find(e=>e.garmentId==='one').offset>0);
  assert.ok(profile.entries.find(e=>e.garmentId==='two').offset<0);
  assert.equal(garmentCalibrationFromHistory(undoLastV2GarmentComparison(next),all),undefined);
  assert.throws(()=>recordV2GarmentComparison(original,all,
    {id:'cmp-2',recordedAt:stamp,comparison:{...comparison,secondId:'three'}}),/same layer role/);
  assert.throws(()=>recordV2GarmentComparison(original,all,
    {id:'cmp-3',recordedAt:stamp,comparison:{...comparison,comparableConditions:false}}),/确认/);
  assert.equal(comparableV2Pairs(all).some(p=>p.firstId==='one'&&p.secondId==='two'),true);
  assert.equal(original.garments.length,0);
});

test('stale garment calibration does not poison V2 after wardrobe removal',()=>{
  const all=layer();const comparison={firstId:'one',secondId:'two',warmer:'second',
    strength:'slight',comparableConditions:true};
  const saved=recordV2GarmentComparison(emptyV2Personalization(),all,
    {id:'c',recordedAt:stamp,comparison});
  assert.ok(garmentCalibrationFromHistory(saved,all));
  assert.equal(garmentCalibrationFromHistory(saved,all.filter(g=>g.id!=='two')),undefined);
});

test('quick activity finds a free actual future block and never overwrites existing events',()=>{
  const base={id:'existing',label:'晨会',startHHmm:'09:00',endHHmm:'10:00',
    environment:'indoor',outdoorMinutes:0,activity:'sedentary',transport:'none',
    indoorClimate:'neutral',dressCode:'casual'};
  const newEvent=proposeQuickActivity([base],'08:48','outdoor','moderate','unknown','quick-1');
  assert.equal(newEvent.startHHmm,'10:00');
  assert.equal(newEvent.endHHmm,'11:00');
  assert.equal(newEvent.outdoorMinutes,60);
  assert.equal(newEvent.environment,'outdoor');
  assert.equal(base.startHHmm,'09:00');
  assert.equal(proposeQuickActivity([],'23:40','indoor','light','cool','q2'),null);
});

test('quick indoor uses actual scene climate, no fabricated mixed transitions',()=>{
  const item=proposeQuickActivity([],'12:05','indoor','sedentary','cool','q3');
  assert.equal(item.environment,'indoor');
  assert.equal(item.outdoorMinutes,0);
  assert.equal(item.indoorClimate,'cool');
  assert.equal(item.startHHmm,'12:15');
});

test('saved V2 comfort preference reaches planner and changes computed discomfort',()=>{
  const start='2026-12-01T07:00:00+08:00';
  const end='2026-12-01T08:00:00+08:00';
  const now='2026-12-01T07:10:00+08:00';
  const weather={cityId:'city-a',sourceMode:'live',timeZone:'Asia/Shanghai',source:'test',
    fetchedAt:'2026-12-01T07:08:00+08:00',issuedAt:start,coverageStart:start,coverageEnd:end,
    hourly:[{time:start,temperatureC:10,windSpeedMs:2,precipitationProbability:0,precipitationMm:0}],missingFields:[]};
  const req={schemaVersion:1,inputRevision:1,
    context:{targetDate:'2026-12-01',now,timeZone:'Asia/Shanghai',cityId:'city-a'},
    profile:{schemaVersion:1,revision:1,cityId:'city-a',thermalPreference:'neutral',
      excludedCategories:[],carryPreference:'normal'},
    itinerary:{mode:'personalized',segments:[{id:'out',label:'出门',start,end,environment:'outdoor',
      outdoorMinutes:60,activity:'light',transport:'walk',dressCode:'casual',indoorClimate:'neutral'}]},
    today:{excludedCategories:[],goal:'comfort'},sceneAdjustments:[],weather};
  const closet=[{id:'top1',name:'薄长袖',category:'top',warmth:'薄款'},
    {id:'top2',name:'厚长袖',category:'top',warmth:'厚款'},
    {id:'bottom',name:'裤子',category:'bottom',warmth:'适中'},
    {id:'shoes',name:'鞋子',category:'shoes',warmth:'适中'}];
  const base=planLayeredHome(req,closet);
  const state=recordV2Thermal(emptyV2Personalization(),{
    id:'a',cityId:'city-a',date:'2026-12-01',sceneId:'out@0',recordedAt:now,
    region:'overall',sensation:'tooCold'},true);
  const calibrated=planLayeredHome(req,closet,null,state);
  assert.ok(base.plan&&calibrated.plan);
  assert.notEqual(calibrated.plan.peakDiscomfort,base.plan.peakDiscomfort);
});

test('stage4 UI source wires independent local store, feedback and new schedule without replacing weather',()=>{
  const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
  const today=readFileSync(new URL('../entry/src/main/ets/components/today/TodayOverview.ets',import.meta.url),'utf8');
  const schedule=readFileSync(new URL('../entry/src/main/ets/components/schedule/ScheduleOverview.ets',import.meta.url),'utf8');
  const wardrobe=readFileSync(new URL('../entry/src/main/ets/components/WardrobePage.ets',import.meta.url),'utf8');
  assert.match(index,/planLayeredHome\(req,this\.wardrobeItems,this\.homeForecast\(\),this\.v2Personalization\)/);
  assert.match(index,/personalStore\.clearAll\(\)/);
  assert.match(index,/recordV2Feeling/);
  assert.match(index,/onComparisonRecord/);
  assert.match(wardrobe,/GarmentCompareCard\(/);
  assert.match(today,/V2FeedbackCard\(/);
  assert.match(schedule,/QuickActivityCard\(/);
  assert.match(wardrobe,/onItemsChanged\(next\)/);
  assert.match(index,/WeatherDashboard\(/);
});
