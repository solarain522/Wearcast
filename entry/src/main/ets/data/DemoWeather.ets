import { WeatherEnvelope, HourlyWeather, DailyWeather, AirQualityEnvelope, AirQualityHour } from '../domain/models';
import { asChinaTimestamp } from '../domain/validation';
function addDays(date:string,days:number):string {
  return new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
}
function dayWeather(date:string,index:number):DailyWeather {
  const max=[26,22,20,24,23,19,18][index%7];
  const min=[15,14,11,13,16,12,9][index%7];
  const rainy=index===1||index===4||index===6;
  return {date,weatherCode:rainy?61:(index===2?0:3),temperatureMaxC:max,temperatureMinC:min,
    apparentMaxC:max-1,apparentMinC:min-1,precipitationProbabilityMax:rainy?0.72:0.12,
    precipitationSumMm:rainy?4.2:0,rainSumMm:rainy?4.2:0,snowfallSumCm:0,windSpeedMaxMs:index===4?5.8:3.5,
    windGustMaxMs:index===4?9.2:6.0,uvIndexMax:index===2?7:4,sunshineDurationSec:index===1||index===4||index===6?12600:25200,
    sunrise:asChinaTimestamp(date,'06:18'),sunset:asChinaTimestamp(date,'17:42')};
}
export function demoWeather(cityId:string,date:string,now:string):WeatherEnvelope {
  const hourly:HourlyWeather[]=[];
  for(let h=0;h<24;h++) {
    const temp=h<11?15:h<17?26:18;
    const apparent=temp-(h===8?2:0);
    const hh=h<10?'0'+h:String(h);
    const rain=h>=18&&h<=21;
    hourly.push({time:asChinaTimestamp(date,hh+':00'),temperatureC:temp,apparentTemperatureC:apparent,
      relativeHumidityPct:rain?86:(h<10?76:58),dewPointC:rain?15:10,windSpeedMs:h===8?5.8:2.0,windGustMs:h===8?8.7:4.0,
      windDirectionDeg:135,precipitationProbability:rain?0.75:0.05,precipitationMm:h===19?1.5:0,
      rainMm:h===19?1.5:0,showersMm:0,snowfallCm:0,weatherCode:rain?61:(h>=8&&h<=16?1:3),cloudCoverPct:rain?88:35,
      visibilityM:rain?8000:16000,uvIndex:h>=11&&h<=14?6:1,isDay:h>=6&&h<=18});
  }
  return {cityId,timeZone:'Asia/Shanghai',source:'Wearcast 人工演示场景（非真实预报）',sourceMode:'demo',
    issuedAt:null,fetchedAt:now,coverageStart:hourly[0].time,coverageEnd:new Date(Date.parse(hourly[23].time)+3600000).toISOString(),
    hourly,daily:[dayWeather(date,0)],missingFields:[]};
}
export function demoForecast(cityId:string,date:string,now:string):WeatherEnvelope {
  const hourly:HourlyWeather[]=[];const daily:DailyWeather[]=[];
  for(let d=0;d<7;d++) {
    const day=addDays(date,d);const summary=dayWeather(day,d);daily.push(summary);
    for(let h=0;h<24;h++) {
      const span=(summary.temperatureMaxC as number)-(summary.temperatureMinC as number);
      const wave=h<6?0.08:h<14?(h-6)/8:(22-h)/8;
      const temp=(summary.temperatureMinC as number)+Math.max(0,Math.min(1,wave))*span;
      const hh=h<10?'0'+h:String(h);const rain=(summary.precipitationProbabilityMax||0)>=0.4&&h>=15&&h<=19;
      hourly.push({time:asChinaTimestamp(day,hh+':00'),temperatureC:temp,apparentTemperatureC:temp-0.8,
        relativeHumidityPct:rain?84:64,dewPointC:12,windSpeedMs:summary.windSpeedMaxMs?summary.windSpeedMaxMs*0.7:2,
        windGustMs:summary.windGustMaxMs,windDirectionDeg:120,precipitationProbability:rain?summary.precipitationProbabilityMax:0.08,
        precipitationMm:rain?0.8:0,rainMm:rain?0.8:0,showersMm:0,snowfallCm:0,weatherCode:summary.weatherCode,
        cloudCoverPct:rain?86:42,visibilityM:rain?9000:18000,uvIndex:h>=11&&h<=14?summary.uvIndexMax:1,isDay:h>=6&&h<=18});
    }
  }
  return {cityId,timeZone:'Asia/Shanghai',source:'Wearcast 人工演示场景（非真实预报）',sourceMode:'demo',issuedAt:null,fetchedAt:now,
    coverageStart:hourly[0].time,coverageEnd:new Date(Date.parse(hourly[hourly.length-1].time)+3600000).toISOString(),hourly,daily,missingFields:[]};
}

export function demoAirQuality(cityId:string,date:string,now:string):AirQualityEnvelope {
  const hourly:AirQualityHour[]=[];
  for(let d=0;d<7;d++){
    const day=addDays(date,d);
    for(let h=0;h<24;h++){
      const hh=h<10?'0'+h:String(h);const rush=(h>=7&&h<=9)||(h>=17&&h<=19);
      hourly.push({time:asChinaTimestamp(day,hh+':00'),usAqi:rush?72:48,pm25:rush?24:12,pm10:rush?42:26,nitrogenDioxide:rush?31:18,ozone:h>=12&&h<=16?92:54});
    }
  }
  return {cityId,timeZone:'Asia/Shanghai',source:'Wearcast 人工演示空气质量',sourceMode:'demo',fetchedAt:now,hourly};
}
