import { http } from '@kit.NetworkKit';
import { API_BASE_URL } from './WeatherClient';
export interface RegionOption {
  id: string;
  name: string;
  level: string;
  parentId: string;
  province: string;
  city: string;
  label: string;
}
interface RegionResponse {
  schemaVersion: number;
  catalogMode: string;
  regionCount: number;
  items: RegionOption[];
}
export class RegionClient {
  private async get(path: string): Promise<RegionResponse> {
    const request = http.createHttp();
    try {
      const result = await request.request(API_BASE_URL + path, {
        method: http.RequestMethod.GET,
        expectDataType: http.HttpDataType.STRING,
        connectTimeout: 15000,
        readTimeout: 15000
      });
      if (result.responseCode !== 200) throw new Error('地区服务返回 ' + result.responseCode);
      const response = JSON.parse(String(result.result)) as RegionResponse;
      if (response.schemaVersion !== 1 || !Array.isArray(response.items)) throw new Error('地区数据格式不正确');
      return response;
    } finally {
      request.destroy();
    }
  }
  async children(parentId: string = ''): Promise<RegionResponse> {
    return this.get('/v1/regions?parentId=' + encodeURIComponent(parentId));
  }
  async search(query: string): Promise<RegionResponse> {
    return this.get('/v1/regions/search?q=' + encodeURIComponent(query));
  }
}
