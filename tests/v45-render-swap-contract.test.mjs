import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Source-level invariants; these do not replace an ArkUI emulator interaction test.
const source=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');

test('outfit UI uses a dedicated top-level reactive ID collection',()=>{
  assert.match(source,/@State private displayedKitIds:string\[\]=\[\]/);
  assert.match(source,/this\.displayedKitIds=ids\.slice\(\)/);
  assert.match(source,/this\.publishOutfit\(this\.activeKitIds\(\)\)/);
});
test('name and photo are resolved from the same WardrobeItem',()=>{
  assert.match(source,/private kitItemRow\(item:WardrobeItem\)/);
  assert.match(source,/Image\(wardrobePhotoUri\(item\.photoPath\)\)/);
  assert.match(source,/Text\(item\.name\)/);
  assert.match(source,/ForEach\(this\.wardrobeForZone\(region\.zone\)/);
});
test('manual choices commit exact pinned outfits after validation',()=>{
  assert.match(source,/private commitPinnedKit\(ids:string\[\]\):boolean/);
  assert.match(source,/lockedKitIds:ids\.slice\(\)/);
  assert.match(source,/this\.publishOutfit\(ids\)/);
  assert.match(source,/if\(this\.commitPinnedKit\(target\)\)/);
  assert.match(source,/if\(this\.commitPinnedKit\(option\.kitIds\)\)/);
});
test('render keys change when accepted outfit revision changes',()=>{
  assert.match(source,/item\.id\+'#'\+String\(this\.outfitRevision\)/);
  assert.match(source,/region\.zone\+'#'\+String\(this\.outfitRevision\)/);
});
