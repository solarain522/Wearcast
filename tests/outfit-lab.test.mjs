import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {planLayeredHome} from '../build/core/layered-home.js';
import {adaptV1ToLayered} from '../build/core/layered-adapter.js';
import {planFromLocalWardrobe} from '../build/core/layered-service.js';
import {recommend} from '../build/core/recommend.js';
import {matchWardrobe} from '../build/core/wardrobe-match.js';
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

test('天气、行程和携带策略交叉扫描：不让缺方案被当作通过',async t=>{
  const points=[-20,-15,-10,-8,-5,-3,0,2,5,8,9,10,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,28,30,33,35,40];
  const modes={plain:{},wind:{wind:8,gust:14},rain:{rain:80},office:{trip:'office'},
    minimal:{trip:'office',carry:'minimal'},snow:{snow:true},indoor:{trip:'indoor',climate:'cool'},mixed:{trip:'mixed'}};
  const rows=[];
  for(const [key,mode] of Object.entries(modes)) for(const temp of points) {
    if((key==='snow'&&temp>3)||(key==='rain'&&temp<0)||(key==='indoor'&&temp!==0)) continue;
    for(const bias of Object.keys(biases)) for(const activity of Object.keys(activities)) {
      const input={...mode,temp,bias,activity};
      const row={key,...input};
      rows.push(row);
      try {
        const page=await compare(scenario(input));
        const plan=page.layeredPlan;
        row.reason=page.layeredReason;
        row.worn=plan?.initialWornIds??[];
        row.review=review(plan,input,closet);
        assert.ok(plan,row.reason);
        row.peakCarryUnits=plan.peakCarryUnits;
        row.guidance=plan.guidance;
        if(key==='minimal'&&temp<=-10) {
          assert.ok(row.worn.includes('down_jacket'));
          assert.ok(!plan.timeline[1].wornIds.includes('down_jacket'));
        }
        if(key!=='indoor'&&temp<20) assert.ok(!row.worn.includes('sandals'),'偏凉时选择凉鞋');
        if(key==='rain') assert.ok(!row.worn.includes('sandals'),'雨天放弃现有包覆鞋');
        if(key==='plain'&&temp<18) assert.ok(!row.worn.includes('shorts'),'偏凉时选择短裤');
        if(['office','plain'].includes(key)&&temp<=-10) assert.ok(row.worn.includes('down_jacket'),'严寒未优先厚外套');
        if(key==='office'&&temp<=0) assert.ok(!plan.timeline[1].wornIds.includes('down_jacket'),'进办公室未脱厚外套');
        if(key==='plain'&&temp>=30) assert.ok(row.worn.includes('shorts'),'高温未恢复短裤');
      } catch(error) {row.error=error.message;}
    }
  }
  const failed=rows.filter(r=>r.error);
  writeFileSync(new URL('../build/outfit-scenarios.json',import.meta.url),JSON.stringify(rows,null,2));
  t.diagnostic(`${rows.length} 组，${failed.length} 组异常，${rows.filter(r=>r.reason).length} 组无方案，${rows.filter(r=>r.review?.length).length} 组需复核；明细：build/outfit-scenarios.json`);
  assert.equal(failed.length,0,JSON.stringify(failed.slice(0,3)));
});

const umbrella={id:'umbrella-1',category:'accessory',subtypeId:'umbrella',name:'折叠伞',warmth:'薄款',status:'ready'};
test('尽量轻便只是偏好，真实硬上限（包括零）仍需遵守',async()=>{
  const req=scenario({temp:-20,trip:'office',carry:'minimal',bias:'coldSensitive'});
  const page=await compare(req);
  assert.ok(page.layeredPlan.peakCarryUnits>2.2&&page.layeredPlan.peakCarryUnits<=5);
  assert.match(page.layeredPlan.guidance.join(''),/超过轻便目标/);
  for(const limit of [0,1,2.2]) {
    const {plan}=planFromLocalWardrobe(scenario({temp:8,trip:'office',carry:'minimal'}),closet,{carryCapacityUnits:limit});
    assert.notEqual(plan.status,'unavailable');
    assert.ok(plan.peakCarryUnits<=limit+1e-9);
    if(!limit) assert.ok(plan.timeline.every(step=>!step.carriedIds.length));
  }
  const mild=(await compare(scenario({temp:10,trip:'office',carry:'minimal'}))).layeredPlan;
  assert.ok(mild.peakCarryUnits<=2.2);
  assert.doesNotMatch(mild.guidance.join(''),/超过轻便目标/);
});

test('混合活动按分钟和室温计分，保留室外防寒、可收纳外层与无虚构时间线约束',async()=>{
  const req=minutes=>scenario({temp:-5,trip:'mixed',mixedDuration:240,mixedMinutes:minutes});
  const short=(await compare(req(10))).layeredPlan;
  const long=(await compare(req(230))).layeredPlan;
  for(const plan of [short,long]) {
    assert.equal(plan.timeline.length,4);
    assert.equal(plan.totalActions,0);
    assert.ok(plan.initialWornIds.includes('down_jacket'));
    assert.ok(plan.timeline.every(t=>t.comfort.mixed.removeIndoorsIds.includes('down_jacket')));
    assert.equal(plan.guidance.filter(s=>s.includes('进屋')).length,1);
    assert.equal(plan.validation.scenarios[0].peakDiscomfort,plan.peakDiscomfort);
  }
  assert.ok(!short.initialWornIds.includes('thermal_leggings'));
  assert.ok(long.initialWornIds.includes('thermal_leggings'));
  const cool=req(10);
  cool.itinerary.segments[0].indoorClimate='cool';
  const cooler=(await compare(cool)).layeredPlan;
  assert.notEqual(cooler.timeline[0].comfort.mixed.indoorDiscomfort,short.timeline[0].comfort.mixed.indoorDiscomfort);
  assert.match(cooler.guidance.join(''),/18℃/);
  for(const minutes of [0,240]) {
    const p=(await compare(req(minutes))).layeredPlan;
    assert.ok(!p.timeline[0].comfort.mixed);
    assert.equal(p.timeline[0].comfort.effectiveTemperatureC,minutes? -5:22);
  }
  const tight=planFromLocalWardrobe(req(10),closet,{carryCapacityUnits:0}).plan;
  assert.notEqual(tight.status,'unavailable');
  assert.equal(tight.peakCarryUnits,0);
  assert.ok(tight.timeline.every(s=>!s.comfort.mixed.removeIndoorsIds.length));
  assert.equal(adaptV1ToLayered(req(241),closet).request,null);
});

test('步行、公交和汽车仅在合适场景携带可用真伞，覆盖全程且计入容量',async()=>{
  const items=[...closet,umbrella,{...umbrella,id:'large',carryUnits:2}];
  for(const [transport,text] of [['walk','步行'],['transit','换乘'],['car','上下车']]) {
    const req=scenario({temp:20,rain:80,trip:'office',transport});
    req.weather.hourly[8].precipitationProbability=0;
    const p=(await compare(req,items)).layeredPlan;
    assert.ok(p.initialCarriedIds.includes(umbrella.id));
    assert.ok(p.timeline.every(s=>s.carriedIds.includes(umbrella.id)&&!s.wornIds.includes(umbrella.id)));
    assert.ok(p.peakCarryUnits>=0.6);
    assert.ok(p.guidance.some(s=>s.includes(text)&&s.includes('随身雨伞')));
    assert.ok(!p.wardrobeItemIds.includes('large'));
    assert.equal(p.validation.scenarios[0].peakDiscomfort,p.peakDiscomfort);
  }
  const rain=scenario({temp:20,rain:80});
  for(const limit of [0,0.59,0.6]) {
    const plan=planFromLocalWardrobe(rain,items,{carryCapacityUnits:limit}).plan;
    assert.equal(plan.initialCarriedIds.includes(umbrella.id),limit>=0.6);
    assert.ok(plan.peakCarryUnits<=limit);
  }
  for(const g of [{...umbrella,status:'unavailable'},{...umbrella,subtypeId:undefined},{...umbrella,carryUnits:6}]) {
    assert.ok(!(await compare(rain,[...closet,g])).layeredPlan.wardrobeItemIds.includes(g.id));
  }
  const excluded=(await compare(scenario({temp:20,rain:80,blocked:['umbrella']}),items)).layeredPlan;
  assert.ok(!excluded.wardrobeItemIds.includes(umbrella.id));
  assert.doesNotMatch(excluded.guidance.join(''),/雨伞/);
});

test('强风、骑行、大雨和雪不能被伞抵消，纯室内及干燥场景不出现雨具',async()=>{
  for(const [patch,expected] of [
    [{transport:'cycle'},/骑行勿撑伞/],[{wind:7},/风雨较强/],[{gust:10},/风雨较强/],
    [{rain:0,rainMm:5},/雨量较大/],[{snow:true},/防滑/],[{rainMm:1,snow:true},/防滑/],
    [{trip:'indoor'},null],[{rain:0},null],[{trip:'mixed',mixedMinutes:0},null]
  ]) {
    const req=scenario({temp:8,rain:80,...patch});
    const page=await compare(req,[...closet,umbrella]);
    assert.ok(!page.layeredPlan.wardrobeItemIds.includes(umbrella.id));
    assert.ok(!page.current.carry.some(g=>g.categoryId==='umbrella'));
    const text=page.layeredPlan.guidance.join('');
    if(expected) assert.match(text,expected);
    else assert.equal(text,'');
    if(patch.snow&&!patch.rainMm) assert.doesNotMatch(text,/雨伞|雨量/);
    if(patch.snow&&patch.rainMm) assert.match(text,/雨雪混合/);
  }
});

test('严寒目标继续上升；没有厚外套时，充分的叠穿仍可用',async()=>{
  const needs=[];
  for(const temp of [-10,-15,-20]) {
    const {layeredPlan:plan}=await compare(scenario({temp}));
    assert.ok(plan.initialWornIds.includes('winter_boots'));
    needs.push(plan.timeline[0].comfort.upperNeed);
  }
  assert.ok(needs[0]<needs[1]&&needs[1]<needs[2]);
  const alternative=await compare(scenario({temp:-10}),closet.filter(g=>g.id!=='down_jacket'));
  assert.ok(alternative.layeredPlan.initialWornIds.includes('light_down_jacket'));
});

test('空白预报不得覆盖严寒天气；全无温度时不按 15°C 生成完整推荐',async()=>{
  const blank=scenario({temp:null});
  const fallback=await compare(scenario({temp:-10}),closet,{forecast:blank.weather});
  assert.equal(fallback.layeredWeatherSource,'daily');
  assert.equal(fallback.layeredPlan.timeline[0].comfort.effectiveTemperatureC,-10);
  const unknown=await compare(blank);
  assert.equal(unknown.layeredPlan,null);
  assert.match(unknown.layeredReason,/气温/);
  const mixed=scenario({temp:-20,trip:'mixed'});
  Object.assign(mixed.itinerary.segments[0],{outdoorMinutes:0,indoorClimate:'neutral'});
  const indoor=await compare(mixed);
  assert.equal(indoor.layeredPlan.timeline[0].comfort.effectiveTemperatureC,22);
  assert.ok(!indoor.layeredPlan.initialWornIds.includes('down_jacket'));
});

test('极端衣柜与回退：酷暑不展示冬装；冷天局部参考不能掩盖衣物缺口',async()=>{
  const winter=closet.filter(g=>['thermal_top','down_jacket','padded_pants','winter_boots'].includes(g.id));
  const hot=await compare(scenario({temp:35}),winter);
  assert.equal(hot.layeredPlan,null);
  assert.match(hot.layeredReason,/过厚/);
  assert.ok(hot.current.outfit);
  assert.ok(matchWardrobe(hot.current.outfit,winter).every(slot=>!slot.candidateIds.length));
  const cold=await compare(scenario({temp:-15}),closet.filter(g=>['tshirt','thermal_leggings','sneakers'].includes(g.id)));
  assert.deepEqual(cold.layeredPartial.missingZones,['下装']);
  assert.match(cold.layeredPartial.scenes[0].warning,/保暖不足/);
  const many=Array.from({length:11},(_,i)=>({...closet[0],id:'shirt'+i}));
  const partial=await compare(scenario({temp:-10}),[...many,closet[1],closet[3],closet[7]]);
  assert.ok(partial.layeredPartial.scenes[0].wornIds.includes('down_jacket'));
  assert.ok(!partial.layeredPartial.scenes[0].warning);
});

test('基础建议：严寒通勤加室内办公不是排除冲突；真实禁穿条件仍必须满足',async()=>{
  const cold=await compare(scenario({temp:0,trip:'office'}),[]);
  assert.equal(cold.current.status,'limited');
  assert.equal(cold.current.outfit.outer[0].categoryId,'thickOuter');
  assert.ok(cold.current.warnings.some(w=>w.code==='COMFORT_GAP'));
  assert.ok(cold.current.timeline[1].actions.includes('可脱下外套'));
  const excluded=await compare(scenario({temp:0,trip:'office',blocked:['thickOuter']}),[]);
  assert.equal(excluded.current.status,'conflict');
  assert.equal(excluded.current.outfit,null);
});

test('雨雪风险与冷热不适分开提示，已核实的防雨衣物和鞋履应参与选择',async()=>{
  for(const temp of [-5,12,28]) {
    const req=scenario({temp,rain:80,snow:temp<0});
    const options=[...closet,
      {id:'rain',name:'雨衣',subtypeId:'raincoat',category:'outer',warmth:'薄款'},
      {id:'boots',name:'雨靴',subtypeId:'rain_boots',category:'shoes',warmth:'适中'}];
    const unverified=(await compare(req,options)).layeredPlan;
    assert.match(unverified.warnings[0],/上装防雨、鞋履防湿/);
    assert.ok(!unverified.warnings.some(w=>w.includes('明显冷热不适')));
    const verified=options.map(g=>({...g,rainproof:g.id==='rain',rainReady:g.id==='boots'}));
    const result=(await compare(req,verified)).layeredPlan;
    for(const id of ['rain','boots']) assert.ok(result.initialWornIds.includes(id));
    assert.ok(!result.warnings.some(w=>w.startsWith('有雨雪风险')));
  }
});
