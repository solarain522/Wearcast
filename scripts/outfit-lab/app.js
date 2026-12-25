// Injected by build.mjs: load (current domain), historical (optional), revision.
const {defaults,scenario,wardrobe,temperatures,biases,activities,trips,audit,review}=load('./scenarios');
const {GARMENT_SUBTYPES:catalog,GARMENT_LININGS:linings}=load('./garment-catalog');
const {CLOTHES}=load('./config');
const {adaptV1ToLayered}=load('./layered-adapter');
const {chooseCatalog}=load('./outfit-planner');
const {emptyV2Personalization}=load('./personalization-v2');
const $=id=>document.getElementById(id);
const esc=x=>String(x).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const categories={top:'上装',outer:'外套',bottom:'下装',shoes:'鞋履',accessory:'雨伞'};
const climates={neutral:'适中 · 22°C',cool:'偏凉 · 18°C',warm:'偏暖 · 26°C',unknown:'未知'};
const carries={normal:'普通',minimal:'尽量轻便'};
const transports={walk:'步行',cycle:'骑车',transit:'公交',car:'汽车',none:'无交通'};
const fields={bias:biases,activity:activities,carry:carries,trip:trips,climate:climates,transport:transports};
const ranges={temp:[-30,40],wind:[0,50],gust:[0,80],humidity:[0,100],rain:[0,100],rainMm:[0,100],uv:[0,25],
  mixedDuration:[1,720],mixedMinutes:[0,720]};
const presets={'严寒':{temp:-15,wind:6,gust:10},'冬季':{temp:0},'春秋':{temp:15},'高温':{temp:34,humidity:82,uv:9},'风雨':{temp:8,rain:90,wind:7,gust:12}};
const standard=()=>wardrobe(catalog);
let items=standard(),settings=structuredClone(defaults),scanning=false,generation=0,rows=[],sample;
const name=id=>items.find(g=>g.id===id)?.name??id;
const names=ids=>ids.map(name).join('、')||'无';
const options=(obj,value)=>Object.entries(obj).map(([key,text])=>
  `<option value="${esc(key)}" ${key===value?'selected':''}>${esc(text)}</option>`).join('');
const check=(id,label,selected)=>`<label><input type="checkbox" value="${id}" ${selected?'checked':''}>${label}</label>`;
const numeric=(key,label)=>`<label>${label}<input type="number" id="${key}" min="${ranges[key][0]}" max="${ranges[key][1]}" step="any"></label>`;
const select=(key,label)=>`<label class="field">${label}<select id="${key}">${options(fields[key],settings[key])}</select></label>`;
const choices=(key,label)=>`<div class="field">${label}<div class="choices">${Object.entries(fields[key]).map(([id,text])=>
  `<button data-key="${key}" value="${id}">${text}</button>`).join('')}</div></div>`;
$('version').textContent=`离线模拟 · ${revision}`;
$('presets').innerHTML=Object.keys(presets).map(k=>`<button>${k}</button>`).join('');
$('weather').innerHTML=numeric('wind','风速 · m/s')+numeric('humidity','湿度 · %')+numeric('rain','降水概率 · %')+
  '<label>降水类型<select id="kind"><option value="normal">常规</option><option value="snow">降雪</option></select></label>';
$('more').innerHTML=numeric('gust','阵风 · m/s')+numeric('uv','紫外线指数');
$('weather').innerHTML+=numeric('rainMm','雨量 · mm/h')+select('transport','交通方式');
$('profile').innerHTML=select('trip','行程场景')+
  `<div class="pair" id="mixedInputs">${numeric('mixedDuration','活动总分钟数')}${numeric('mixedMinutes','室外分钟数')}</div>`+
  `<div class="pair">${select('climate','室温')}${select('carry','携带偏好')}</div>`+
  choices('bias','冷热倾向')+choices('activity','活动强度');
const exclusions=CLOTHES.filter(g=>g.categoryId!=='sunProtection');
$('blocks').innerHTML=exclusions.map(g=>check(g.categoryId,g.label,false)).join('');
const usableType=g=>g.id==='umbrella'||(g.category!=='accessory'&&!g.legacy);
$('subtype').innerHTML=options(Object.fromEntries(catalog.filter(usableType)
  .map(g=>[g.id,`${categories[g.category]} · ${g.label}`])));

function syncControls() {
  for(const key of [...Object.keys(ranges),'trip','climate','carry','transport']) $(key).value=settings[key];
  $('kind').value=settings.snow?'snow':'normal';
  for(const el of $('blocks').querySelectorAll('input')) el.checked=settings.blocked.includes(el.value);
}
function update() {
  $('reading').textContent=`${settings.temp}°C`;
  $('temp').disabled=scanning;
  $('blockCount').textContent=settings.blocked.length?` · ${settings.blocked.length}`:'';
  $('inventory').textContent=Object.entries(categories).map(([key,label])=>
    `${label} ${items.filter(g=>g.category===key&&g.status==='ready').length}`).join('　');
  for(const b of document.querySelectorAll('[data-key]')) b.setAttribute('aria-pressed',settings[b.dataset.key]===b.value);
  for(const b of $('presets').children) b.setAttribute('aria-pressed',
    [...Object.keys(ranges),'snow'].every(k=>k.startsWith('mixed')||settings[k]===(presets[b.textContent][k]??defaults[k])));
  $('mixedInputs').hidden=settings.trip!=='mixed';
  $('mixedMinutes').max=settings.mixedDuration;
  $('climate').disabled=!['office','indoor','mixed'].includes(settings.trip);
  $('transport').disabled=['indoor','none'].includes(settings.trip);
  $('error').hidden=true;
  generation++;
  if(scanning) {
    rows=[];renderRows();$('progress').value=0;$('summary').textContent='条件已更新，请重新扫描';
    $('run').disabled=false;
  } else {
    try { render(); } catch(e) { $('result').replaceChildren();showError(e); }
  }
}
function showError(e) { $('error').hidden=false;$('error').textContent=e.message; }
for(const key of Object.keys(ranges)) $(key).oninput=e=>{
  if(e.target.value===''||!e.target.validity.valid)return;
  if(key.startsWith('mixed')&&!Number.isInteger(Number(e.target.value)))return;
  if(key==='mixedDuration'&&Number(e.target.value)<settings.mixedMinutes)return;
  settings[key]=Number(e.target.value);
  if(settings.gust<settings.wind) settings.gust=settings.wind;
  if(key==='wind') $('gust').value=settings.gust;
  update();
};
for(const key of Object.keys(ranges)) $(key).onchange=()=>{
  if(key==='mixedDuration'&&$(key).value!==''&&$(key).validity.valid&&Number.isInteger(Number($(key).value))) {
    settings.mixedDuration=Number($(key).value);
    $('mixedMinutes').value=settings.mixedMinutes=Math.min(settings.mixedMinutes,settings.mixedDuration);
    update();
  }
  $(key).value=settings[key];
};
for(const key of ['trip','carry','climate','transport']) $(key).onchange=e=>{settings[key]=e.target.value;update();};
for(const b of document.querySelectorAll('[data-key]')) b.onclick=()=>{settings[b.dataset.key]=b.value;update();};
for(const b of $('presets').children) b.onclick=()=>{
  for(const k of [...Object.keys(ranges),'snow']) if(!k.startsWith('mixed')) settings[k]=presets[b.textContent][k]??defaults[k];
  syncControls();update();
};
$('kind').onchange=()=>{settings.snow=$('kind').value==='snow';syncControls();update();};
$('advanced').onclick=()=>{ $('more').hidden=!$('more').hidden;$('advanced').textContent=`阵风与紫外线 ${$('more').hidden?'＋':'−'}`; };
$('blocks').onchange=()=>{settings.blocked=[...$('blocks').querySelectorAll('input:checked')].map(e=>e.value);update();};
$('reset').onclick=()=>{settings=structuredClone(defaults);syncControls();update();};

function evaluate(values) {
  const req=scenario(values);
  const result=load('./layered-home').planLayeredHome(req,items,null,emptyV2Personalization());
  const adapted=adaptV1ToLayered(req,items).request;
  return {req,result,adapted,issues:audit(result.plan,adapted),notes:review(result.plan,values,items)};
}
function icon(g) {
  const id=g.subtypeId;
  let color='#88a7a4',shape='',detail='';
  const lines=paths=>`<path d="${paths}" fill="none" stroke="#253e45" opacity=".45" stroke-width="1.5"/>`;
  if(g.category==='shoes') {
    const tall=/boot/.test(id);
    color=tall?'#b47746':'#9eaec4';
    shape=tall?'M23 14H61L59 48Q61 54 79 60Q88 63 87 72L83 78H20Q16 71 21 53Z':
      'M15 46Q26 55 41 41L48 34Q57 47 73 54Q90 57 90 70L83 77H14Q9 65 15 46Z';
    detail=lines('M16 68Q50 74 88 67M45 45l9-4m-4 10 10-5m-3 11 10-6'+(tall?'M22 24H60M22 52H36L41 70':''));
  } else if(g.category==='bottom') {
    color=id==='jeans'?'#4f789a':id==='thermal_leggings'?'#94908e':id==='shorts'?'#caa273':'#55685f';
    shape=/skirt/.test(id)?'M32 9H68L87 76H13Z':id==='shorts'?'M25 18H75L82 69H55L50 47L45 69H18Z':
      'M26 5H74L77 85L55 87L50 35L45 87L23 85Z';
    detail=lines(id==='shorts'?'M24 26H76M20 62H80':'M26 14H74M29 14Q30 26 39 27M70 14Q70 26 61 27M50 14V29');
  } else {
    const puff=/down|padded|parka/.test(id),outer=g.category==='outer';
    color=puff?(g.warmth==='厚款'?'#365c51':'#639688'):outer?'#bc8b63':
      id==='sweater'?'#cc8955':id==='thermal_top'?'#d4c4ac':id==='hoodie'?'#8c92b1':'#a6bed0';
    shape=id==='tshirt'?'M36 12Q50 26 64 12L91 27L80 45L70 40V81H30V40L20 45L9 27Z':
      'M36 10Q50 23 64 10L79 18L94 70L79 76L70 41L72 84H28L30 41L21 76L6 70L21 18Z';
    if(puff) detail=`<path fill="${color}" d="M35 14V6Q50 2 65 6V14L50 22Z"/>`+
      lines('M25 28H75M30 41H70M30 54H70M30 68H70M30 78H70M16 40L27 43M84 40L73 43M12 54L25 58M88 54L75 58');
    detail+=lines(outer?'M50 19V83M31 68L42 59M69 68L58 59':'M34 11Q50 36 66 11M30 77H70');
  }
  return `<svg viewBox="0 0 100 92" aria-hidden="true" stroke-linejoin="round" stroke="#344b48" stroke-width="1.7"><path d="${shape}" fill="${color}"/>${detail}</svg>`;
}
function pieces(ids) {
  return `<div class="outfits">${ids.map(id=>{
    const g=items.find(x=>x.id===id);
    return `<div class="piece">${icon(g)}${esc(g.name)}<small>${categories[g.category]} · ${g.warmth}</small></div>`;
  }).join('')}</div>`;
}
function clock(iso) {return new Date(Date.parse(iso)+8*3600000).toISOString().slice(11,16);}
function description(decision) {
  return decision.plan?names(decision.plan.initialWornIds):decision.partial?'仅上装参考':decision.reason;
}
function chart(index) {
  const scene=sample.result.plan.timeline[index],c=scene.comfort;
  $('chart').innerHTML=Object.entries({torso:'躯干',arms:'手臂',legs:'腿部',feet:'脚部'}).map(([region,title])=>{
    const d=c.regionalWarmthBalance[region],color=d<0?'cold':d>0?'hot':'';
    return `<div class="metric"><div class="row">${title}<b>${d>0?'+':''}${d.toFixed(2)}</b></div>
      <div class="meter"><i class="${color}" style="width:${Math.max(1,Math.min(100,50+20*d))}%"></i></div>
      部位不适度 ${c.regionalDiscomfort[region].toFixed(2)}</div>`;
  }).join('');
  $('worn').textContent=`穿着：${names(scene.wornIds)}　·　携带：${names(scene.carriedIds)}　·　不适度 ${c.discomfort.toFixed(2)}`+
    (c.mixed?`（室外 ${c.mixed.outdoorDiscomfort}，室内 ${c.mixed.indoorDiscomfort}；上方差值按室外计算）`:'');
}
function render() {
  sample=evaluate(settings);
  const {req,result,adapted,issues,notes}=sample,{plan,partial}=result;
  const old=historical?.('./layered-home').planLayeredHome(req,items,null,emptyV2Personalization());
  const kind=plan?'完整穿搭':partial?'仅上装参考':'未生成完整穿搭';
  const base=plan?null:load('./recommend').recommend(req);
  const fallback=base?.outfit?['base','outer','bottoms','footwear'].flatMap(k=>base.outfit[k].map(g=>g.label)).join('、'):
    base?.conflicts[0]?.text||base?.warnings[0]?.text||'暂无建议';
  const pool=adapted?chooseCatalog(adapted.garments.filter(g=>!adapted.excludedIds.includes(g.id)),[],adapted.scenes,adapted.preference).catalog:[];
  const skipped=adapted?.garments.filter(g=>g.status==='ready'&&!adapted.excludedIds.includes(g.id)&&!pool.some(c=>c.id===g.id))??[];
  $('result').innerHTML=`<section class="hero">
    <div class="row"><h2>${plan?'出门穿着':kind}</h2><span class="pill">${plan?'真实衣柜 · '+kind:'基础建议模式'}</span></div>
    <div class="subline">${trips[settings.trip]}　/　室外 ${settings.temp}°C　/　${biases[settings.bias]}　/　${activities[settings.activity]}活动</div>
    ${plan?pieces(plan.initialWornIds)+`<div class="meta"><span>出门携带　${esc(names(plan.initialCarriedIds))}</span><span>穿脱 <b>${plan.totalActions}</b> 次　　 峰值不适度 <b>${plan.peakDiscomfort.toFixed(2)}</b></span></div>`:
      `<div class="notice">${esc(result.reason)}</div>${partial?partial.scenes.map(s=>`<p>${clock(s.startTime)} 上装参考：${esc(s.warning||names(s.wornIds))}</p>`).join(''):''}
      <p>基础建议：${esc(fallback)}</p>`}
    ${plan?`<p>峰值携带量 ${plan.peakCarryUnits.toFixed(2)} / ${adapted.preference.carryCapacityUnits} 相对单位${settings.carry==='minimal'?' · 轻便目标 2.2':''}</p>
      ${plan.guidance.map(tip=>`<p class="good">${esc(tip)}</p>`).join('')}`:''}
    ${plan&&notes.length?`<div class="notice">建议复核：${esc(notes.join('；'))}</div>`:''}
    <div class="compare"><strong>优化前 · 899ffca</strong>　${old?esc(description(old)):'本地未找到历史版本'}${old?.plan?`　·　峰值 ${old.plan.peakDiscomfort.toFixed(2)}`:''}</div>
  </section>`+(plan?`<section>
    <div class="row"><h2>各部位保暖差值</h2><select id="step" aria-label="查看时段">${options(plan.timeline.map(s=>`${clock(s.startTime)} ${s.scene}`),'0')}</select></div>
    <p>实际提供 − 模型需求，中央刻度为 0。负值偏冷，正值偏热。</p>
    <div class="chart" id="chart"></div><hr><p id="worn"></p>
  </section><section><div class="row"><h2>穿脱时间线</h2><small>北京时间</small></div>
    ${plan.timeline.map((s,i)=>`<div class="step"><time>${clock(s.startTime)}–${clock(s.endTime)}</time><strong>${esc(s.scene)}</strong>
      <span>${!i?'按出门清单穿着':esc([s.takeOffIds.length?'脱下 '+names(s.takeOffIds):'',s.putOnIds.length?'穿上 '+names(s.putOnIds):''].filter(Boolean).join('，')||'保持穿着')}</span>
      <small>${adapted.scenes[i].temperatureC??'未知'}°C</small></div>`).join('')}
    </section>`:'')+
    `<section><div class="row"><h2>诊断信息</h2><span class="pill">${!plan?'未执行全套检查':issues.length?'需复核':'穿搭约束通过'}</span></div>
      ${issues.length?`<div class="notice">${esc(issues.join('、'))}</div>`:''}
      <p>禁穿过滤：${esc(names(adapted?.excludedIds??[]))}</p>
      ${plan?`<p>预筛未入选：${esc(names(skipped.map(g=>g.id)))}</p><p>候选中未使用：${esc(names(pool.filter(g=>!plan.wardrobeItemIds.includes(g.id)).map(g=>g.id)))}</p>`:''}
      <details><summary>模型提示与局限 · ${result.warnings.length} 条</summary><ul class="checklist">${result.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>
    </section>`;
  if(plan){$('step').onchange=e=>chart(Number(e.target.value));chart(0);}
}

const thickness=['薄款','适中','厚款'];
const parameters={warmthUnits:['保暖量',12],bulk:['体积',12],maxInnerBulk:['容纳厚度',20],carryUnits:['携带体积',20],
  breathability:['透气性',1],armCoverage:['手臂覆盖',1],legCoverage:['腿部覆盖',1],footCoverage:['脚部覆盖',1]};
const flags={windproof:'防风',rainproof:'防雨',rainReady:'适雨鞋履',smartCasual:'稍正式'};
const roles=load('./wardrobe-v2').WARDROBE_ROLE_CHOICES;
function editList(open=-1) {
  $('items').innerHTML=items.map((g,i)=>{
    const cover=g.category==='bottom'?'legCoverage':g.category==='shoes'?'footCoverage':'armCoverage';
    const roleOptions=Object.fromEntries(roles.filter(r=>r.category===g.category).map(r=>[r.id,r.label]));
    const numberFields=Object.entries(parameters).filter(([k])=>g.category==='accessory'?k==='carryUnits':!k.endsWith('Coverage')||k===cover);
    return `<div class="row item" data-i="${i}"><input type="checkbox" data-field="status" aria-label="启用 ${esc(g.name)}" ${g.status==='ready'?'checked':''}>
      <details ${open===i?'open':''}><summary>${esc(g.name)}　<small>${categories[g.category]} · ${g.warmth} · ${g.warmthUnits??'自动保暖'}</small></summary>
        <div class="pair"><label>名称<input data-field="name" type="text" maxlength="48" value="${esc(g.name)}"></label>
        <label ${g.category==='accessory'?'hidden':''}>厚度<select data-field="warmth">${options(Object.fromEntries(thickness.map(k=>[k,k])),g.warmth)}</select></label>
        <label>内衬<select data-field="liningId">${options(Object.fromEntries(linings.map(l=>[l.id,l.label])),g.liningId??'none')}</select></label>
        <label>层级<select data-field="layerRole">${options({'':'自动判断',...roleOptions},g.layerRole)}</select></label>
        ${numberFields.map(([key,[label,max]])=>`<label>${label} · 0–${max}<input data-field="${key}" type="number" min="0" max="${max}" step="any" placeholder="自动" value="${g[key]??''}"></label>`).join('')}</div>
        <div class="flags">${Object.entries(flags).map(([k,v])=>check(k,v,g[k])).join('')}</div>
      </details><button class="link" data-delete>移除</button></div>`;
  }).join('');
  for(const [i,g] of items.entries()) if(g.category==='accessory') {
    const row=$('items').children[i];
    row.querySelectorAll('select').forEach(el=>el.closest('label').hidden=true);
    row.querySelector('.flags').hidden=true;
    row.querySelector('summary').textContent=g.name+' · 随身配饰，不参与保暖';
  }
}
$('items').onchange=e=>{
  const el=e.target,g=items[Number(el.closest('[data-i]').dataset.i)],key=el.dataset.field||el.value;
  if(!el.checkValidity()) {el.reportValidity();el.value=g[key]??'';return;}
  if(key==='status') g.status=el.checked?'ready':'unavailable';
  else if(el.type==='checkbox') g[key]=el.checked;
  else if(key==='name') el.value=g.name=el.value.trim()||g.name;
  else if(el.value==='') delete g[key];
  else g[key]=el.type==='number'?Number(el.value):el.value;
  el.closest('.item').querySelector('summary').textContent=g.category==='accessory'?g.name+' · 随身配饰，不参与保暖':
    `${g.name}　${categories[g.category]} · ${g.warmth} · ${g.warmthUnits??'自动保暖'}`;
  update();
};
$('items').onclick=e=>{
  if(!e.target.hasAttribute('data-delete'))return;
  items.splice(Number(e.target.closest('[data-i]').dataset.i),1);
  editList();update();
};
$('add').onclick=()=>{
  if(items.length>=100)return alert('测试衣柜最多 100 件');
  const g=catalog.find(g=>g.id===$('subtype').value);
  let i=1;
  while(items.some(item=>item.id===`${g.id}-${i}`)) i++;
  items.unshift({id:`${g.id}-${i}`,subtypeId:g.id,name:`${g.label} ${i}`,category:g.category,warmth:'适中',status:'ready'});
  editList(0);$('wardrobe').scrollTop=0;update();
};
$('none').onclick=()=>{items.forEach(g=>g.status='unavailable');editList();update();};
$('restore').onclick=()=>{items=standard();editList();update();};
$('edit').onclick=()=>{editList();$('wardrobe').showModal();};
$('close').onclick=()=>$('wardrobe').close();

function mode(batch) {
  scanning=batch;
  $('result').hidden=batch;$('scan').hidden=!batch;
  $('single').setAttribute('aria-pressed',!batch);$('batch').setAttribute('aria-pressed',batch);
  update();
}
$('single').onclick=()=>mode(false);
$('batch').onclick=()=>{mode(true);scan();};
$('run').onclick=()=>scan();
$('allBias').onchange=()=>scan();
$('onlyBad').onchange=renderRows;
function renderRows() {
  const filtered=rows.filter(r=>!$('onlyBad').checked||r.flag);
  $('csv').disabled=!rows.length||$('run').disabled;
  $('rows').innerHTML=filtered.map(r=>`<tr data-row="${r.index}"><td><button class="link">${r.temp}°C</button></td>
    <td>${biases[r.bias]}</td><td>${esc(r.look)}</td><td>${r.peak??'—'}</td>
    <td class="${r.flag?'bad':'good'}" title="${esc(r.flag)}">${r.flag?'复核':'通过'}</td></tr>`).join('');
}
$('rows').onclick=e=>{
  const tr=e.target.closest('tr');
  if(!tr)return;
  const r=rows[Number(tr.dataset.row)];
  settings.temp=r.temp;settings.bias=r.bias;syncControls();mode(false);window.scrollTo(0,0);
};
async function scan() {
  const token=++generation;
  const list=$('allBias').checked?Object.keys(biases):[settings.bias];
  const progress=$('progress');
  progress.max=temperatures.length*list.length;
  rows=[];$('run').disabled=true;renderRows();
  let count=0;
  for(const temp of temperatures) {
    for(const bias of list) {
      if(token!==generation)return;
      const row={temp,bias,index:rows.length};
      try {
        const {result,issues,notes}=evaluate({...settings,temp,bias});
        row.look=description(result);
        row.guidance=result.plan?.guidance.join('；')??'';
        row.carried=result.plan?names(result.plan.initialCarriedIds):'';
        if(result.plan) row.peak=result.plan.peakDiscomfort;
        row.flag=[...issues,...notes].join('；');
      } catch(e) {row.flag='执行异常';row.look=e.message;}
      if(row.flag)count++;
      rows.push(row);progress.value=rows.length;
      $('summary').textContent=`${rows.length} / ${progress.max} 组 · ${count} 需复核`;
      if(rows.length%4===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
  }
  if(token!==generation)return;
  $('run').disabled=false;renderRows();
}

function download(text,type,filename) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('csv').onclick=()=>{
  const data=[['室外温度°C','冷热倾向','行程','强度','出门穿着 / 原因','峰值不适度','检查','交通','出门携带','建议'],
    ...rows.map(r=>[r.temp,biases[r.bias],trips[settings.trip],activities[settings.activity],r.look,r.peak??'',r.flag||'通过',
      transports[settings.transport],r.carried??'',r.guidance??''])];
  const cell=x=>`"${(typeof x==='string'?x.replace(/^\s*[=+\-@]/,"'$&"):String(x)).replaceAll('"','""')}"`;
  download('\uFEFF'+data.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8','wearcast-scan.csv');
};
$('save').onclick=()=>{
  const {req,result,issues,notes}=evaluate(settings);
  download(JSON.stringify({format:'wearcast-lab-v1',revision,settings,items,req,result,issues,notes},null,2),
    'application/json','wearcast-case.json');
};
function parseCase(text) {
  const {format,settings:raw,items:list}=JSON.parse(text);
  const s={transport:'walk',mixedDuration:60,mixedMinutes:15,rainMm:0,...raw};
  const valid=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  if(format!=='wearcast-lab-v1'||!s||!Array.isArray(list)||list.length>100||
    !Object.keys(ranges).every(k=>valid(s[k],...ranges[k]))||!Number.isInteger(s.temp)||
    !Number.isInteger(s.mixedDuration)||!Number.isInteger(s.mixedMinutes)||s.mixedMinutes>s.mixedDuration||
    !Object.keys(fields).every(k=>typeof s[k]==='string'&&Object.hasOwn(fields[k],s[k]))||
    typeof s.snow!=='boolean'||!Array.isArray(s.blocked)||!s.blocked.every(k=>exclusions.some(g=>g.categoryId===k)))
    throw new Error('不是有效的 Wearcast 测试台样例');
  const clean=list.map(g=>{
    if(typeof g?.id!=='string'||!g.id.trim()||typeof g.name!=='string'||!g.name.trim()||g.name.length>48||
      !catalog.some(c=>c.id===g.subtypeId&&g.category===c.category&&usableType(c))||
      !thickness.includes(g.warmth)||!['ready','unavailable'].includes(g.status)||
      (g.liningId!==undefined&&!linings.some(l=>l.id===g.liningId))||
      (g.layerRole!==undefined&&!roles.some(r=>r.id===g.layerRole&&r.category===g.category))||
      !Object.keys(flags).every(k=>g[k]===undefined||typeof g[k]==='boolean')||
      !Object.entries(parameters).every(([k,[,max]])=>g[k]===undefined||valid(g[k],0,max)))
      throw new Error('样例中的衣物属性无效');
    const keys=['id','name','subtypeId','category','warmth','status','liningId','layerRole',...Object.keys(flags),...Object.keys(parameters)];
    return Object.fromEntries(keys.filter(k=>g[k]!==undefined).map(k=>[k,g[k]]));
  });
  if(new Set(clean.map(g=>g.id)).size!==clean.length)throw new Error('衣物编号重复');
  return {items:clean,settings:Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k]]))};
}
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try {
    if(file.size>1024*1024)throw new Error('文件超过 1 MB');
    const data=parseCase(await file.text());
    items=data.items;settings=data.settings;syncControls();mode(false);
  } catch(error) {showError(error);}
};
syncControls();update();
