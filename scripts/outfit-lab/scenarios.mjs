// Shared deterministic inputs for the offline lab and the command-line suite.
// IDs deliberately differ from labels, as in WardrobeStore.
export const date='2026-10-29';
export const stamp=clock=>`${date}T${clock}:00+08:00`;
export const temperatures=Array.from({length:61},(_,i)=>i-20);
export const biases={neutral:'适中',coldSensitive:'怕冷',heatSensitive:'怕热'};
export const activities={sedentary:'静坐',light:'轻度',moderate:'中等'};
export const defaults={temp:0,wind:2,gust:3,humidity:55,rain:0,rainMm:0,snow:false,uv:2,
  transport:'walk',mixedDuration:60,mixedMinutes:15,
  bias:'neutral',activity:'light',carry:'normal',trip:'commute',climate:'neutral',blocked:[]};
export const trips={commute:'室外通勤',office:'通勤 → 办公 → 返程',indoor:'室内办公',mixed:'室内外混合',none:'无活动'};
export const standard=[
  ['tshirt','短袖 T 恤','薄款'],['long_tee','长袖 T 恤'],['thermal_top','保暖内衣'],
  ['sweater','毛衣'],['hoodie','连帽卫衣'],['windbreaker','轻薄防风衣','薄款'],
  ['light_down_jacket','轻薄羽绒服'],['down_jacket','厚羽绒服','厚款'],
  ['shorts','短裤','薄款'],['jeans','牛仔裤'],['thermal_leggings','秋裤'],
  ['padded_pants','厚棉裤','厚款'],['sneakers','运动鞋'],['winter_boots','保暖靴','厚款'],['sandals','凉鞋','薄款']
];
export function wardrobe(catalog) {
  return standard.map(([id,name,warmth='适中'])=>({
    id,name,warmth,category:catalog.find(g=>g.id===id).category,subtypeId:id,status:'ready'
  }));
}
export function scenario(changes={}) {
  const s={...defaults,...changes};
  const now=new Date(stamp('07:00')).toISOString(),cityId='cn-hangzhou',timeZone='Asia/Shanghai';
  const hourly=Array.from({length:24},(_,hour)=>({
    time:stamp(`${String(hour).padStart(2,'0')}:00`),temperatureC:s.temp,
    relativeHumidityPct:s.humidity,windSpeedMs:s.wind,windGustMs:Math.max(s.wind,s.gust),
    precipitationProbability:s.rain/100,precipitationMm:s.rainMm+(s.snow?1:0),rainMm:s.rainMm,
    snowfallCm:s.snow?1:0,weatherCode:s.snow?73:3,uvIndex:s.uv,isDay:hour>=6&&hour<18,cloudCoverPct:80
  }));
  const out={id:'am',label:'早间通勤',start:stamp('08:00'),end:stamp('09:00'),environment:'outdoor',
    activity:s.activity,outdoorMinutes:60,transport:s.transport,dressCode:'casual',indoorClimate:'unknown'};
  const inside={...out,id:'work',label:'室内办公',start:out.end,end:stamp('17:00'),environment:'indoor',
    activity:s.trip==='indoor'?s.activity:'sedentary',outdoorMinutes:0,transport:'none',indoorClimate:s.climate};
  const segments={
    commute:[out],office:[out,inside,{...out,id:'pm',label:'傍晚返程',start:inside.end,end:stamp('18:00')}],
    mixed:[{...out,environment:'mixed',outdoorMinutes:s.mixedMinutes,indoorClimate:s.climate,label:'混合活动',
      end:stamp(`${String(8+Math.floor(s.mixedDuration/60)).padStart(2,'0')}:${String(s.mixedDuration%60).padStart(2,'0')}`)}],
    indoor:[inside],none:[]
  }[s.trip];
  return {schemaVersion:1,inputRevision:1,context:{targetDate:date,now,timeZone,cityId},
    profile:{schemaVersion:1,revision:1,cityId,thermalPreference:s.bias,carryPreference:s.carry,excludedCategories:[...s.blocked]},
    itinerary:{mode:segments.length?'personalized':'general',segments},
    today:{excludedCategories:[],goal:s.carry==='minimal'?'lightCarry':'comfort'},
    weather:{cityId,timeZone,source:'离线模拟',sourceMode:'demo',issuedAt:null,fetchedAt:now,
      coverageStart:hourly[0].time,coverageEnd:'2026-10-29T16:00:00.000Z',hourly,missingFields:[]},sceneAdjustments:[]};
}

// Product-review prompts, NOT physical safety limits or assertions about comfort.
export function review(plan,values,items) {
  const notes=[];
  if(!plan) return ['无完整方案'];
  const wet=plan.warnings?.find(message=>message.startsWith('有雨雪风险'));
  if(wet) notes.push(wet);
  if(plan.peakDiscomfort>=2.5&&(!wet||plan.timeline.some(s=>s.comfort.discomfort-s.comfort.protectionPenalty>=2.5)))
    notes.push('峰值不适度较高');
  if(values.temp<=-10 && values.trip!=='indoor' && plan.timeline.some(s=>
    items.some(g=>g.subtypeId==='light_down_jacket'&&s.wornIds.includes(g.id)))) {
    notes.push('严寒时选用了轻薄羽绒服，请结合内搭和活动强度复核');
  }
  return notes;
}

// Independent checks on the returned itinerary, not an alternative recommendation engine.
export function audit(plan,request) {
  if(!plan) return [];
  const issues=new Set();
  const check=(ok,message)=>{if(!ok) issues.add(message);};
  const same=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(id=>b.includes(id));
  const garments=new Map(request.garments.map(g=>[g.id,g]));
  const umbrella=request.umbrella;
  if(umbrella&&!request.excludeUmbrella) garments.set(umbrella.id,{...umbrella,status:'ready'});
  const kit=plan.wardrobeItemIds;
  check(plan.timeline.length===request.scenes.length && plan.timeline.length>0,'时间线不完整');
  check(kit.every(id=>garments.get(id)?.status==='ready'&&!request.excludedIds?.includes(id)),'出现不可用或已排除的单品');
  let actions=0,peakLoad=0;
  for(const [i,step] of plan.timeline.entries()) {
    const scene=request.scenes[i],prev=plan.timeline[i-1]?.wornIds??step.wornIds;
    const worn=step.wornIds.map(id=>garments.get(id)).filter(Boolean);
    const put=step.wornIds.filter(id=>!prev.includes(id)),take=prev.filter(id=>!step.wornIds.includes(id));
    actions+=put.length+take.length;
    check(step.sceneId===scene?.id&&step.startTime===scene?.start&&step.endTime===scene?.end,'时段与请求不符');
    if(!i) check(same(step.wornIds,plan.initialWornIds)&&same(step.carriedIds,plan.initialCarriedIds),'出门清单不符');
    check(same([...step.wornIds,...step.carriedIds],kit),'衣物重复、丢失或凭空出现');
    check(same(put,step.putOnIds)&&same(take,step.takeOffIds),'穿脱动作与清单不符');
    const conditional=step.comfort.mixed?.removeIndoorsIds??[];
    check(conditional.every(id=>step.wornIds.includes(id)&&garments.get(id)?.changePrivacy==='easy'),'室内建议移除了不可公开穿脱的衣物');
    check(!umbrella||!step.wornIds.includes(umbrella.id),'雨伞不得作为穿着层');
    const load=[...step.carriedIds,...conditional].reduce((n,id)=>n+garments.get(id)?.carryUnits,0);
    peakLoad=Math.max(peakLoad,load);
    check(load<=request.preference.carryCapacityUnits+1e-9,'超出携带容量');
    check([...put,...take].every(id=>scene?.changeOpportunity!=='none'&&garments.get(id)?.changePrivacy!=='fixed'&&
      (scene?.changeOpportunity!=='public'||garments.get(id)?.changePrivacy==='easy')),'在不允许的场合换衣');
    check(worn.some(g=>g.zone==='upper'&&!g.isOuter)&&worn.some(g=>g.role==='lowerOuter'||g.role==='lowerShell')&&
      worn.filter(g=>g.zone==='feet').length===1,'外套单穿或缺少必要衣物');
    check(new Set(worn.map(g=>g.role)).size===worn.length,'同层重复叠穿');
    if(scene?.environment==='outdoor' && scene.temperatureC!==null && scene.temperatureC<=12) {
      check(worn.some(g=>g.zone==='lower'&&g.role!=='lowerBase'&&(g.legCoverage??1)>=0.7),'低温下装覆盖不足');
      check(worn.some(g=>g.zone==='feet'&&(g.footCoverage??1)>=0.6),'低温鞋履覆盖不足');
    }
    const c=step.comfort;
    check(Number.isFinite(c.discomfort)&&c.discomfort>=0,'不适度无效');
    for(const region of ['torso','arms','legs','feet']) {
      check(!(c.regionalWarmthBalance[region]<0&&c.regionalDiscomfort[region]>=3.5),`严重受冷：${region}`);
    }
  }
  check(actions===plan.totalActions,'总动作数不符');
  check(Math.abs(peakLoad-plan.peakCarryUnits)<1e-8,'峰值携带量不符');
  check(Math.max(...plan.timeline.map(t=>t.comfort.discomfort))===plan.peakDiscomfort,'峰值不符');
  return [...issues];
}
