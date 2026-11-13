import test from 'node:test';
import assert from 'node:assert/strict';
import {chinaClockHHmm, suggestNextRoutineWindow, isChinaActivityFinished, asChinaTimestamp} from '../build/core/validation.js';

const at=(date,hhmm)=>Date.parse(`${date}T${hhmm}:00+08:00`);
test('the day plan uses the city clock, not the device locale',()=>{
  const time=at('2026-11-13','07:57');
  assert.equal(chinaClockHHmm(time),'07:57');
  assert.deepEqual(suggestNextRoutineWindow(time),{startHHmm:'08:15',endHHmm:'09:15'});
  assert.deepEqual(suggestNextRoutineWindow(at('2026-11-13','19:57')),{startHHmm:'20:15',endHHmm:'21:15'});
});
test('the proposed activity is always a valid future interval until the last minute of day',()=>{
  for(let m=0;m<1440;m++){
    const suggestion=suggestNextRoutineWindow(at('2026-11-13','00:00')+m*60000);
    if(!suggestion)continue;
    assert.ok(Date.parse(asChinaTimestamp('2026-11-13',suggestion.startHHmm))>at('2026-11-13','00:00')+m*60000);
    assert.ok(suggestion.startHHmm<suggestion.endHHmm);
    assert.ok(suggestion.endHHmm<='23:59');
  }
  assert.equal(suggestNextRoutineWindow(at('2026-11-13','23:55')),null);
});
test('finished-activity detection compares instants in +08 timezone',()=>{
  assert.equal(isChinaActivityFinished('2026-11-13','09:00',at('2026-11-13','08:59')),false);
  assert.equal(isChinaActivityFinished('2026-11-13','09:00',at('2026-11-13','09:00')),true);
});
import {readFileSync} from 'node:fs';

test('the time picker shows the local draft and commits only on Done',()=>{
  const file=readFileSync(new URL('../entry/src/main/ets/components/SegmentEditor.ets',import.meta.url),'utf8');
  assert.match(file, /@State private pickerDraft: string/);
  assert.match(file, /Button\(this\.pickerTarget===field\?this\.pickerDraft:value\)/);
  assert.match(file, /this\.pickerDraft=value\+':'\+this\.pickerDraft\.slice/);
  assert.match(file, /this\.pickerDraft=this\.pickerDraft\.slice/);
  assert.match(file, /this\.onFieldChange\(field,chosen\)/);
  assert.doesNotMatch(file, /this\.onFieldChange\(field,value\+':'/);
});
