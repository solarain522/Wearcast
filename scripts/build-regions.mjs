/**
 * Import a pinned administrative-region data snapshot with center coordinates.
 * Usage:
 *   node scripts/build-regions.mjs ./info.json
 *   node scripts/build-regions.mjs --download
 * Source: https://github.com/zhChuXiao/ChinaGeoJson (MIT repository; underlying map data reuse terms require review).
 * The build intentionally fails on small/malformed data instead of claiming nationwide coverage.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const url='https://raw.githubusercontent.com/zhChuXiao/ChinaGeoJson/master/info.json';
const destination=fileURLToPath(new URL('../server/regions.json',import.meta.url));
const input=process.argv[2];
if(!input)throw new Error('用法: node scripts/build-regions.mjs ./info.json 或 --download');
const root=input==='--download'?await (async()=>{
  const r=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw new Error('下载区划数据失败 HTTP '+r.status+'。可以浏览器手动下载 info.json。');
  return await r.json();
})():JSON.parse(await readFile(input,'utf8'));
const extracted = new Map();
function validCode(code) {return /^\d{6}$/.test(code) && code !== '100000';}
function idOf(x,fallback='') {
  const v=x.adcode??x.code??x.id??fallback;
  const s=String(v??'');return validCode(s)?s:'';
}
function parentOf(x) {
  const p=x.parent?.adcode??x.parent?.code??x.parent??x.parentCode??x.parentId??'';
  const id=String(p||'');return /^\d{6}$/.test(id)?id:'';
}
function coordinate(x) {
  const value=x.center??x.centroid??x.location??null;
  const coord=Array.isArray(value)?value:(typeof value==='string'&&value.includes(',')?value.split(','):null);
  if(coord?.length>=2) {
    const lon=Number(coord[0]),lat=Number(coord[1]);
    if(Number.isFinite(lon)&&Number.isFinite(lat)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180)return {lat,lon};
  }
  if(Number.isFinite(Number(x.latitude??x.lat))&&Number.isFinite(Number(x.longitude??x.lon??x.lng))) {
    const lat=Number(x.latitude??x.lat),lon=Number(x.longitude??x.lon??x.lng);
    if(Math.abs(lat)<=90&&Math.abs(lon)<=180)return {lat,lon};
  }
  return null;
}
const visited=new WeakSet();
function visit(raw,parentHint='',keyHint='') {
  if(raw===null||typeof raw!=='object')return;
  if(visited.has(raw))return;visited.add(raw);
  if(Array.isArray(raw)){for(const r of raw)visit(r,parentHint);return;}
  const id=idOf(raw,keyHint);
  const name=String(raw.name??raw.label??raw.fullname??'').trim();
  let parent=parentOf(raw)||parentHint;
  if(id&&name){
    const previous=extracted.get(id);
    extracted.set(id,{id,name,parentId:parent,coordinates:coordinate(raw)||previous?.coordinates||null});
  }
  const childParent=id||parentHint;
  for(const [key,value] of Object.entries(raw)) {
    if(!value||typeof value!=='object'||key==='parent'||key==='geometry')continue;
    if(Array.isArray(value))visit(value,childParent);
    else if(!('adcode' in value)&&!('code' in value)&&!('name' in value)) {
      // Indexed by administrative code or a nested wrapper.
      for(const [k,v] of Object.entries(value))if(v&&typeof v==='object')visit(v,childParent,k);
    }else visit(value,childParent,key);
  }
}
visit(root);
// Include top-level dictionary entries whose keys carry the code.
if(!Array.isArray(root))for(const [key,item] of Object.entries(root))if(item&&typeof item==='object')visit(item,'',key);
const codes=new Map([...extracted.values()].map(x=>[x.id,x]));
function level(id){if(id.endsWith('0000'))return 'province';if(id.endsWith('00'))return 'city';return 'county';}
function inferredParent(id){return id.endsWith('0000')?'':id.endsWith('00')?id.slice(0,2)+'0000':id.slice(0,4)+'00';}
// Synthesize city-like grouping for province-administered county codes.
for(const item of [...codes.values()]){
  if(level(item.id)!=='county')continue;
  const parent= codes.has(item.parentId)?item.parentId:inferredParent(item.id);
  if(!codes.has(parent) && codes.has(item.id.slice(0,2)+'0000')) {
    const prov=codes.get(item.id.slice(0,2)+'0000');
    codes.set(parent,{id:parent,name:'省直辖县级行政区划',parentId:prov.id,coordinates:prov.coordinates});
  }
}
function getParent(item){
  if(item.parentId&&codes.has(item.parentId)&&item.parentId!==item.id)return item.parentId;
  const fallback=inferredParent(item.id);
  if(codes.has(fallback)&&fallback!==item.id)return fallback;
  const province=item.id.slice(0,2)+'0000';
  if(codes.has(province)&&item.id!==province)return province;
  return '';
}
function ancestors(item){
  let parent=getParent(item),province='',city='',depth=0,coords=item.coordinates;
  while(parent&&depth++<4){
    const x=codes.get(parent);if(!x)break;
    if(!coords)coords=x.coordinates;
    if(level(x.id)==='province')province=x.name;
    if(level(x.id)==='city')city=x.name;
    parent=getParent(x);
  }
  if(level(item.id)==='province')province=item.name;
  if(level(item.id)==='city')city=item.name;
  return {province,city,coords};
}
const records=[];
for(const item of codes.values()){
  const {province,city,coords}=ancestors(item);
  if(!coords||!province)continue;
  records.push({id:item.id,name:item.name,level:level(item.id),parentId:getParent(item),
    province,city, label:[province,city,item.name].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · '),
    lat:coords.lat,lon:coords.lon,coordinateFallback:!item.coordinates});
}
records.sort((a,b)=>a.id.localeCompare(b.id));
const nProvince=records.filter(x=>x.level==='province').length;
const nCounty=records.filter(x=>x.level==='county').length;
if(nProvince<30||nCounty<2000)throw new Error(`未通过全量性校验（省 ${nProvince}、区县 ${nCounty}）。检查 info.json 是否为完整行政区划数据及字段格式。`);
await writeFile(destination,JSON.stringify(records),'utf8');
console.log(`生成 ${destination}: 共 ${records.length} 个地区，省级 ${nProvince}，县级 ${nCounty}。`);
