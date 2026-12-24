import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planLayeredHome} from '../build/core/layered-home.js';
import {emptyV2Personalization} from '../build/core/personalization-v2.js';
import {adaptV1ToLayered} from '../build/core/layered-adapter.js';
import {prepareWardrobeForV2} from '../build/core/wardrobe-v2.js';
import {compatibleZone} from '../build/core/layering.js';
import {matchWardrobe} from '../build/core/wardrobe-match.js';
import {garment} from '../build/core/config.js';

const sample=JSON.parse(readFileSync(new URL('../examples/recommend-request.json',import.meta.url),'utf8'));
function commute(temp,office=false) {
  const req=structuredClone(sample);
  const first=req.itinerary.segments[0];
  req.itinerary.segments=[first];
  for(const h of req.weather.hourly) {
    Object.assign(h,{temperatureC:temp,windSpeedMs:2,precipitationProbability:0,precipitationMm:0});
    delete h.apparentTemperatureC;
  }
  if(office) req.itinerary.segments.push({...first,id:'office',label:'办公室',
    start:'2026-10-29T09:00:00+08:00',end:'2026-10-29T17:00:00+08:00',
    environment:'indoor',outdoorMinutes:0,transport:'none',activity:'sedentary',indoorClimate:'neutral'});
  return req;
}
const item=(id,category,subtypeId,warmth='适中')=>({id,name:id,category,subtypeId,warmth});
const top=item('长袖上衣','top','long_tee');
const sweater=item('毛衣','top','sweater');
const coat=item('羽绒服','outer','down_jacket','厚款');
const jeans=item('牛仔裤','bottom','jeans');
const cotton=item('厚棉裤','bottom','padded_pants','厚款');
const shorts=item('薄短裤','bottom','shorts','薄款');
const shoes=item('运动鞋','shoes','sneakers');
const winter=[top,sweater,coat,cotton,shoes];
function plan(req,items) {
  const result=planLayeredHome(req,items,null,emptyV2Personalization());
  assert.ok(result.plan,result.reason);
  return result.plan;
}

test('adding shorts does not displace jeans at 12°C, including a crowded wardrobe',()=>{
  const req=commute(12);
  const basic=[top,sweater,jeans,cotton,shoes];
  const original=plan(req,basic);
  const many=[...basic,shorts,item('短裙','bottom','short_skirt'),item('滑雪保暖裤','bottom','padded_pants')];
  for(const items of [[...basic,shorts],many,many.slice().reverse()]) {
    const next=plan(req,items);
    assert.ok(next.initialWornIds.includes(jeans.id));
    assert.ok(next.peakDiscomfort<=original.peakDiscomfort);
  }
  assert.ok(plan(commute(30),[...basic,shorts]).initialWornIds.includes(shorts.id));
});

test('warm office hours cannot invalidate a feasible 0°C commute after adding shorts',()=>{
  for(const items of [winter,[...winter,shorts],[...winter,item('薄长裤','bottom','linen_pants','薄款')]]) {
    const result=plan(commute(0,true),items);
    assert.equal(result.timeline.length,2);
    assert.ok(result.initialWornIds.includes(coat.id));
    assert.ok(result.timeline.every(s=>s.wornIds.includes(cotton.id)));
    assert.ok(result.timeline[1].takeOffIds.includes(coat.id));
  }
});

test('cold protection is checked per region; a truly inadequate wardrobe stays unavailable',()=>{
  const result=planLayeredHome(commute(-8),[top,sweater,coat,shorts,shoes]);
  assert.equal(result.plan,null);
  assert.match(result.reason,/腿部/);
});

test('neither outerwear nor thermal underwear alone replaces a top; no duplicate base layers',()=>{
  const jacket={...coat,subtypeId:undefined};
  const tee=item('短袖','top','tshirt','薄款');
  const thermal=item('秋衣','top','thermal_top');
  for(const items of [[jacket],[item('开衫','outer','cardigan')],[thermal],[top,tee]]) {
    assert.equal(compatibleZone(prepareWardrobeForV2(items).garments,'upper'),false);
  }
  assert.ok(plan(commute(12),[top,jacket,jeans,shoes]).initialWornIds.includes(top.id));
  const cold=plan(commute(0),[...winter,tee,thermal]);
  assert.ok(cold.initialWornIds.includes(coat.id));
  assert.ok(!cold.initialWornIds.includes(tee.id)||!cold.initialWornIds.includes(top.id));
});

test('freezing weather favors an insulated coat and covered base over short sleeves and a thin shell',()=>{
  const items=[...winter,jeans,shorts,item('短袖','top','tshirt','薄款'),
    item('秋衣','top','thermal_top'),item('防风衣','outer','windbreaker')];
  for(const temp of [-10,-5,0]) {
    const ids=plan(commute(temp),items).initialWornIds;
    assert.ok(ids.includes(coat.id),ids.join(','));
    assert.ok(ids.includes(cotton.id));
    assert.ok(!ids.includes('短袖'));
  }
});

test('shorts cannot cover thermal underwear; uncovered legs and feet do not reappear in fallback slots',()=>{
  const thermal=item('秋裤','bottom','thermal_leggings');
  const sandals=item('凉鞋','shoes','sandals');
  const short={...shorts,subtypeId:undefined,warmth:'适中'};
  assert.equal(compatibleZone(prepareWardrobeForV2([thermal,short]).garments,'lower'),false);
  const items=[top,coat,thermal,short,jeans,sandals,shoes];
  const result=plan(commute(8),items);
  assert.ok(result.initialWornIds.includes(jeans.id)&&result.initialWornIds.includes(shoes.id));
  const slots=matchWardrobe({base:[],outer:[],bottoms:[garment('trousers')],footwear:[garment('closedShoes')]},items);
  assert.deepEqual(slots.map(s=>s.candidateIds),[[jeans.id],[shoes.id]]);
});

test('explicit long-sleeve names restore a legacy base without overriding saved choices',()=>{
  const legacy={...top,subtypeId:undefined};
  const items=[legacy,{...coat,subtypeId:undefined},jeans,shoes];
  const before=structuredClone(items);
  const result=plan(commute(8),items);
  assert.ok(result.initialWornIds.includes(top.id)&&result.initialWornIds.includes(coat.id));
  assert.deepEqual(items,before);
  const manual=prepareWardrobeForV2([{...legacy,subtypeId:'sweater'}]);
  assert.equal(manual.garments[0].role,'mid');
});

test('profile and temporary exclusions apply to the entire kit and partial references',()=>{
  const req=commute(0);
  req.profile.excludedCategories=['thickOuter'];
  req.today.excludedCategories=['shortSleeve'];
  const tee=item('短袖','top','tshirt','薄款');
  const alternate=item('棉服','outer','padded_jacket');
  const items=[...winter,tee,alternate];
  const adapter=adaptV1ToLayered(req,items);
  assert.deepEqual(new Set(adapter.request.excludedIds),new Set([coat.id,tee.id]));
  const result=plan(req,items);
  assert.ok(result.wardrobeItemIds.includes(alternate.id));
  assert.ok(!result.wardrobeItemIds.includes(coat.id));
  const partial=planLayeredHome(req,[top,coat,tee,alternate]).partial;
  assert.ok(partial);
  assert.ok(partial.scenes.every(s=>!s.wornIds.includes(coat.id)&&!s.wornIds.includes(tee.id)));
});
