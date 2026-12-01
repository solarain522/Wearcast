import test from 'node:test';
import assert from 'node:assert/strict';
import { GARMENT_SUBTYPES, findGarmentSubtype, garmentSubtypeGroups } from '../build/core/garment-catalog.js';

test('wardrobe catalog preserves grouped subtype UI and legacy compatibility',()=>{
  const groups=garmentSubtypeGroups('top');
  assert.ok(groups.length>0);
  assert.ok(groups.some(group=>group.items.some(item=>item.id==='thermal_top')));
  assert.equal(GARMENT_SUBTYPES.find(item=>item.id==='rain_jacket')?.legacy,true);
  assert.ok(findGarmentSubtype('thermal_leggings','bottom'));
});
