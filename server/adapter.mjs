const finite = x => typeof x==='number' && Number.isFinite(x);
export class InvalidUpstream extends Error {}
export function adaptOpenMeteo(upstream,cityId,fetchedAt) {
  const h=upstream?.hourly, u=upstream?.hourly_units;
  if(!h || !Array.isArray(h.time) || h.time.length<1 || upstream.timezone!=='Asia/Shanghai') throw new InvalidUpstream('invalid hourly data');
  // Units must be explicit; never silently accept inch, km/h or percentage-as-ratio.
  if(u?.temperature_2m!=='°C'||u?.wind_speed_10m!=='m/s'||u?.precipitation!=='mm'||u?.precipitation_probability!=='%') throw new InvalidUpstream('unexpected upstream units');
  const fields=['temperature_2m','wind_speed_10m','precipitation','precipitation_probability'];
  if(!fields.every(f=>Array.isArray(h[f])&&h[f].length===h.time.length)) throw new InvalidUpstream('missing hourly arrays');
  const hourly=[];const missing=new Set();
  for(let i=0;i<h.time.length;i++) {
    const time=h.time[i];
    if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time)) throw new InvalidUpstream('invalid local timestamp');
    const temperatureC=finite(h.temperature_2m[i])?h.temperature_2m[i]:null;
    const windSpeedMs=finite(h.wind_speed_10m[i])&&h.wind_speed_10m[i]>=0?h.wind_speed_10m[i]:null;
    const probability=finite(h.precipitation_probability[i])&&h.precipitation_probability[i]>=0&&h.precipitation_probability[i]<=100?h.precipitation_probability[i]/100:null;
    // Open-Meteo precipitation represents preceding hour. At index i+1 it covers [time_i,time_i+1h).
    const next=h.precipitation[i+1];
    const precipitationMm=finite(next)&&next>=0?next:null;
    if(temperatureC===null)missing.add('temperatureC');
    if(windSpeedMs===null)missing.add('windSpeedMs');
    if(probability===null)missing.add('precipitationProbability');
    if(precipitationMm===null)missing.add('precipitationMm');
    hourly.push({time:time+':00+08:00',temperatureC,windSpeedMs,precipitationProbability:probability,precipitationMm});
  }
  // Last hour has no next precipitation observation; do not fabricate it.
  return {cityId,timeZone:'Asia/Shanghai',source:'Open-Meteo (CC BY 4.0)',sourceMode:'live',
    issuedAt:null,fetchedAt,coverageStart:hourly[0].time,
    coverageEnd:new Date(Date.parse(hourly.at(-1).time)+3600000).toISOString(),
    hourly,missingFields:[...missing]};
}
