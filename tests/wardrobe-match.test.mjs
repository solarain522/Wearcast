import test from 'node:test';
import assert from 'node:assert/strict';
import {matchWardrobe} from '../build/core/wardrobe-match.js';
function piece(id, category, warmth, flags={}) {return {id,category,warmth,...flags};}
function garment(categoryId, label, requiredAttributes=[]) {return {categoryId,label,requiredAttributes};}
function outfit({base=[garment('shortSleeve','短袖打底')],outer=[],bottoms=[garment('trousers','长裤')],footwear=[garment('closedShoes','包覆鞋')]}={}) {
  return {templateId:'test',base,outer,bottoms,footwear};
}
test('No valid recommendation gives no closet slots',()=>{
  assert.deepEqual(matchWardrobe(null,[piece('a','top','薄款')]),[]);
});
test('Every garment slot matches only the expected coarse category and warmth',()=>{
  const clothes=[piece('a','top','薄款'),piece('b','top','厚款'),piece('c','bottom','适中'),piece('d','shoes','适中'),piece('e','outer','适中')];
  const r=matchWardrobe(outfit(),clothes);
  assert.deepEqual(r.map(x=>x.candidateIds),[['a'],['c'],['d']]);
  assert.deepEqual(r.map(x=>x.key),['base-0','bottoms-0','footwear-0']);
});
test('Insufficient item list returns explicit empty candidate list for a missing layer',()=>{
  const r=matchWardrobe(outfit({outer:[garment('thickOuter','厚外套')]}),[piece('s','shoes','适中')]);
  assert.equal(r.length,4);
  assert.deepEqual(r[1].candidateIds,[]);
});
test('Strict wind and rain tagging does not infer safety from thickness or name',()=>{
  const coat=garment('rainShellOuter','防雨挡风外套',['挡风','防雨']);
  const clothes=[piece('none','outer','薄款'),piece('wind','outer','薄款',{windproof:true}),piece('rain','outer','适中',{rainproof:true}),piece('both','outer','适中',{windproof:true,rainproof:true})];
  assert.deepEqual(matchWardrobe(outfit({outer:[coat]}),clothes)[1].candidateIds,['both']);
});
test('Rain-suitable shoes need explicit user confirmation',()=>{
  const shoes=garment('rainSuitableShoes','雨天鞋',['适雨']);
  assert.deepEqual(matchWardrobe(outfit({footwear:[shoes]}),[
    piece('a','shoes','适中'),piece('b','shoes','薄款',{rainReady:true})
  ])[2].candidateIds,['b']);
});
test('Dress code requires explicit user-specified formalwear tag',()=>{
  const smart=garment('longSleeve','得体长袖',['得体']);
  assert.deepEqual(matchWardrobe(outfit({base:[smart]}),[
    piece('ordinary','top','适中'),piece('verified','top','适中',{smartCasual:true})
  ])[0].candidateIds,['verified']);
});
test('Short sleeves cannot fill long-sleeve or thermal-base slots by matching warmth alone',()=>{
  const target=garment('longSleeve','长袖上衣');
  const clothes=[
    piece('short','top','适中',{name:'短袖 T 恤',subtypeId:'tshirt',armCoverage:0.4}),
    piece('long','top','适中',{name:'长袖 T 恤',subtypeId:'long_tee',armCoverage:1})
  ];
  assert.deepEqual(matchWardrobe(outfit({base:[target]}),clothes)[0].candidateIds,['long']);
});
test('Thermal leggings cannot fill an outer trouser slot',()=>{
  const target=garment('warmTrousers','保暖长裤');
  const clothes=[
    piece('autumn','bottom','厚款',{name:'秋裤',subtypeId:'thermal_leggings',layerRole:'lowerBase'}),
    piece('fleece','bottom','厚款',{name:'抓绒长裤',subtypeId:'fleece_pants',layerRole:'lowerOuter'})
  ];
  assert.deepEqual(matchWardrobe(outfit({bottoms:[target]}),clothes)[1].candidateIds,['fleece']);
});
test('Legacy item names still prevent autumn underwear from being treated as trousers',()=>{
  const target=garment('trousers','长裤');
  const clothes=[piece('autumn','bottom','适中',{name:'秋裤'})];
  assert.deepEqual(matchWardrobe(outfit({bottoms:[target]}),clothes)[1].candidateIds,[]);
});
test('Thermal underwear and mid-layer are matched to distinct upper-body slots',()=>{
  const targets=outfit({base:[garment('thermalBase','保暖打底'),garment('warmMidLayer','保暖中间层')]});
  const clothes=[
    piece('sweater','top','厚款',{name:'黑灰混色高领绞花毛衣',subtypeId:'sweater',layerRole:'mid'}),
    piece('base','top','厚款',{name:'保暖内衣上衣',subtypeId:'thermal_top',layerRole:'skin'}),
    piece('tee','top','厚款',{name:'短袖T恤',subtypeId:'tshirt'})
  ];
  const slots=matchWardrobe(targets,clothes);
  assert.deepEqual(slots[0].candidateIds,['base']);
  assert.deepEqual(slots[1].candidateIds,['sweater']);
});
test('Autumn leggings pair with jeans instead of replacing outer trousers',()=>{
  const targets=outfit({bottoms:[garment('thermalLeggings','秋裤'),garment('trousers','牛仔裤')]});
  const clothes=[
    piece('autumn','bottom','厚款',{name:'秋裤',subtypeId:'thermal_leggings',layerRole:'lowerBase'}),
    piece('jeans','bottom','适中',{name:'牛仔裤',subtypeId:'jeans',layerRole:'lowerOuter'})
  ];
  const slots=matchWardrobe(targets,clothes);
  assert.deepEqual(slots[0].candidateIds,['autumn']);
  assert.deepEqual(slots[1].candidateIds,['jeans']);
});
test('Swappable candidate IDs preserve wardrobe order',()=>{
  const r=matchWardrobe(outfit(),[
    piece('white','top','薄款'),piece('blue','top','薄款'),piece('black','top','适中')
  ]);
  assert.deepEqual(r[0].candidateIds,['white','blue']);
});
