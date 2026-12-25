import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {planLayeredHome} from '../build/core/layered-home.js';
import {adaptV1ToLayered} from '../build/core/layered-adapter.js';
import {recommend} from '../build/core/recommend.js';
import {GARMENT_SUBTYPES} from '../build/core/garment-catalog.js';
import {emptyV2Personalization,recordV2Thermal,undoLastV2Thermal} from '../build/core/personalization-v2.js';
import {validateSegments,validateWeather} from '../build/core/validation.js';
import {scenario,stamp,date,temperatures,biases,activities,wardrobe,audit,review} from '../scripts/outfit-lab/scenarios.mjs';
import {bundle,compile,read,sources} from '../scripts/outfit-lab/modules.mjs';

// Run the same domain module bundle as the offline page, independently of build/core.
const domain=Function(`return ${bundle(sources())}`)();
const closet=wardrobe(GARMENT_SUBTYPES);
const source=read('entry/src/main/ets/pages/Index.ets');
// Keep the real method bodies (including fallback/forecast selection). Never
// silently substitute our own implementation if a method moves or disappears.
const methods=['cacheAgeOk','latestWeather','homeForecast','makeRequest','refreshLayeredPlan',
  'copyState','applyWeather','toggleV2Alternatives','chooseV2Alternative','restoreV2Original'];
const bodies=methods.map(name=>{
  const match=source.match(new RegExp(`^  private (?:async )?${name}\\([^]*?^  \\}`,'m'));
  assert.ok(match,`Index.ets: cannot find ${name}`);
  return match[0];
});
const bindings={};
for(const [,names,path] of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]\.\.\/domain\/([^'"]+)['"]/g)) {
  const mod=domain('./'+path);
  for(const name of names.split(',').map(n=>n.trim())) if(Object.hasOwn(mod,name)) bindings[name]=mod[name];
}
const pageCode=compile(`export class Page {\n${bodies.join('\n')}\n}`);
delete bindings.chinaNowDate;
const createPage=Function('exports',...Object.keys(bindings),'chinaNowDate','Date',
  pageCode+'\nreturn new exports.Page();');

async function compare(req,items=closet,{forecast=null,history=emptyV2Personalization(),routine=false}={}) {
  const snapshot=structuredClone({req,items,forecast,history});
  const instant=Date.parse(req.context.now);
  class Clock extends Date {
    constructor(...a){if(a.length) super(...a); else super(instant);}
    static now(){return instant;}
  }
  const page=createPage({},...Object.values(bindings),()=>bindings.toChinaDate(new Clock().toISOString()),Clock);
  const {segments}=req.itinerary;
  assert.deepEqual(validateSegments(date,segments),[]);
  assert.ok(validateWeather(req.weather));
  Object.assign(page,{mode:req.weather.sourceMode,wardrobeItems:items,forecast,homeForecastData:null,
    v2Personalization:history,temporaryExcludes:req.today.excludedCategories,layeredExcludedItemId:'',
    state:{profile:req.profile,inputRevision:req.inputRevision,adjustments:[],dailyDate:date,
      dailySegments:routine?null:segments,routine:routine?segments.map(s=>({...s,startHHmm:s.start.slice(11,16),
        endHHmm:s.end.slice(11,16)})):[],weatherCache:[],snapshots:[],feedback:[]},
    async persist(state){this.state=state;return true;},syncHomeMetrics(){}});
  const expectedRequest={...req,context:{...req.context,now:new Clock().toISOString()}};
  await page.applyWeather(req.weather);
  assert.deepEqual(page.state.snapshots[0].request,expectedRequest);
  // V1 hashes the serialized request (including key order after expandRoutine).
  assert.deepEqual(page.current,recommend(page.state.snapshots[0].request));
  const expected=planLayeredHome(expectedRequest,items,forecast,history);
  assert.deepEqual([page.layeredPlan,page.layeredPartial,page.layeredReason,page.layeredWeatherSource],
    [expected.plan,expected.partial,expected.reason,expected.weatherSource]);
  assert.deepEqual({req,items,forecast,history},snapshot);
  if(expected.plan) {
    const weather=expected.weatherSource==='forecast'?forecast:req.weather;
    const adapted=adaptV1ToLayered({...req,weather},items).request;
    assert.deepEqual(audit(expected.plan,adapted),[]);
  }
  return page;
}

test('首页与核心逐项对照：-20 至 40°C × 三档冷热偏好 × 三档活动强度',async t=>{
  const rows=[],failures=[];
  for(const temp of temperatures) for(const bias of Object.keys(biases)) {
    let previous=Infinity;
    for(const activity of Object.keys(activities)) {
      const row={temp,bias,activity};
      rows.push(row);
      try {
        const {layeredPlan:plan,layeredReason:reason}=await compare(scenario(row));
        assert.ok(plan,reason);
        const {comfort}=plan.timeline[0];
        Object.assign(row,{worn:plan.initialWornIds,need:comfort.upperNeed,peak:plan.peakDiscomfort,
          balance:comfort.regionalWarmthBalance,review:review(plan,row,closet)});
        assert.ok(row.need<=previous,'活动变强不应提高上身保暖需求');
        previous=row.need;
        if(temp<=0) assert.ok(row.worn.some(id=>['down_jacket','light_down_jacket'].includes(id)),row.worn.join(','));
        if(temp>=30) assert.ok(!row.worn.some(id=>['down_jacket','light_down_jacket','padded_pants','winter_boots'].includes(id)));
      } catch(e) {
        row.error=e.message;
        failures.push(row);
      }
    }
  }
  const dir=new URL('../build/',import.meta.url);
  mkdirSync(dir,{recursive:true});
  writeFileSync(new URL('outfit-matrix.json',dir),JSON.stringify(rows,null,2));
  t.diagnostic(`${rows.length} 组，${failures.length} 组异常，${rows.filter(r=>r.review?.length).length} 组建议人工复核；明细：build/outfit-matrix.json`);
  assert.equal(failures.length,0,JSON.stringify(failures.slice(0,3)));
  for(const temp of temperatures) for(const activity of Object.keys(activities)) {
    const [normal,cold,hot]=rows.filter(r=>r.temp===temp&&r.activity===activity);
    assert.ok(cold.need>=normal.need&&normal.need>=hot.need,`${temp}°C ${activity} 冷热倾向顺序异常`);
  }
});

test('低温边界与输入变化：本人设置、衣物禁用、手动保暖量和临界气温',async()=>{
  const subset=closet.filter(g=>['long_tee','down_jacket','sweater','shorts','padded_pants','sneakers'].includes(g.id));
  for(const temp of [9.99,10,10.01,11.99,12,12.01]) {
    const page=await compare(scenario({temp}),subset);
    assert.ok(page.layeredPlan,page.layeredReason);
    if(temp<=12) assert.ok(page.layeredPlan.initialWornIds.includes('padded_pants'));
  }
  const blocked=subset.map(g=>g.id==='padded_pants'?{...g,status:'unavailable'}:g);
  const page=await compare(scenario({temp:0}),blocked);
  assert.equal(page.layeredPlan,null);
  assert.match(page.layeredReason,/腿部/);
  const manual=subset.map(g=>g.id==='padded_pants'?{...g,warmthUnits:7}:g);
  const result=await compare(scenario(),manual);
  assert.equal(result.layeredPlan.timeline[0].comfort.lowerProvided,2.57);
});

test('独立检查器能识别被破坏的清单和动作，并区分冷天体验复核与约束失败',()=>{
  const req=scenario({temp:-20});
  const {plan}=planLayeredHome(req,closet,null,emptyV2Personalization());
  const adapted=adaptV1ToLayered(req,closet).request;
  assert.ok(plan);
  assert.deepEqual(audit(plan,adapted),[]);
  const damaged=structuredClone(plan);
  damaged.timeline[0].carriedIds.push('not-in-closet');
  damaged.timeline[0].takeOffIds.push('sweater');
  const errors=audit(damaged,adapted);
  assert.ok(errors.some(s=>s.includes('清单')||s.includes('凭空')));
  assert.ok(errors.some(s=>s.includes('穿脱')));
  const synthetic={peakDiscomfort:0.1,timeline:[{wornIds:['light_down_jacket']}]};
  assert.match(review(synthetic,{temp:-10},closet).join(''),/轻薄羽绒服/);
  assert.deepEqual(review(synthetic,{temp:-10,trip:'indoor'},closet),[]);
});

test('真实首页：常用安排、三段行程、背包容量、同段不能换装',async()=>{
  for(const carry of ['minimal','normal']) {
    const req=scenario({trip:'office',carry,temp:0});
    const a=await compare(req,closet,{routine:true});
    assert.equal(a.layeredPlan?.timeline.length,3,a.layeredReason);
    assert.deepEqual((await compare(req,[...closet].reverse())).layeredPlan,a.layeredPlan);
  }
  const req=scenario({trip:'mixed',temp:5});
  req.itinerary.segments[0].end=stamp('10:00');
  req.weather.hourly[9].temperatureC=13;
  const page=await compare(req);
  assert.equal(page.layeredPlan?.timeline.length,2,page.layeredReason);
  assert.equal(page.layeredPlan.totalActions,0);
  assert.match(page.layeredPlan.warnings.join(' '),/混合室内外/);
});

test('真实首页：预报优先级、跨城、跨模式、过期、覆盖不全及有效期边界',async()=>{
  const req=scenario({temp:30});
  for(const [override,expected] of [[{},'forecast'],[{cityId:'other'},'daily'],[{sourceMode:'live'},'daily'],
    [{fetchedAt:stamp('04:00')},'forecast'],[{fetchedAt:stamp('03:59')},'daily'],
    [{fetchedAt:stamp('07:06')},'daily'],[{hourly:req.weather.hourly.slice(0,8)},'daily']]) {
    const forecast={...scenario({temp:0}).weather,...override};
    const page=await compare(req,closet,{forecast});
    assert.equal(page.layeredWeatherSource,expected);
    assert.equal(page.layeredPlan.timeline[0].comfort.effectiveTemperatureC,expected==='forecast'?0:30);
  }
  const stale=scenario();
  stale.weather.fetchedAt=stamp('03:59');
  const page=await compare(stale);
  assert.equal(page.layeredPlan,null);
  assert.match(page.layeredReason,/过期/);
});

test('真实首页：无安排、已结束、进行中、衣柜不齐时的回退分支',async()=>{
  const general=await compare(scenario({trip:'none'}));
  assert.equal(general.layeredPlan,null);
  assert.ok(general.current.outfit);
  const req=scenario();
  req.context.now=stamp('08:23');
  const active=await compare(req);
  assert.equal(Date.parse(active.layeredPlan.timeline[0].startTime),Date.parse(req.context.now));
  req.context.now=stamp('09:00');
  const ended=await compare(req);
  assert.equal(ended.layeredPlan,null);
  assert.equal(ended.current.status,'unavailable');
  for(const category of ['shoes','bottom']) {
    const partial=await compare(scenario(),closet.map(g=>g.category===category?{...g,status:'unavailable'}:g));
    assert.equal(partial.layeredPlan,null);
    assert.ok(partial.layeredPartial?.scenes.length);
  }
  const empty=await compare(scenario(),[]);
  assert.equal(empty.layeredPartial,null);
  assert.equal(empty.layeredPlan,null);
});

test('真实首页：反馈改变需求，撤销恢复；备选方案重新计算并恢复原方案',async()=>{
  const req=scenario({temp:4});
  const page=await compare(req);
  const original=page.layeredPlan;
  const history=recordV2Thermal(emptyV2Personalization(),{id:'trial',cityId:req.context.cityId,date,
    sceneId:'am@0',recordedAt:stamp('08:15'),region:'overall',sensation:'tooCold',wornIds:original.initialWornIds},true);
  const later=scenario({temp:4});
  later.context.now=stamp('08:20');
  const adjusted=await compare(later,closet,{history});
  assert.ok(adjusted.layeredPlan.timeline[0].comfort.upperNeed>original.timeline[0].comfort.upperNeed);
  assert.deepEqual((await compare(later,closet,{history:undoLastV2Thermal(history)})).layeredPlan,
    (await compare(later)).layeredPlan);
  page.toggleV2Alternatives();
  assert.ok(page.layeredAlternatives.length);
  const alt=page.layeredAlternatives[0];
  page.chooseV2Alternative(alt.excludedId);
  assert.deepEqual(page.layeredPlan.initialWornIds,alt.replacementIds);
  assert.ok(!page.layeredPlan.wardrobeItemIds.includes(alt.excludedId));
  page.restoreV2Original();
  assert.deepEqual(page.layeredPlan,original);
});

test('真实首页：风雨、雪、UV、体感温度回退与排除条件',async()=>{
  const req=scenario({temp:null,wind:6,gust:11,rain:80,snow:true,uv:8,blocked:['thickOuter']});
  req.today.excludedCategories=['shortSleeve'];
  req.weather.hourly[8].apparentTemperatureC=6;
  const page=await compare(req);
  const plan=page.layeredPlan;
  assert.ok(plan,page.layeredReason);
  assert.ok(!plan.wardrobeItemIds.some(id=>['down_jacket','tshirt'].includes(id)));
  assert.equal(plan.timeline[0].comfort.effectiveTemperatureC,6);
  assert.ok(plan.timeline[0].comfort.protectionPenalty>0);
  for(const word of ['UV','体感','防雨']) assert.ok(plan.warnings.some(w=>w.includes(word)));
});
