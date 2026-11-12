const finite = x => typeof x==='number' && Number.isFinite(x);
export class InvalidUpstream extends Error {}

function requireUnit(units,key,expected) {
  if(units && Object.prototype.hasOwnProperty.call(units,key) && units[key]!==expected) {
    throw new InvalidUpstream('unexpected upstream unit for '+key+': '+String(units[key]));
  }
}
function optionalValue(arr,index,validator=finite) {
  if(!Array.isArray(arr) || index<0 || index>=arr.length) return null;
  return validator(arr[index])?arr[index]:null;
}
function nonNegative(x){return finite(x)&&x>=0;}
function probability(x){return finite(x)&&x>=0&&x<=100;}
function percent(x){return finite(x)&&x>=0&&x<=100;}
function direction(x){return finite(x)&&x>=0&&x<=360;}
function localHour(time) {
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time)) throw new InvalidUpstream('invalid local timestamp');
  return time+':00+08:00';
}
function localMoment(time) {
  if(typeof time!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time)) return null;
  return time+':00+08:00';
}

export function adaptOpenMeteo(upstream,cityId,fetchedAt,startDate,endDate) {
  const h=upstream?.hourly, u=upstream?.hourly_units;
  if(!h || !Array.isArray(h.time) || h.time.length<1 || upstream.timezone!=='Asia/Shanghai') throw new InvalidUpstream('invalid hourly data');
  // Existing core units remain strict. Rich fields are validated when present.
  requireUnit(u,'temperature_2m','°C');requireUnit(u,'wind_speed_10m','m/s');
  requireUnit(u,'precipitation','mm');requireUnit(u,'precipitation_probability','%');
  requireUnit(u,'apparent_temperature','°C');requireUnit(u,'relative_humidity_2m','%');requireUnit(u,'dew_point_2m','°C');
  requireUnit(u,'wind_gusts_10m','m/s');requireUnit(u,'wind_direction_10m','°');
  requireUnit(u,'rain','mm');requireUnit(u,'showers','mm');requireUnit(u,'snowfall','cm');
  requireUnit(u,'cloud_cover','%');requireUnit(u,'visibility','m');
  const required=['temperature_2m','wind_speed_10m','precipitation','precipitation_probability'];
  if(!required.every(f=>Array.isArray(h[f])&&h[f].length===h.time.length)) throw new InvalidUpstream('missing hourly arrays');
  const hourly=[];const missing=new Set();
  const timestamps=h.time.map(t=>Date.parse(localHour(t)));
  if(timestamps.some((t,i)=>!Number.isFinite(t)||t%3600000!==0||(i>0&&t<=timestamps[i-1]))) {
    throw new InvalidUpstream('invalid hourly sequence');
  }
  for(let i=0;i<h.time.length;i++) {
    const date=h.time[i].slice(0,10);
    if(startDate&&(date<startDate||date>endDate))continue;
    // Interval statistics at t+1 cover [t,t+1). Never shift across a gap.
    const end=timestamps[i+1]===timestamps[i]+3600000?i+1:-1;
    const time=localHour(h.time[i]);
    const temperatureC=optionalValue(h.temperature_2m,i,finite);
    const apparentTemperatureC=optionalValue(h.apparent_temperature,i,finite);
    const windSpeedMs=optionalValue(h.wind_speed_10m,i,nonNegative);
    const windGustMs=optionalValue(h.wind_gusts_10m,end,nonNegative);
    const windDirectionDeg=optionalValue(h.wind_direction_10m,i,direction);
    const p=optionalValue(h.precipitation_probability,end,probability);
    const precipitationProbability=p===null?null:p/100;
    // Open-Meteo precipitation/rain/showers/snowfall are sums over the preceding hour.
    // Shift index i+1 so the Wearcast row at time_i represents [time_i,time_i+1h).
    const precipitationMm=optionalValue(h.precipitation,end,nonNegative);
    const rainMm=optionalValue(h.rain,end,nonNegative);
    const showersMm=optionalValue(h.showers,end,nonNegative);
    const snowfallCm=optionalValue(h.snowfall,end,nonNegative);
    const relativeHumidityPct=optionalValue(h.relative_humidity_2m,i,percent);
    const dewPointC=optionalValue(h.dew_point_2m,i,finite);
    const weatherCode=optionalValue(h.weather_code,i,x=>Number.isInteger(x)&&x>=0&&x<=99);
    const cloudCoverPct=optionalValue(h.cloud_cover,i,percent);
    const visibilityM=optionalValue(h.visibility,i,nonNegative);
    const uvIndex=optionalValue(h.uv_index,end,nonNegative);
    const dayRaw=optionalValue(h.is_day,i,x=>x===0||x===1);
    const isDay=dayRaw===null?null:dayRaw===1;
    const row={time,temperatureC,apparentTemperatureC,relativeHumidityPct,dewPointC,windSpeedMs,windGustMs,windDirectionDeg,
      precipitationProbability,precipitationMm,rainMm,showersMm,snowfallCm,weatherCode,cloudCoverPct,visibilityM,uvIndex,isDay};
    for(const [field,value] of Object.entries(row))if(value===null)missing.add(field);
    hourly.push(row);
  }

  if(!hourly.length)throw new InvalidUpstream('no hours in requested range');
  if(startDate&&hourly.length!==(Date.parse(endDate)-Date.parse(startDate))/86400000*24+24)missing.add('hourly');
  const d=upstream?.daily,du=upstream?.daily_units;
  const daily=[];
  if(d&&Array.isArray(d.time)) {
    requireUnit(du,'temperature_2m_max','°C');requireUnit(du,'temperature_2m_min','°C');
    requireUnit(du,'apparent_temperature_max','°C');requireUnit(du,'apparent_temperature_min','°C');
    requireUnit(du,'precipitation_probability_max','%');requireUnit(du,'precipitation_sum','mm');requireUnit(du,'rain_sum','mm');
    requireUnit(du,'snowfall_sum','cm');requireUnit(du,'sunshine_duration','s');requireUnit(du,'wind_speed_10m_max','m/s');requireUnit(du,'wind_gusts_10m_max','m/s');
    for(let i=0;i<d.time.length;i++) {
      const date=d.time[i];
      if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date))throw new InvalidUpstream('invalid daily date');
      if(startDate&&(date<startDate||date>endDate))continue;
      const pp=optionalValue(d.precipitation_probability_max,i,probability);
      daily.push({
        date,
        weatherCode:optionalValue(d.weather_code,i,x=>Number.isInteger(x)&&x>=0&&x<=99),
        temperatureMaxC:optionalValue(d.temperature_2m_max,i,finite),temperatureMinC:optionalValue(d.temperature_2m_min,i,finite),
        apparentMaxC:optionalValue(d.apparent_temperature_max,i,finite),apparentMinC:optionalValue(d.apparent_temperature_min,i,finite),
        precipitationProbabilityMax:pp===null?null:pp/100,
        precipitationSumMm:optionalValue(d.precipitation_sum,i,nonNegative),rainSumMm:optionalValue(d.rain_sum,i,nonNegative),
        snowfallSumCm:optionalValue(d.snowfall_sum,i,nonNegative),sunshineDurationSec:optionalValue(d.sunshine_duration,i,nonNegative),windSpeedMaxMs:optionalValue(d.wind_speed_10m_max,i,nonNegative),
        windGustMaxMs:optionalValue(d.wind_gusts_10m_max,i,nonNegative),uvIndexMax:optionalValue(d.uv_index_max,i,nonNegative),
        sunrise:localMoment(Array.isArray(d.sunrise)?d.sunrise[i]:null),sunset:localMoment(Array.isArray(d.sunset)?d.sunset[i]:null)
      });
    }
  }
  if(!daily.length||(startDate&&daily.length!==(Date.parse(endDate)-Date.parse(startDate))/86400000+1))missing.add('daily');
  for(const day of daily)for(const [field,value] of Object.entries(day))if(value===null)missing.add('daily.'+field);
  return {cityId,timeZone:'Asia/Shanghai',source:'Open-Meteo (CC BY 4.0)',sourceMode:'live',
    issuedAt:null,fetchedAt,coverageStart:hourly[0].time,
    coverageEnd:new Date(Date.parse(hourly.at(-1).time)+3600000).toISOString(),hourly,daily,missingFields:[...missing]};
}

export function adaptAirQuality(upstream,cityId,fetchedAt) {
  const h=upstream?.hourly;
  if(!h||!Array.isArray(h.time)||h.time.length<1||upstream.timezone!=='Asia/Shanghai')throw new InvalidUpstream('invalid air-quality data');
  const fields=['us_aqi','pm2_5','pm10','nitrogen_dioxide','ozone'];
  const hourly=[];
  for(let i=0;i<h.time.length;i++) {
    const time=localHour(h.time[i]);
    hourly.push({time,
      usAqi:optionalValue(h.us_aqi,i,nonNegative),pm25:optionalValue(h.pm2_5,i,nonNegative),pm10:optionalValue(h.pm10,i,nonNegative),
      nitrogenDioxide:optionalValue(h.nitrogen_dioxide,i,nonNegative),ozone:optionalValue(h.ozone,i,nonNegative)});
  }
  if(!fields.some(f=>Array.isArray(h[f])))throw new InvalidUpstream('missing air-quality arrays');
  return {cityId,timeZone:'Asia/Shanghai',source:'Open-Meteo Air Quality · CAMS ENSEMBLE',sourceMode:'live',fetchedAt,hourly};
}
