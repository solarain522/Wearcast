import test from 'node:test';
import assert from 'node:assert/strict';
import {GARMENT_SUBTYPES,GARMENT_LININGS,estimateGarmentDefaults} from '../build/core/garment-catalog.js';
import {upgradeWardrobe} from '../build/core/layering.js';
import {assessComfort} from '../build/core/comfort.js';

function garment(id, subtypeId,extra={}) {
  return {id,name:id,category:'bottom',warmth:'适中',subtypeId,...extra};
}
const worn=(bottom)=>upgradeWardrobe([
  {id:'tee',name:'衬衫',category:'top',warmth:'适中',subtypeId:'shirt'},
  bottom,
  {id:'shoe',name:'运动鞋',category:'shoes',warmth:'适中',subtypeId:'sneakers'}
]);
const scene={id:'cold',label:'冷天',start:'2026-12-01T08:00:00+08:00',end:'2026-12-01T09:00:00+08:00',
  environment:'outdoor',temperatureC:1,windSpeedMs:0,precipitationProbability:0,
  activity:'sedentary',changeOpportunity:'none',dressCode:'casual'};
const preference={thermalBias:'neutral',carryCapacityUnits:4,actionCost:.1};

test('catalog IDs are unique, categorized, numerically valid and have selectable linings',()=>{
  assert.ok(GARMENT_SUBTYPES.length>=45);
  assert.equal(new Set(GARMENT_SUBTYPES.map(x=>x.id)).size,GARMENT_SUBTYPES.length);
  for(const t of GARMENT_SUBTYPES) {
    assert.ok(['top','outer','bottom','shoes','accessory'].includes(t.category));
    for(const v of [t.warmth,t.bulk,t.breathability,t.coverage]) assert.ok(Number.isFinite(v));
    assert.ok(t.coverage>=0&&t.coverage<=1);
    assert.ok(t.breathability>=0&&t.breathability<=1);
  }
  assert.equal(new Set(GARMENT_LININGS.map(x=>x.id)).size,GARMENT_LININGS.length);
});

test('different ordinary full-length trouser types yield different warmth in comfort model',()=>{
  const jeans=upgradeWardrobe([garment('jeans','jeans')])[0];
  const formal=upgradeWardrobe([garment('formal','dress_pants')])[0];
  const fleece=upgradeWardrobe([garment('fleece','fleece_pants')])[0];
  assert.ok(formal.warmth<jeans.warmth&&jeans.warmth<fleece.warmth);
  for(const g of [formal,jeans,fleece])assert.equal(g.legCoverage,1);
  const cJeans=assessComfort(scene,preference,worn(garment('jeans','jeans')));
  const cFormal=assessComfort(scene,preference,worn(garment('formal','dress_pants')));
  const cFleece=assessComfort(scene,preference,worn(garment('fleece','fleece_pants')));
  assert.ok(cFormal.lowerProvided<cJeans.lowerProvided);
  assert.ok(cJeans.lowerProvided<cFleece.lowerProvided);
  assert.ok(cFleece.regionalDiscomfort.legs<cFormal.regionalDiscomfort.legs);
});

test('same jeans with fleece lining becomes warmer and bulkier, with less breathability',()=>{
  const plain=upgradeWardrobe([garment('p','jeans', {liningId:'none'})])[0];
  const lined=upgradeWardrobe([garment('l','jeans', {liningId:'fleece'})])[0];
  assert.ok(lined.warmth>plain.warmth);
  assert.ok(lined.bulk>plain.bulk);
  assert.ok(lined.carryUnits>plain.carryUnits);
  assert.ok(lined.breathability<plain.breathability);
});

test('subtype coverage and roles map for shorts, leggings, hard-shell trousers',()=>{
  const result=upgradeWardrobe([
    garment('short','shorts'),garment('thermal','thermal_leggings'),garment('shell','shell_pants')
  ]);
  assert.ok(result[0].legCoverage<0.6);
  assert.equal(result[1].role,'lowerBase');
  assert.equal(result[2].role,'lowerShell');
  assert.equal(result[2].rainproof,false); // name alone does not prove certified waterproofing
});

test('old saved garments are unchanged, and explicit manual parameters override type defaults',()=>{
  const old=upgradeWardrobe([{id:'old',name:'裤子',category:'bottom',warmth:'适中'}])[0];
  assert.equal(old.warmth,1.45);
  assert.equal(old.bulk,1.15);
  assert.equal(old.legCoverage,undefined);
  const override=upgradeWardrobe([garment('override','jeans',{
    liningId:'fleece',warmthUnits:1.88,bulk:1.73,legCoverage:0.96,layerRole:'lowerBase'
  })])[0];
  assert.equal(override.warmth,1.88);
  assert.equal(override.bulk,1.73);
  assert.equal(override.legCoverage,0.96);
  assert.equal(override.role,'lowerBase');
});

test('thickness and lining parameters affect a subtype without material false precision',()=>{
  const thin=estimateGarmentDefaults('bottom','jeans','薄款','none');
  const normal=estimateGarmentDefaults('bottom','jeans','适中','none');
  const thick=estimateGarmentDefaults('bottom','jeans','厚款','none');
  assert.ok(thin.warmth<normal.warmth&&normal.warmth<thick.warmth);
  const lined=estimateGarmentDefaults('bottom','jeans','适中','quilted');
  assert.ok(lined.warmth>normal.warmth);
  assert.ok(lined.bulk>normal.bulk);
});

test('day planner actually chooses different trouser types for cold and warm scenes',async()=>{
  const {planLayeredOutfit}=await import('../build/core/outfit-planner.js');
  const garments=upgradeWardrobe([
    {id:'tee',name:'长袖',category:'top',warmth:'适中',subtypeId:'long_tee'},
    {id:'coat',name:'羽绒服',category:'outer',warmth:'适中',subtypeId:'down_jacket'},
    garment('formal','dress_pants'),garment('fleece','fleece_pants'),
    {id:'shoes',name:'运动鞋',category:'shoes',warmth:'适中',subtypeId:'sneakers'}
  ]);
  function planAt(temp) {
    const s={...scene,environment:'indoor',windSpeedMs:0,temperatureC:temp,
      changeOpportunity:'private'};
    return planLayeredOutfit({schemaVersion:2,garments,scenes:[s],preference:{
      thermalBias:'neutral',carryCapacityUnits:7,actionCost:0.3}});
  }
  const cold=planAt(5),warm=planAt(23);
  assert.notEqual(cold.status,'unavailable');
  assert.notEqual(warm.status,'unavailable');
  assert.ok(cold.initialWornIds.includes('fleece'));
  assert.ok(warm.initialWornIds.includes('formal'));
});
