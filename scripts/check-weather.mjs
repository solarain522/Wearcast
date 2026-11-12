// Run against a deployed proxy. An optional third argument saves the four JSON responses.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [base='https://wearcast-weather.onrender.com',city='cn-xian',outputDir]=process.argv.slice(2);
const date=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const param='cityId='+encodeURIComponent(city);
const endpoints=[
  ['health','/health'],['weather','/v1/weather?'+param+'&date='+date],
  ['forecast','/v1/forecast?'+param],['airQuality','/v1/air-quality?'+param]
];
const fields={
  weather:['precipitationProbability','precipitationMm','windGustMs','relativeHumidityPct','uvIndex','snowfallCm'],
  airQuality:['usAqi','pm25','pm10','nitrogenDioxide','ozone']
};
if(outputDir)await mkdir(outputDir,{recursive:true});
await Promise.all(endpoints.map(async ([name,path])=>{
  try {
    const response=await fetch(new URL(path,base),{signal:AbortSignal.timeout(75000)});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const body=await response.json();
    if(outputDir)await writeFile(join(outputDir,name+'.json'),JSON.stringify(body,null,2)+'\n');
    if(body.schemaVersion!==1)throw new Error('unknown schema');
    if(name==='health') {
      if(body.status!=='ok'||body.serviceVersion!=='stage5.1')throw new Error('serviceVersion='+String(body.serviceVersion));
      console.log(name,body.serviceVersion);
      return;
    }
    const data=body[name];
    if(data?.cityId!==city||data.sourceMode!=='live'||data.timeZone!=='Asia/Shanghai'||
      !Array.isArray(data.hourly)||!data.hourly.length||!Number.isFinite(Date.parse(data.fetchedAt)))throw new Error('invalid envelope');
    const hours=data.hourly;
    const report={};
    for(const key of (name==='airQuality'?fields.airQuality:fields.weather)) {
      report[key]={absent:hours.filter(h=>!(key in h)).length,null:hours.filter(h=>h[key]===null).length,
        valid:hours.filter(h=>Number.isFinite(h[key])).length};
    }
    console.log(name,JSON.stringify({city,date,hours:hours.length,days:data.daily?.length,fetchedAt:data.fetchedAt,fields:report}));
    if(Object.values(report).some(f=>f.valid===0))throw new Error('no valid values for at least one metric');
    if(name!=='airQuality') {
      const count=name==='weather'?1:7;
      const start=Date.parse(date+'T00:00:00+08:00');
      if(hours.length!==count*24||!hours.every((h,i)=>Date.parse(h.time)===start+i*3600000)||
        data.daily?.length!==count)throw new Error('incomplete requested date range');
    }
  } catch(e) {
    console.error(name,e.message,e.cause?.code||'');
    process.exitCode=1;
  }
}));
