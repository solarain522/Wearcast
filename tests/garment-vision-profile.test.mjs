import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeGarmentSuggestion} from '../server/garment-vision.mjs';

test('expanded visual descriptors are normalized and bounded',()=>{
  const value=normalizeGarmentSuggestion({
    name:'米白色针织开衫',category:'outer',warmth:'适中',color:'米白色',
    subtypeId:'cardigan',note:'纽扣开合',
    materialAppearance:'看起来像针织面料',sleeveLength:'长袖',neckline:'V领',
    pattern:'纯色',fit:'宽松',garmentLength:'常规款',
    warmthUnits:2.1,bulk:1.4,breathability:0.62,armCoverage:1,legCoverage:0,footCoverage:0
  });
  assert.equal(value.name,'米白色针织开衫');
  assert.equal(value.materialAppearance,'看起来像针织面料');
  assert.equal(value.sleeveLength,'长袖');
  assert.equal(value.neckline,'V领');
  assert.equal(value.pattern,'纯色');
  assert.equal(value.fit,'宽松');
  assert.equal(value.garmentLength,'常规款');
  assert.equal(value.warmthUnits,2.1);
  assert.equal(value.breathability,0.62);
});

test('invalid numeric estimates and unsupported visual claims are discarded',()=>{
  const value=normalizeGarmentSuggestion({
    name:'外套',category:'outer',warmth:'厚款',
    warmthUnits:99,bulk:-1,breathability:1.5,armCoverage:'100%',
    legCoverage:0.8,footCoverage:0.5,
    materialAppearance:'防水涂层',sleeveLength:'长袖'
  });
  assert.equal(value.warmthUnits,undefined);
  assert.equal(value.bulk,undefined);
  assert.equal(value.breathability,undefined);
  assert.equal(value.armCoverage,undefined);
  assert.equal(value.legCoverage,0.8);
  assert.equal(value.materialAppearance,'防水涂层');
});

test('unknown category or empty garment name is rejected',()=>{
  assert.equal(normalizeGarmentSuggestion({name:'',category:'top'}),null);
  assert.equal(normalizeGarmentSuggestion({name:'物品',category:'unknown'}),null);
});

test('subtype id must match its category; unknown subtype falls back to no subtype',()=>{
  const valid=normalizeGarmentSuggestion({name:'冲锋衣',category:'outer',subtypeId:'hardshell_jacket'});
  assert.equal(valid.subtypeId,'hardshell_jacket');
  const mismatch=normalizeGarmentSuggestion({name:'冲锋衣',category:'top',subtypeId:'hardshell_jacket'});
  assert.equal(mismatch.subtypeId,'');
  const unknown=normalizeGarmentSuggestion({name:'上衣',category:'top',subtypeId:'not_a_real_type'});
  assert.equal(unknown.subtypeId,'');
});
