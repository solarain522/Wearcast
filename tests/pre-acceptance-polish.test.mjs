import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chooseCatalog} from '../build/core/outfit-planner.js';

function garment(id,zone,role,warmth,extras={}) {
  return {id,name:id,zone,role,warmth,bulk:1,maxInnerBulk:6,carryUnits:1,
    breathability:0.5,changePrivacy:'easy',windproof:false,rainproof:false,
    rainReady:false,smartCasual:false,status:'ready',...extras};
}
const scene={id:'rain',label:'出行',start:'2026-12-01T07:00:00+08:00',end:'2026-12-01T08:00:00+08:00',
  environment:'outdoor',temperatureC:16,windSpeedMs:8,windGustMs:13,
  precipitationProbability:0.7,precipitationMm:1,activity:'light',
  changeOpportunity:'public',dressCode:'casual'};

test('large wardrobe retains every role, rain shell, and limits search to bitmask-safe caps',()=>{
  const items=[];
  for(let i=0;i<22;i++)items.push(garment('mid-'+i,'upper','mid',0.4+i*0.08));
  for(let i=0;i<10;i++)items.push(garment('coat-'+i,'upper','insulation',1+i*0.12));
  items.push(garment('base','upper','base',0.6));
  items.push(garment('rain-shell','upper','shell',0.3,{rainproof:true,windproof:true}));
  items.push(garment('plain-shell','upper','shell',0.2));
  items.push(garment('pants','lower','lowerOuter',1));
  items.push(garment('shoes','feet','shoes',1));
  const result=chooseCatalog(items,[],[scene]);
  assert.equal(result.truncated,true);
  assert.ok(result.catalog.length<=15);
  assert.ok(result.catalog.filter(g=>g.zone==='upper').length<=9);
  assert.ok(result.catalog.some(g=>g.id==='rain-shell'), 'verified shell must survive trimming');
  assert.ok(result.catalog.some(g=>g.id==='base'));
  assert.ok(result.catalog.some(g=>g.id==='pants'));
  assert.ok(result.catalog.some(g=>g.id==='shoes'));
});

test('same-role alternatives span the cold and warm ends instead of only thick clothing',()=>{
  const mids=[garment('thin','upper','mid',0.2),garment('medium','upper','mid',1.0),
    garment('thick','upper','mid',2.5)];
  const result=chooseCatalog(mids).catalog.map(g=>g.id);
  assert.deepEqual(result.sort(),['thick','thin']);
});

test('required items are pinned before pruning and selection does not depend on input order',()=>{
  const items=[];
  for(let i=0;i<12;i++)items.push(garment('base-'+i,'upper','base',0.3+i*0.2));
  items.push(garment('shell','upper','shell',0.8));
  const a=chooseCatalog(items,['base-4'],[scene]);
  const b=chooseCatalog(items.slice().reverse(),['base-4'],[scene]);
  assert.ok(a.catalog.some(g=>g.id==='base-4'));
  assert.deepEqual(a,b);
});

test('acceptance polish removes engine version labels, keeps demo disclosure and accurate AI privacy text',()=>{
  function file(path){return readFileSync(new URL('../entry/src/main/ets/'+path,import.meta.url),'utf8');}
  const home=file('components/today/TodayOverview.ets');
  const card=file('components/today/LayeredPlanCard.ets');
  const wardrobe=file('components/WardrobePage.ets');
  const profile=file('components/profile/ProfileOverview.ets');
  const index=file('pages/Index.ets');
  assert.doesNotMatch(home,/Text\('V1'\)|'LIMITED'|'READY'/);
  assert.doesNotMatch(card,/Text\('V2(?:\.3)?|WEARCAST \/ LAYERED PLAN/);
  assert.doesNotMatch(wardrobe,/V2 已具备|V2 尚缺|V2 分层推荐信息/);
  assert.match(card,/下一次穿脱/);
  assert.match(profile,/主动选择.*AI 识别.*确认上传/);
  assert.match(profile,/模拟天气/);
  assert.match(index,/start<=now&&now<end/);
});
