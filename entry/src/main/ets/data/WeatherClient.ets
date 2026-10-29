import { http } from '@kit.NetworkKit';
import { WeatherEnvelope } from '../domain/models';
// Set the real HTTPS deployment URL before a live build; localhost on-device is NOT the developer machine.
export const API_BASE_URL:string='https://wearcast-weather.onrender.com';
interface WeatherResult { schemaVersion:number; requestId:string; weather:WeatherEnvelope }
export class WeatherClient {
  async read(cityId:string,date:string):Promise<WeatherEnvelope> {
    if(API_BASE_URL.includes('YOUR-HTTPS-SERVER'))throw new Error('尚未配置 HTTPS 天气代理地址');
    const req=http.createHttp();
    try {
      const response=await req.request(API_BASE_URL+'/v1/weather?cityId='+encodeURIComponent(cityId)+'&date='+encodeURIComponent(date),{
        method:http.RequestMethod.GET,expectDataType:http.HttpDataType.STRING,connectTimeout:8000,readTimeout:8000
      });
      if(response.responseCode!==200)throw new Error('天气服务暂不可用（'+response.responseCode+'）');
      const parsed=JSON.parse(String(response.result)) as WeatherResult;
      if(parsed.schemaVersion!==1||parsed.weather.cityId!==cityId||parsed.weather.sourceMode!=='live')throw new Error('天气响应不符合契约');
      return parsed.weather;
    } finally {req.destroy();}
  }
}
