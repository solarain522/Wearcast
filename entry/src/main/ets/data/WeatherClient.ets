import { validateWeather, isISOOffset, toChinaDate } from '../domain/validation';
import { http } from '@kit.NetworkKit';
import { WeatherEnvelope, DailyWeather, HourlyWeather, AirQualityEnvelope } from '../domain/models';
// Set the real HTTPS deployment URL before a live build; localhost on-device is NOT the developer machine.
export const API_BASE_URL:string='https://wearcast-weather.onrender.com';
interface WeatherResult { schemaVersion:number; requestId:string; weather:WeatherEnvelope }
interface ForecastResult { schemaVersion:number; requestId:string; forecast:WeatherEnvelope }
interface AirQualityResult { schemaVersion:number; requestId:string; airQuality:AirQualityEnvelope }
interface ApiErrorDetail { code?:string; message?:string }
interface ApiFailure { error?:ApiErrorDetail }
class HttpFailure extends Error {
  status:number;
  apiCode:string;
  constructor(status:number,body:string) {
    let code='',detail='';
    try {
      const parsed=JSON.parse(body) as ApiFailure;
      code=parsed?.error?.code||'';
      detail=parsed?.error?.message||'';
    } catch(_e) {}
    super('HTTP '+status+(detail?' · '+detail:''));
    this.status=status;
    this.apiCode=code;
  }
}

function addDays(date:string,days:number):string {
  return new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
}
function metric(value:number|null|undefined,field:string,missing:Set<string>,min:number=-Infinity,max:number=Infinity):number|null {
  if(value===undefined||value===null) {
    missing.add(value===undefined?'absent:'+field:field);
    return null;
  }
  if(!Number.isFinite(value)||value<min||value>max)throw new Error('天气指标无效 · '+field);
  return value;
}
function completeSum(values:(number|null|undefined)[]):number|null {
  if(values.length!==24)return null;
  let total=0;
  for(const value of values) {
    if(value===null||value===undefined)return null;
    total+=value;
  }
  return total;
}
export class WeatherClient {
  private async request(path:string):Promise<string> {
    if(API_BASE_URL.includes('YOUR-HTTPS-SERVER'))throw new Error('尚未配置 HTTPS 天气代理地址');
    const req=http.createHttp();
    try {
      const response=await req.request(API_BASE_URL+path,{
        method:http.RequestMethod.GET,expectDataType:http.HttpDataType.STRING,connectTimeout:15000,readTimeout:75000
      });
      if (response.responseCode !== 200) {
        throw new HttpFailure(response.responseCode,String(response.result));
      }
      return String(response.result);
    } finally {req.destroy();}
  }
  private deriveDay(date:string,hours:HourlyWeather[]):DailyWeather {
    let min:number|null=null,max:number|null=null,appMin:number|null=null,appMax:number|null=null,maxProb:number|null=null;
    let maxUv:number|null=null,maxWind:number|null=null,maxGust:number|null=null;
    for(let i=0;i<hours.length;i++){
      const h=hours[i];
      if(h.temperatureC!==null){min=min===null?h.temperatureC:Math.min(min,h.temperatureC);max=max===null?h.temperatureC:Math.max(max,h.temperatureC);}
      if(h.apparentTemperatureC!==undefined&&h.apparentTemperatureC!==null){appMin=appMin===null?h.apparentTemperatureC:Math.min(appMin,h.apparentTemperatureC);appMax=appMax===null?h.apparentTemperatureC:Math.max(appMax,h.apparentTemperatureC);}
      if(h.precipitationProbability!==null)maxProb=maxProb===null?h.precipitationProbability:Math.max(maxProb,h.precipitationProbability);
      if(h.uvIndex!==undefined&&h.uvIndex!==null)maxUv=maxUv===null?h.uvIndex:Math.max(maxUv,h.uvIndex);
      if(h.windSpeedMs!==null)maxWind=maxWind===null?h.windSpeedMs:Math.max(maxWind,h.windSpeedMs);
      if(h.windGustMs!==undefined&&h.windGustMs!==null)maxGust=maxGust===null?h.windGustMs:Math.max(maxGust,h.windGustMs);
    }
    return {date,weatherCode:null,temperatureMaxC:max,temperatureMinC:min,apparentMaxC:appMax,apparentMinC:appMin,
      precipitationProbabilityMax:maxProb,precipitationSumMm:completeSum(hours.map(h=>h.precipitationMm)),
      rainSumMm:completeSum(hours.map(h=>h.rainMm)),snowfallSumCm:completeSum(hours.map(h=>h.snowfallCm)),
      windSpeedMaxMs:maxWind,windGustMaxMs:maxGust,uvIndexMax:maxUv,sunshineDurationSec:null,sunrise:null,sunset:null};
  }
  private weather(data:WeatherEnvelope,cityId:string,start:string,count:number):WeatherEnvelope {
    if(!validateWeather(data)||data.cityId!==cityId||data.sourceMode!=='live'||typeof data.source!=='string'||
      !isISOOffset(data.coverageStart)||!isISOOffset(data.coverageEnd)||
      !Array.isArray(data.missingFields)||!data.missingFields.every(f=>typeof f==='string'))throw new Error('天气响应不符合契约');
    const last=addDays(start,count-1);
    const missing=new Set<string>(data.missingFields);
    if(Date.parse(data.coverageStart)>Date.parse(data.hourly[0].time)||
      Date.parse(data.coverageEnd)<Date.parse(data.hourly[data.hourly.length-1].time)+3600000)throw new Error('天气覆盖范围无效');
    for(const h of data.hourly) {
      const date=toChinaDate(h.time);
      if(date<start||date>last||date!==h.time.slice(0,10)||!h.time.endsWith('+08:00')||Date.parse(h.time)%3600000!==0)throw new Error('逐小时天气日期无效');
      metric(h.temperatureC,'temperatureC',missing);
      metric(h.windSpeedMs,'windSpeedMs',missing);
      metric(h.precipitationProbability,'precipitationProbability',missing);
      metric(h.precipitationMm,'precipitationMm',missing);
      metric(h.apparentTemperatureC,'apparentTemperatureC',missing);
      metric(h.relativeHumidityPct,'relativeHumidityPct',missing);
      metric(h.dewPointC,'dewPointC',missing);
      metric(h.windGustMs,'windGustMs',missing);
      metric(h.windDirectionDeg,'windDirectionDeg',missing);
      metric(h.rainMm,'rainMm',missing);
      metric(h.showersMm,'showersMm',missing);
      metric(h.snowfallCm,'snowfallCm',missing);
      metric(h.weatherCode,'weatherCode',missing,0,99);
      metric(h.cloudCoverPct,'cloudCoverPct',missing);
      metric(h.visibilityM,'visibilityM',missing);
      metric(h.uvIndex,'uvIndex',missing);
      if(h.isDay===undefined||h.isDay===null)missing.add(h.isDay===undefined?'absent:isDay':'isDay');
      else if(typeof h.isDay!=='boolean')throw new Error('昼夜标记无效');
    }
    if(data.daily!==undefined&&!Array.isArray(data.daily))throw new Error('日预报格式无效');
    const days=data.daily||[];
    const dates=new Set<string>();
    for(const d of days) {
      if(!d||typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||d.date<start||d.date>last||
        dates.has(d.date)||!data.hourly.some(h=>h.time.slice(0,10)===d.date))throw new Error('日预报日期无效');
      dates.add(d.date);
      d.weatherCode=metric(d.weatherCode,'daily.weatherCode',missing,0,99);
      d.temperatureMaxC=metric(d.temperatureMaxC,'daily.temperatureMaxC',missing);
      d.temperatureMinC=metric(d.temperatureMinC,'daily.temperatureMinC',missing);
      d.apparentMaxC=metric(d.apparentMaxC,'daily.apparentMaxC',missing);
      d.apparentMinC=metric(d.apparentMinC,'daily.apparentMinC',missing);
      d.precipitationProbabilityMax=metric(d.precipitationProbabilityMax,'daily.precipitationProbabilityMax',missing,0,1);
      d.precipitationSumMm=metric(d.precipitationSumMm,'daily.precipitationSumMm',missing,0);
      d.rainSumMm=metric(d.rainSumMm,'daily.rainSumMm',missing,0);
      d.snowfallSumCm=metric(d.snowfallSumCm,'daily.snowfallSumCm',missing,0);
      d.windSpeedMaxMs=metric(d.windSpeedMaxMs,'daily.windSpeedMaxMs',missing,0);
      d.windGustMaxMs=metric(d.windGustMaxMs,'daily.windGustMaxMs',missing,0);
      d.uvIndexMax=metric(d.uvIndexMax,'daily.uvIndexMax',missing,0);
      d.sunshineDurationSec=metric(d.sunshineDurationSec,'daily.sunshineDurationSec',missing,0,86400);
      if(d.sunrise&&!isISOOffset(d.sunrise)||d.sunset&&!isISOOffset(d.sunset))throw new Error('日出日落时间无效');
      if(!d.sunrise)missing.add(d.sunrise===undefined?'absent:daily.sunrise':'daily.sunrise');
      if(!d.sunset)missing.add(d.sunset===undefined?'absent:daily.sunset':'daily.sunset');
    }
    for(let i=0;i<count;i++) {
      const date=addDays(start,i);
      const hours=data.hourly.filter(h=>h.time.slice(0,10)===date);
      if(hours.length!==24)missing.add('hourly:'+date);
      if(!hours.length)missing.add('date:'+date);
      else if(!dates.has(date)) {
        missing.add('absent:daily');
        days.push(this.deriveDay(date,hours));
      }
    }
    data.daily=days.sort((a,b)=>a.date.localeCompare(b.date));
    data.missingFields=Array.from(missing);
    return data;
  }
  async read(cityId:string,date:string):Promise<WeatherEnvelope> {
    const raw=await this.request('/v1/weather?cityId='+encodeURIComponent(cityId)+'&date='+date);
    const parsed=JSON.parse(raw) as WeatherResult;
    if(parsed?.schemaVersion!==1)throw new Error('天气响应版本无效');
    return this.weather(parsed.weather,cityId,date,1);
  }
  private async fallbackForecast(cityId:string,start:string):Promise<WeatherEnvelope> {
    const requests:Promise<WeatherEnvelope|null>[]=[];
    let firstError='';
    for(let i=0;i<7;i++) {
      requests.push(this.read(cityId,addDays(start,i)).catch((e:Error)=>{
        if(!firstError)firstError=e.message;
        return null;
      }));
    }
    const results=await Promise.all(requests);
    const hourly:HourlyWeather[]=[],daily:DailyWeather[]=[];
    const missing=new Set<string>();
    let oldest:WeatherEnvelope|null=null;
    for(let i=0;i<results.length;i++) {
      const day=results[i];
      if(!day) {missing.add('date:'+addDays(start,i));continue;}
      if(!oldest||Date.parse(day.fetchedAt)<Date.parse(oldest.fetchedAt))oldest=day;
      day.missingFields.forEach(field=>{missing.add(field);});
      day.hourly.forEach(h=>{hourly.push(h);});
      if(day.daily)day.daily.forEach(d=>{daily.push(d);});
    }
    if(!oldest)throw new Error('7 天预报均未取得 · '+firstError);
    return {cityId,timeZone:'Asia/Shanghai',source:oldest.source+' · 逐日兼容预报',sourceMode:'live',issuedAt:null,fetchedAt:oldest.fetchedAt,
      coverageStart:hourly[0].time,coverageEnd:new Date(Date.parse(hourly[hourly.length-1].time)+3600000).toISOString(),hourly,daily,missingFields:Array.from(missing)};
  }
  async readForecast(cityId:string,startDate:string):Promise<WeatherEnvelope> {
    let raw:string;
    try {
      raw=await this.request('/v1/forecast?cityId='+encodeURIComponent(cityId));
    } catch(e) {
      if(e instanceof HttpFailure&&(e.status===404||e.status===400)&&(!e.apiCode||e.apiCode==='INVALID_ARGUMENT'||e.apiCode==='NOT_FOUND')) {
        return this.fallbackForecast(cityId,startDate);
      }
      if(e instanceof Error)throw e;
      throw new Error(String(e));
    }
    const parsed=JSON.parse(raw) as ForecastResult;
    if(parsed?.schemaVersion!==1)throw new Error('未来天气响应版本无效');
    return this.weather(parsed.forecast,cityId,startDate,7);
  }
  async readAirQuality(cityId:string):Promise<AirQualityEnvelope> {
    const raw=await this.request('/v1/air-quality?cityId='+encodeURIComponent(cityId));
    const parsed=JSON.parse(raw) as AirQualityResult;
    const air=parsed?.airQuality;
    if(parsed?.schemaVersion!==1||!air||air.cityId!==cityId||air.sourceMode!=='live'||air.timeZone!=='Asia/Shanghai'||
      !isISOOffset(air.fetchedAt)||!Array.isArray(air.hourly)||!air.hourly.length)throw new Error('空气质量响应不符合契约');
    const missing=new Set<string>();
    let previous=-Infinity;
    for(const h of air.hourly) {
      if(!h||!isISOOffset(h.time)||!h.time.endsWith('+08:00')||Date.parse(h.time)%3600000!==0||Date.parse(h.time)<=previous)throw new Error('空气质量时间无效');
      previous=Date.parse(h.time);
      h.usAqi=metric(h.usAqi,'usAqi',missing,0);
      h.pm25=metric(h.pm25,'pm25',missing,0);
      h.pm10=metric(h.pm10,'pm10',missing,0);
      h.nitrogenDioxide=metric(h.nitrogenDioxide,'nitrogenDioxide',missing,0);
      h.ozone=metric(h.ozone,'ozone',missing,0);
    }
    air.missingFields=Array.from(missing);
    return air;
  }
}
