import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWardrobeForV2, WARDROBE_ROLE_CHOICES} from '../build/core/wardrobe-v2.js';
import {inferGarmentSubtype} from '../build/core/garment-catalog.js';
import {planFromLocalWardrobe} from '../build/core/layered-service.js';
import {matchWardrobe} from '../build/core/wardrobe-match.js';

const old=(id,category,warmth='适中')=>({id,name:id,category,warmth,color:'蓝色',
  note:'用户备注',photoPath:'/app/files/wearcast_live_'+id+'.jpg',createdAt:'2026-10-01T00:00:00Z'});
const wardrobe=()=>[old('shirt','top','薄款'),old('pants','bottom'),old('shoes','shoes')];
const request=()=>({context:{now:'2026-12-01T07:05:00+08:00',targetDate:'2026-12-01',timeZone:'Asia/Shanghai',cityId:'x'},
  profile:{thermalPreference:'neutral',carryPreference:'normal'},
  itinerary:{mode:'personalized',segments:[{id:'morning',label:'室外通勤',start:'2026-12-01T07:05:00+08:00',
    end:'2026-12-01T07:55:00+08:00',environment:'outdoor',outdoorMinutes:50,activity:'light',
    dressCode:'casual',transport:'walk',indoorClimate:'unknown'}]},
  weather:{fetchedAt:'2026-12-01T07:03:00+08:00',hourly:[{time:'2026-12-01T07:00:00+08:00',
    temperatureC:15,windSpeedMs:2,precipitationMm:0,precipitationProbability:0,windGustMs:4}]}});

test('old photo-bearing v1 records remain unchanged; V2 can use their stable IDs',()=>{
  const saved=wardrobe();const before=JSON.stringify(saved);
  const inventory=prepareWardrobeForV2(saved);
  assert.equal(JSON.stringify(saved),before);
  assert.equal(inventory.canPlan,true);
  assert.equal(inventory.readyCount,3);
  assert.deepEqual(inventory.garments.map(g=>g.id),['shirt','pants','shoes']);
  assert.equal(inventory.garments[0].warmth,0.75);
  assert.ok(!JSON.stringify(inventory).includes('photoPath'));
});

test('high-confidence garment names infer a useful subtype when the optional subtype is blank',()=>{
  assert.equal(inferGarmentSubtype('bottom','棉裤'),'padded_pants');
  assert.equal(inferGarmentSubtype('bottom','秋裤'),'thermal_leggings');
  assert.equal(inferGarmentSubtype('bottom','加绒裤'),'fleece_pants');
  assert.equal(inferGarmentSubtype('bottom','普通裤子'),undefined);
  assert.equal(inferGarmentSubtype('outer','长款羽绒服'),undefined);
  const saved={...old('cotton','bottom','厚款'),name:'棉裤'};
  const before=JSON.stringify(saved);
  const inventory=prepareWardrobeForV2([saved]);
  const record=inventory.records[0];
  const garment=inventory.garments[0];
  assert.equal(record.subtypeId,'padded_pants');
  assert.equal(garment.role,'lowerOuter');
  assert.equal(garment.warmth,3.4544);
  assert.equal(garment.legCoverage,1);
  assert.equal(JSON.stringify(saved),before);
});

test('explicit subtype selection takes precedence over name inference',()=>{
  const inventory=prepareWardrobeForV2([{...old('cotton','bottom','厚款'),name:'棉裤',subtypeId:'jeans'}]);
  assert.equal(inventory.records[0].subtypeId,'jeans');
  assert.equal(inventory.garments[0].warmth,1.9177);
});

test('name-only cotton pants can complete a cold-weather real-wardrobe plan',()=>{
  const req=request();
  req.weather.hourly[0].temperatureC=0;
  const items=[
    {...old('base','top','薄款'),name:'长袖打底',subtypeId:'long_tee'},
    {...old('mid','top','适中'),name:'毛衣',subtypeId:'sweater'},
    {...old('coat','outer','厚款'),name:'长款羽绒服',subtypeId:'long_down_coat'},
    {...old('cotton','bottom','厚款'),name:'棉裤'},
    {...old('boots','shoes','厚款'),name:'保暖靴',subtypeId:'winter_boots'}
  ];
  const result=planFromLocalWardrobe(req,items);
  assert.ok(result.plan,JSON.stringify(result.warnings));
  assert.ok(result.plan.wardrobeItemIds.includes('cotton'));
  assert.ok(result.plan.initialWornIds.includes('cotton'));
});

test('V2 subtype, lining, advanced parameters and user-verified flags reach the planner',()=>{
  const input=[old('shirt','top'),old('pants','bottom'),old('shoes','shoes'),
    {...old('coat','outer','厚款'),subtypeId:'down_jacket',liningId:'fleece',layerRole:'insulation',
      warmthUnits:4.6,bulk:2.1,carryUnits:2.4,maxInnerBulk:6,breathability:0.3,
      armCoverage:1,windproof:true,rainproof:false,status:'ready'}];
  const output=prepareWardrobeForV2(input);
  const coat=output.garments.find(g=>g.id==='coat');
  assert.equal(coat.warmth,4.6*8/12);
  assert.equal(output.records.find(g=>g.id==='coat').warmthUnits,4.6);
  assert.equal(coat.bulk,2.1);
  assert.equal(coat.carryUnits,2.4);
  assert.equal(coat.maxInnerBulk,6);
  assert.equal(coat.breathability,0.3);
  assert.equal(coat.armCoverage,1);
  assert.equal(coat.windproof,true);
  assert.equal(coat.rainproof,false);
  assert.equal(coat.role,'insulation');
});

test('manual 0-12 warmth is calibrated by body zone while saved values remain unchanged',()=>{
  const input=[
    {...old('top','top'),warmthUnits:7},
    {...old('cotton','bottom'),name:'棉裤',warmthUnits:7,bulk:6,legCoverage:1},
    {...old('shoes','shoes'),warmthUnits:7}
  ];
  const before=JSON.stringify(input);
  const inventory=prepareWardrobeForV2(input);
  assert.equal(inventory.records.find(g=>g.id==='top').warmthUnits,7);
  assert.equal(inventory.records.find(g=>g.id==='cotton').warmthUnits,7);
  assert.equal(inventory.records.find(g=>g.id==='shoes').warmthUnits,7);
  assert.equal(inventory.garments.find(g=>g.id==='top').warmth,7*8/12);
  const cotton=inventory.garments.find(g=>g.id==='cotton');
  assert.equal(cotton.warmth,7*4.5/12);
  assert.equal(cotton.bulk,6);
  assert.equal(cotton.legCoverage,1);
  assert.equal(inventory.garments.find(g=>g.id==='shoes').warmth,7*3.2/12);
  assert.equal(JSON.stringify(input),before);
});

test('manual warmth 7 cotton pants are selected over ordinary jeans in a cold real-wardrobe plan',()=>{
  const req=request();
  req.weather.hourly[0].temperatureC=0;
  const items=[
    {...old('base','top','薄款'),name:'长袖打底',subtypeId:'long_tee'},
    {...old('mid','top','适中'),name:'毛衣',subtypeId:'sweater'},
    {...old('coat','outer','厚款'),name:'长款羽绒服',subtypeId:'long_down_coat'},
    {...old('cotton','bottom','厚款'),name:'棉裤',warmthUnits:7,bulk:6,legCoverage:1},
    {...old('jeans','bottom','适中'),name:'牛仔裤',subtypeId:'jeans'},
    {...old('boots','shoes','厚款'),name:'保暖靴',subtypeId:'winter_boots'}
  ];
  const result=planFromLocalWardrobe(req,items);
  assert.ok(result.plan,JSON.stringify(result.warnings));
  assert.ok(result.plan.initialWornIds.includes('cotton'));
  assert.ok(!result.plan.initialWornIds.includes('jeans'));
});

test('invalid saved metadata falls back safely without changing saved JSON',()=>{
  const input=[...wardrobe(), {...old('coat','outer'),subtypeId:'jeans',liningId:'not-valid',
    layerRole:'lowerBase',warmthUnits:NaN,bulk:-3,breathability:1.2,footCoverage:9}];
  const inventory=prepareWardrobeForV2(input);
  assert.equal(inventory.canPlan,true);
  assert.equal(inventory.garments.length,4);
  const coat=inventory.garments[3];
  assert.equal(coat.warmth,1.45);
  assert.equal(coat.role,'insulation');
  assert.equal(coat.bulk,1.15);
  assert.equal(coat.breathability,0.5);
  assert.equal(coat.footCoverage,undefined);
  assert.ok(inventory.warnings.length>=5);
});

test('unavailable items are not selectable and missing zones are reported, not fabricated',()=>{
  const input=[old('shirt','top'),old('pants','bottom'),{...old('shoes','shoes'),status:'unavailable'},
    old('scarf','accessory')];
  const inv=prepareWardrobeForV2(input);
  assert.equal(inv.canPlan,false);
  assert.deepEqual(inv.missingZones,['feet']);
  assert.equal(inv.skippedCount,1);
  assert.equal(inv.garments.find(g=>g.id==='shoes').status,'unavailable');
  const res=planFromLocalWardrobe(request(),input);
  assert.equal(res.plan,null);
  assert.ok(res.warnings.some(w=>w.includes('鞋履')));
});

test('thermal leggings without an outer lower garment do not satisfy wardrobe completeness',()=>{
  const input=[old('shirt','top'),{...old('leggings','bottom'),subtypeId:'thermal_leggings'},
    old('shoes','shoes')];
  const inventory=prepareWardrobeForV2(input);
  assert.equal(inventory.canPlan,false);
  assert.ok(inventory.missingZones.includes('lower'));
  assert.ok(inventory.warnings.some(w=>w.includes('缺少可外穿下装')));
});
test('a saved 羽绒裤 name is inferred as an insulated outer trouser and layers over ordinary pants',()=>{
  const input=[
    {...old('thermal','bottom','适中'),name:'秋裤',subtypeId:'thermal_leggings'},
    {...old('jeans','bottom','适中'),name:'牛仔裤',subtypeId:'jeans'},
    {...old('down','bottom','厚款'),name:'羽绒裤'}
  ];
  const inventory=prepareWardrobeForV2(input);
  const down=inventory.garments.find(g=>g.id==='down');
  assert.equal(inventory.records.find(g=>g.id==='down')?.subtypeId,'down_pants');
  assert.equal(down?.role,'lowerShell');
  assert.ok(compatibleZone(inventory.garments.filter(g=>g.zone==='lower'),'lower'));
});

test('a cold-day plan uses the saved 羽绒裤 without re-entering its subtype',()=>{
  const saved=[
    {...old('base','top','薄款'),name:'长袖打底',subtypeId:'long_tee'},
    {...old('mid','top','适中'),name:'羊毛毛衣',subtypeId:'sweater'},
    {...old('coat','outer','厚款'),name:'长款羽绒服',subtypeId:'long_down_coat'},
    {...old('thermal','bottom','适中'),name:'秋裤',subtypeId:'thermal_leggings'},
    {...old('jeans','bottom','适中'),name:'牛仔裤',subtypeId:'jeans'},
    {...old('down','bottom','厚款'),name:'羽绒裤'},
    {...old('shoes','shoes','适中'),name:'保暖靴',subtypeId:'winter_boots'}
  ];
  const req=request();
  req.weather.hourly[0].temperatureC=0;
  const result=planFromLocalWardrobe(req,saved);
  assert.ok(result.plan,JSON.stringify(result.warnings));
  assert.ok(result.plan.wardrobeItemIds.includes('down'));
  assert.ok(result.plan.initialWornIds.includes('down'));
  assert.ok(result.plan.timeline.every(scene=>scene.wornIds.every(id=>saved.some(item=>item.id===id))));
});

test('duplicate ID, malformed category and blank name are skipped',()=>{
  const inv=prepareWardrobeForV2([...wardrobe(),old('shirt','top'),
    {...old('x','bad')},{...old('y','top'),name:''}]);
  assert.equal(inv.skippedCount,3);
  assert.equal(inv.garments.length,3);
  assert.equal(new Set(inv.garments.map(g=>g.id)).size,3);
});

test('same V1 saved wardrobe passes through the actual scene adapter and V2 planner',()=>{
  const saved=[...wardrobe(),{...old('shell','outer','薄款'),subtypeId:'windbreaker',
    rainproof:true,windproof:true}];
  const res=planFromLocalWardrobe(request(),saved);
  assert.equal(res.inventory.canPlan,true);
  assert.ok(res.plan);
  assert.notEqual(res.plan.status,'unavailable');
  assert.ok(res.plan.timeline.length>0);
  assert.ok(res.plan.wardrobeItemIds.every(id=>saved.some(item=>item.id===id)));
  assert.ok(res.plan.timeline.every(scene=>scene.wornIds.every(id=>saved.some(item=>item.id===id))));
});

test('mixed environment uses conservative whole-segment outdoor weather without inventing transition times',()=>{
  const req=request();req.itinerary.segments[0].environment='mixed';
  const res=planFromLocalWardrobe(req,wardrobe());
  assert.ok(res.plan);
  assert.ok(res.warnings.some(w=>w.includes('按整个时段的室外天气保守估计')));
});

test('v1 match does not surface garments marked unavailable',()=>{
  const outfit={base:[{categoryId:'shortSleeve',label:'短袖',requiredAttributes:[]}],
    outer:[],bottoms:[],footwear:[]};
  const matched=matchWardrobe(outfit,[{id:'ready',category:'top',warmth:'薄款',status:'ready'},
    {id:'washing',category:'top',warmth:'薄款',status:'unavailable'}]);
  assert.deepEqual(matched[0].candidateIds,['ready']);
});

test('role selection choices never cross clothing categories',()=>{
  const footwear=WARDROBE_ROLE_CHOICES.filter(c=>c.category==='shoes');
  assert.deepEqual(footwear.map(x=>x.id),['shoes']);
  assert.ok(!WARDROBE_ROLE_CHOICES.some(x=>x.category==='bottom'&&x.id==='shell'));
});
