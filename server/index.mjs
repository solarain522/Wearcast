import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { getPlace, listRegions, searchRegions, catalogMode, regionCount, publicCities } from './catalog.mjs';
import { adaptOpenMeteo, adaptAirQuality, InvalidUpstream } from './adapter.mjs';
import { handleVision, visionEnabled } from './garment-vision.mjs';
const PORT=Number(process.env.PORT||8787);
const TTL=30*60*1000;
const cache=new Map(),pending=new Map(),limits=new Map();
export function chinaDate(now=new Date()) {return new Date(now.getTime()+8*3600000).toISOString().slice(0,10);}
function addDays(date,days){const t=Date.parse(date+'T00:00:00Z')+days*86400000;return new Date(t).toISOString().slice(0,10);}
export function dateAllowed(date,today=chinaDate()) {
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z')))return false;
  if(new Date(Date.parse(date+'T00:00:00Z')).toISOString().slice(0,10)!==date)return false;
  const days=(Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;
  return days>=0 && days<=6;
}
function response(res,code,body,headers={}) {
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(body));
}
function err(res,requestId,code,status,message,retryable=false,headers={}) {
  return response(res,status,{schemaVersion:1,requestId,error:{code,message,retryable}},headers);
}
function limit(ip) {
  const now=Date.now();const prev=limits.get(ip)||{until:now+60000,count:0};
  if(now>=prev.until){prev.until=now+60000;prev.count=0;}
  prev.count++;limits.set(ip,prev);
  if(limits.size>10000) for(const [key,val] of limits) if(val.until<now)limits.delete(key);
  return prev.count<=30;
}
const HOURLY_FIELDS='temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,precipitation_probability,precipitation,rain,showers,snowfall,weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day';
const DAILY_FIELDS='weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,rain_sum,snowfall_sum,uv_index_max,sunshine_duration,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset';
const AIR_FIELDS='us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone';
function airQualityUrl(city) {
  const url=new URL(process.env.OPEN_METEO_AIR_UPSTREAM_URL||'https://air-quality-api.open-meteo.com/v1/air-quality');
  url.searchParams.set('latitude',String(city.lat));url.searchParams.set('longitude',String(city.lon));
  url.searchParams.set('hourly',AIR_FIELDS);url.searchParams.set('timezone','Asia/Shanghai');url.searchParams.set('forecast_days','7');
  return url.toString();
}
function upstreamUrl(city,startDate,endDate) {
  const url = new URL(process.env.OPEN_METEO_UPSTREAM_URL || 'https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude',String(city.lat));url.searchParams.set('longitude',String(city.lon));
  url.searchParams.set('hourly',HOURLY_FIELDS);url.searchParams.set('daily',DAILY_FIELDS);
  url.searchParams.set('timezone','Asia/Shanghai');
  url.searchParams.set('temperature_unit','celsius');url.searchParams.set('wind_speed_unit','ms');url.searchParams.set('precipitation_unit','mm');
  url.searchParams.set('start_date',startDate);url.searchParams.set('end_date',addDays(endDate,1));
  return url.toString();
}
function relayHeaders(configuredUrl) {
  const token=process.env.OPEN_METEO_RELAY_TOKEN;
  return configuredUrl&&token ? {'X-Wearcast-Token':token} : {};
}
async function fetchRange(city,startDate,endDate,cacheKind) {
  const cacheKey=city.id+'|'+startDate+'|'+endDate+'|'+cacheKind+'|open-meteo-v2';
  const saved=cache.get(cacheKey);
  if(saved && Date.now()-saved.storedAt<=TTL) return saved.weather;
  if(pending.has(cacheKey))return pending.get(cacheKey);
  const promise=(async()=>{
    let lastErr;
    for(let attempt=0;attempt<2;attempt++) {
      const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),5000);
      try {
        const r = await fetch(upstreamUrl(city,startDate,endDate), {
          signal: controller.signal,
          headers: relayHeaders(process.env.OPEN_METEO_UPSTREAM_URL), redirect:'error'
        });
        if(!r.ok)throw new Error('upstream http '+r.status);
        const weather=adaptOpenMeteo(await r.json(),city.id,new Date().toISOString(),startDate,endDate);
        cache.set(cacheKey,{weather,storedAt:Date.now()});
        return weather;
      } catch (e) {
        lastErr=e;
        console.error('[Open-Meteo Error]',{cityId:city.id,startDate,endDate,attempt:attempt+1,message:e instanceof Error?e.message:String(e),cause:e?.cause?.message??null,causeCode:e?.cause?.code??null});
        if(e instanceof InvalidUpstream)break;
      } finally {clearTimeout(timeout);}
    }
    if(saved && Date.now()-Date.parse(saved.weather.fetchedAt)<=180*60000)return saved.weather;
    throw lastErr;
  })();
  pending.set(cacheKey,promise);
  try{return await promise;}finally{pending.delete(cacheKey);}
}
async function fetchWeather(city,date){return fetchRange(city,date,date,'day');}
async function fetchForecast(city){const start=chinaDate();return fetchRange(city,start,addDays(start,6),'forecast7');}
async function fetchAirQuality(city) {
  const cacheKey=city.id+'|'+chinaDate()+'|air-quality-v1';const saved=cache.get(cacheKey);
  if(saved&&Date.now()-saved.storedAt<=TTL)return saved.weather;
  if(pending.has(cacheKey))return pending.get(cacheKey);
  const promise=(async()=>{
    let lastErr;
    for(let attempt=0;attempt<2;attempt++){
      const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),5000);
      try{
        const r=await fetch(airQualityUrl(city),{signal:controller.signal,headers:relayHeaders(process.env.OPEN_METEO_AIR_UPSTREAM_URL),redirect:'error'});if(!r.ok)throw new Error('upstream http '+r.status);
        const data=adaptAirQuality(await r.json(),city.id,new Date().toISOString());cache.set(cacheKey,{weather:data,storedAt:Date.now()});return data;
      }catch(e){lastErr=e;if(e instanceof InvalidUpstream)break;}finally{clearTimeout(timeout);}
    }
    if(saved&&Date.now()-Date.parse(saved.weather.fetchedAt)<=180*60000)return saved.weather;throw lastErr;
  })();
  pending.set(cacheKey,promise);try{return await promise;}finally{pending.delete(cacheKey);}
}
export function createServer() {
  return http.createServer(async(req,res)=>{
    const id='req-'+randomUUID();const path=new URL(req.url||'/', 'http://local');
    const now=Date.now();const ip=req.socket.remoteAddress||'unknown';
    res.setHeader('X-Request-Id',id);
    if(!limit(ip))return err(res,id,'RATE_LIMITED',429,'请求过于频繁，请稍后重试',true,{'Retry-After':'60'});
    if(path.pathname==='/v1/garment-vision' && req.method==='POST') {
      return handleVision(req,res,id,response,err,ip);
    }
    if(req.method!=='GET')return err(res,id,'INVALID_ARGUMENT',400,'该接口不支持此请求方法');
    if(path.pathname==='/v1/garment-vision/status') {
      return response(res,200,{schemaVersion:1,enabled:visionEnabled()});
    }
    if(path.pathname==='/health')return response(res,200,{status:'ok',schemaVersion:1,serviceVersion:'stage5.1'});
    if(path.pathname==='/v1/cities') {
      const q=path.searchParams.get('q')||'';if(q.length>50)return err(res,id,'INVALID_ARGUMENT',400,'城市搜索长度超出限制');
      return response(res,200,{schemaVersion:1,items:publicCities(q)});
    }
    if(path.pathname==='/v1/regions') {
      const parentId=path.searchParams.get('parentId')||'';if(parentId && !/^\d{6}$/.test(parentId))return err(res,id,'INVALID_ARGUMENT',400,'无效地区编码');
      return response(res,200,{schemaVersion:1,catalogMode,regionCount,items:listRegions(parentId)});
    }
    if(path.pathname==='/v1/regions/search') {
      const q=(path.searchParams.get('q')||'').trim();if(q.length<1||q.length>40)return err(res,id,'INVALID_ARGUMENT',400,'请输入 1—40 字符的地区名称');
      return response(res,200,{schemaVersion:1,catalogMode,regionCount,items:searchRegions(q)});
    }
    if(path.pathname==='/v1/weather') {
      const city=getPlace(path.searchParams.get('cityId'));if(!city)return err(res,id,'CITY_NOT_SUPPORTED',404,'暂不支持该城市');
      const date=path.searchParams.get('date')||'';if(!/^\d{4}-\d\d-\d\d$/.test(date))return err(res,id,'INVALID_ARGUMENT',400,'日期格式应为 YYYY-MM-DD');
      if(!dateAllowed(date))return err(res,id,'DATE_OUT_OF_RANGE',422,'日期超出当前支持的预报范围');
      try{return response(res,200,{schemaVersion:1,requestId:id,weather:await fetchWeather(city,date)});}catch(e){
        const timeout=e?.name==='AbortError';const bad=e instanceof InvalidUpstream;console.warn(JSON.stringify({requestId:id,elapsedMs:Date.now()-now,status:bad?502:timeout?504:503}));
        return err(res,id,bad?'UPSTREAM_INVALID':timeout?'WEATHER_TIMEOUT':'WEATHER_UNAVAILABLE',bad?502:timeout?504:503,'暂时无法获取天气，请稍后重试',true);
      }
    }
    if(path.pathname==='/v1/forecast') {
      const city=getPlace(path.searchParams.get('cityId'));if(!city)return err(res,id,'CITY_NOT_SUPPORTED',404,'暂不支持该城市');
      try{return response(res,200,{schemaVersion:1,requestId:id,forecast:await fetchForecast(city)});}catch(e){
        const timeout=e?.name==='AbortError';const bad=e instanceof InvalidUpstream;console.warn(JSON.stringify({requestId:id,elapsedMs:Date.now()-now,status:bad?502:timeout?504:503}));
        return err(res,id,bad?'UPSTREAM_INVALID':timeout?'WEATHER_TIMEOUT':'WEATHER_UNAVAILABLE',bad?502:timeout?504:503,'暂时无法获取未来天气，请稍后重试',true);
      }
    }
    if(path.pathname==='/v1/air-quality') {
      const city=getPlace(path.searchParams.get('cityId'));if(!city)return err(res,id,'CITY_NOT_SUPPORTED',404,'暂不支持该城市');
      try{return response(res,200,{schemaVersion:1,requestId:id,airQuality:await fetchAirQuality(city)});}catch(e){
        const timeout=e?.name==='AbortError';const bad=e instanceof InvalidUpstream;
        return err(res,id,bad?'UPSTREAM_INVALID':timeout?'WEATHER_TIMEOUT':'AIR_QUALITY_UNAVAILABLE',bad?502:timeout?504:503,'暂时无法获取空气质量，请稍后重试',true);
      }
    }
    return err(res,id,'INVALID_ARGUMENT',400,'未知接口');
  });
}
if(process.argv[1] && import.meta.url===new URL('file://'+process.argv[1]).href) {
  createServer().listen(PORT,'0.0.0.0',()=>console.log('Wearcast weather API listening on '+PORT));
}
