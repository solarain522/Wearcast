import { WeatherEnvelope, HourlyWeather } from '../domain/models';
import { asChinaTimestamp } from '../domain/validation';
export function demoWeather(cityId:string,date:string,now:string):WeatherEnvelope {
  const hourly:HourlyWeather[]=[];
  for(let h=0;h<24;h++) {
    const temp=h<11?15:h<17?26:18;
    const hh=h<10?'0'+h:String(h);
    hourly.push({time:asChinaTimestamp(date,hh+':00'),temperatureC:temp,windSpeedMs:h===8?5.8:2.0,
      precipitationProbability:h>=18&&h<=21?0.75:0.05,precipitationMm:h===19?1.5:0});
  }
  return {cityId,timeZone:'Asia/Shanghai',source:'Wearcast 人工演示场景（非真实预报）',sourceMode:'demo',
    issuedAt:null,fetchedAt:now,coverageStart:hourly[0].time,coverageEnd:new Date(Date.parse(hourly[23].time)+3600000).toISOString(),hourly,missingFields:[]};
}
