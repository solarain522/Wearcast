import { http } from '@kit.NetworkKit';
import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { API_BASE_URL } from './WeatherClient';

export interface GarmentVisionSuggestion {
  isClothing: boolean;
  category: string;
  subtypeId: string;
  name: string;
  color: string;
  thickness: string;
  liningId: string;
  materialHint: string;
  confidence: string;
  uncertainFields: string[];
  evidence: string;
}
interface VisionBody { base64: string; }
interface VisionEnvelope { schemaVersion: number; suggestion: GarmentVisionSuggestion; }
export class GarmentVisionClient {
  async analyze(photoPath: string): Promise<GarmentVisionSuggestion> {
    // Read the locally copied picture: picker URI permissions can expire.
    const size = fileIo.statSync(photoPath).size;
    if(size < 128 || size > 4 * 1024 * 1024) {
      throw new Error('照片需小于 4 MB；请裁剪、压缩后重新选择');
    }
    const opened = fileIo.openSync(photoPath, fileIo.OpenMode.READ_ONLY);
    let bytes: Uint8Array;
    try {
      const data = new ArrayBuffer(size);
      const count = fileIo.readSync(opened.fd, data);
      if (count !== size) throw new Error('读取照片失败，请重新选择');
      bytes = new Uint8Array(data);
    } finally { fileIo.closeSync(opened.fd); }
    // MIME type is checked from file bytes by the API, independent of file extension.
    const body: VisionBody = {base64:new util.Base64Helper().encodeToStringSync(bytes)};
    const req=http.createHttp();
    try {
      const res=await req.request(API_BASE_URL+'/v1/garments/analyze',{
        method:http.RequestMethod.POST,
        header:{'Content-Type':'application/json'},
        extraData:JSON.stringify(body),
        expectDataType:http.HttpDataType.STRING,
        connectTimeout:10000,readTimeout:40000
      });
      if(res.responseCode!==200){
        if(res.responseCode===503)throw new Error('服务器尚未启用 AI 识别，可先手动添加衣物');
        if(res.responseCode===413)throw new Error('图片太大，请压缩后重试');
        throw new Error('AI 识别失败（HTTP '+res.responseCode+'），可手动填写');
      }
      const data=JSON.parse(String(res.result)) as VisionEnvelope;
      if(data.schemaVersion!==1||!data.suggestion||typeof data.suggestion.isClothing!=='boolean')
        throw new Error('AI 识别响应不完整，请手动填写');
      return data.suggestion;
    } finally {req.destroy();}
  }
}
