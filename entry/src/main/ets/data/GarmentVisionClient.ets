import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { http } from '@kit.NetworkKit';
import { API_BASE_URL } from './WeatherClient';
import { findGarmentSubtype } from '../domain/garment-catalog';

/** AI suggestions are never authoritative garment measurements. */
export interface GarmentVisionSuggestion {
  name: string;
  category: string;
  warmth: string;
  color: string;
  subtypeId: string;
  note: string;
  materialAppearance?: string;
  sleeveLength?: string;
  neckline?: string;
  pattern?: string;
  fit?: string;
  garmentLength?: string;
  warmthUnits?: number;
  bulk?: number;
  breathability?: number;
  armCoverage?: number;
  legCoverage?: number;
  footCoverage?: number;
}
interface VisionError {
  code?: string;
  message?: string;
}
interface VisionResponse {
  schemaVersion: number;
  recognized?: GarmentVisionSuggestion;
  error?: VisionError;
}

export class GarmentVisionClient {
  private dataUrlFromPhoto(source: string): string {
    const photo = fileIo.openSync(source, fileIo.OpenMode.READ_ONLY);
    try {
      const size: number = Number(fileIo.statSync(photo.fd).size);
      if (!Number.isFinite(size) || size < 12 || size > 4 * 1024 * 1024) {
        throw new Error('照片大小需要在 4MB 以内');
      }
      const data: ArrayBuffer = new ArrayBuffer(size);
      const read: number = fileIo.readSync(photo.fd, data);
      if (read !== size) throw new Error('照片读取不完整，请重新选择');
      const bytes = new Uint8Array(data);
      let format = '';
      if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) format = 'jpeg';
      else if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) format = 'png';
      else if (bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 &&
        bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) format = 'webp';
      if (format === '') throw new Error('仅支持 JPEG、PNG、WebP 图片');
      return 'data:image/' + format + ';base64,' + new util.Base64Helper().encodeToStringSync(bytes);
    } finally { fileIo.closeSync(photo.fd); }
  }
  async recognize(source: string): Promise<GarmentVisionSuggestion> {
    if (API_BASE_URL.includes('YOUR-HTTPS-SERVER')) throw new Error('请先配置在线服务地址');
    const dataUrl: string = this.dataUrlFromPhoto(source);
    const request = http.createHttp();
    try {
      const response = await request.request(API_BASE_URL + '/v1/garment-vision', {
        method: http.RequestMethod.POST,
        header: { 'Content-Type': 'application/json' },
        extraData: JSON.stringify({ dataUrl: dataUrl }),
        expectDataType: http.HttpDataType.STRING,
        connectTimeout: 15000, readTimeout: 55000
      });
      let body: VisionResponse;
      try { body = JSON.parse(String(response.result)) as VisionResponse; }
      catch (_e) { throw new Error('服务端未返回有效识别结果'); }
      if (response.responseCode !== 200) {
        throw new Error(body.error?.message || 'AI 识别服务暂时不可用');
      }
      const result = body.recognized;
      if (!result || !result.name || !['top','outer','bottom','shoes','accessory'].includes(result.category)) {
        throw new Error('无法可靠识别这件衣物，请手动填写');
      }
      const bounded = (value: number | undefined, max: number): number | undefined =>
        typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : undefined;
      if (result.subtypeId && !findGarmentSubtype(result.subtypeId, result.category)) result.subtypeId = '';
      result.warmthUnits = bounded(result.warmthUnits, 12);
      result.bulk = bounded(result.bulk, 12);
      result.breathability = bounded(result.breathability, 1);
      result.armCoverage = bounded(result.armCoverage, 1);
      result.legCoverage = bounded(result.legCoverage, 1);
      result.footCoverage = bounded(result.footCoverage, 1);
      return result;
    } finally { request.destroy(); }
  }
}
