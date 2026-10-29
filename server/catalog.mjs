// Limited manually reviewed city list, matching the v1 /cities contract.
export const CITIES = [
  {id:'cn-beijing',name:'北京',region:'北京',timeZone:'Asia/Shanghai',lat:39.9042,lon:116.4074},
  {id:'cn-shanghai',name:'上海',region:'上海',timeZone:'Asia/Shanghai',lat:31.2304,lon:121.4737},
  {id:'cn-hangzhou',name:'杭州',region:'浙江',timeZone:'Asia/Shanghai',lat:30.2741,lon:120.1551},
  {id:'cn-xian',name:'西安',region:'陕西',timeZone:'Asia/Shanghai',lat:34.3416,lon:108.9398},
  {id:'cn-nanjing',name:'南京',region:'江苏',timeZone:'Asia/Shanghai',lat:32.0603,lon:118.7969},
  {id:'cn-guangzhou',name:'广州',region:'广东',timeZone:'Asia/Shanghai',lat:23.1291,lon:113.2644}
];
export function publicCities(q='') {
  return CITIES.filter(x=>x.name.includes(q)||x.region.includes(q)||x.id.includes(q))
    .map(({id,name,region,timeZone})=>({id,name,region,timeZone}));
}
