// Optional image-recognition relay. Key and model live on the backend ONLY.
// No image persistence, no remote image URLs (prevents SSRF), no inferred
// windproof/rainproof safety flags. Users must review before saving metadata.
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_BODY_BYTES = 6 * 1024 * 1024;
const visionWindows = new Map();
let inFlight = 0;
const CATEGORIES = new Set(['top','outer','bottom','shoes','accessory']);
const WARMTH = new Set(['薄款','适中','厚款']);

export function visionEnabled() {
  return Boolean(process.env.ARK_API_KEY && process.env.ARK_VISION_MODEL);
}
function safeText(value, max) {
  return typeof value === 'string' ? value.trim().replace(/[\u0000-\u001f]/g, ' ').slice(0,max) : '';
}
export function normalizeGarmentSuggestion(raw) {
  if (!raw || typeof raw !== 'object' || !CATEGORIES.has(raw.category)) return null;
  const name=safeText(raw.name,60);
  if (!name) return null;
  const bounded=(value,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max?value:undefined;
  return {
    name,
    category:raw.category,
    warmth:WARMTH.has(raw.warmth)?raw.warmth:'适中',
    color:safeText(raw.color,30),
    subtypeId:safeText(raw.subtypeId,50),
    note:safeText(raw.note,140),
    materialAppearance:safeText(raw.materialAppearance,40),
    sleeveLength:safeText(raw.sleeveLength,20),
    neckline:safeText(raw.neckline,30),
    pattern:safeText(raw.pattern,30),
    fit:safeText(raw.fit,30),
    garmentLength:safeText(raw.garmentLength,30),
    warmthUnits:bounded(raw.warmthUnits,12),
    bulk:bounded(raw.bulk,12),
    breathability:bounded(raw.breathability,1),
    armCoverage:bounded(raw.armCoverage,1),
    legCoverage:bounded(raw.legCoverage,1),
    footCoverage:bounded(raw.footCoverage,1)
  };
}
export function parseImageDataUrl(url) {
  if (typeof url !== 'string') throw new Error('IMAGE_INVALID');
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if (!match) throw new Error('IMAGE_INVALID');
  if (match[2].length > Math.ceil(MAX_IMAGE_BYTES/3)*4+4) throw new Error('IMAGE_TOO_LARGE');
  const bytes=Buffer.from(match[2],'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES || bytes.toString('base64')!==match[2])
    throw new Error(bytes.length > MAX_IMAGE_BYTES?'IMAGE_TOO_LARGE':'IMAGE_INVALID');
  const jpg=bytes.length>3 && bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff;
  const png=bytes.length>8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const webp=bytes.length>12 && bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP';
  if ((match[1]==='jpeg'&&!jpg)||(match[1]==='png'&&!png)||(match[1]==='webp'&&!webp))
    throw new Error('IMAGE_INVALID');
  return {bytes, imageUrl:url};
}
async function readJson(req) {
  let length=0;const buffers=[];
  for await(const chunk of req) {
    length+=chunk.length;
    if(length>MAX_BODY_BYTES)throw new Error('BODY_TOO_LARGE');
    buffers.push(chunk);
  }
  let data;
  try{ data=JSON.parse(Buffer.concat(buffers).toString('utf8')); }catch{throw new Error('INVALID_JSON');}
  if(!data || typeof data!=='object')throw new Error('INVALID_JSON');
  return data;
}
function rateLimit(ip) {
  const now=Date.now();let record=visionWindows.get(ip);
  if(!record||record.until<=now)record={until:now+3600000,count:0};
  record.count++;visionWindows.set(ip,record);
  if(visionWindows.size>5000)for(const [key,val] of visionWindows)if(val.until<=now)visionWindows.delete(key);
  return record.count<=8;
}
function extractContent(response) {
  const content=response?.choices?.[0]?.message?.content;
  if(typeof content==='string')return content;
  if(Array.isArray(content))return content.filter(v=>v?.type==='text').map(v=>v.text).join('');
  return '';
}
export async function recognizeGarment(imageUrl, fetcher=fetch) {
  if(!visionEnabled())throw new Error('VISION_NOT_CONFIGURED');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),18000);
  const prompt='识别图片中最主要的一件衣物，输出严格 JSON。字段：name、category、warmth、color、subtypeId、note、materialAppearance、sleeveLength、neckline、pattern、fit、garmentLength、warmthUnits、bulk、breathability、armCoverage、legCoverage、footCoverage。category只能是 top/outer/bottom/shoes/accessory；warmth只能是 薄款/适中/厚款。视觉描述字段只写照片中可见的外观特征，不确定时返回空字符串。数值字段均为可选的粗略启发式估计：warmthUnits 与 bulk 范围 0-12，breathability 与各身体区域 coverage 范围 0-1；证据不足时返回 null，禁止伪造精确测量。不可根据照片判断真实面料成分、防雨、防风、实际保暖性能或防护等级；materialAppearance 只能描述“看起来像…”的外观。不要输出人脸、身份或地点信息。';
  try {
    const response=await fetcher('https://ark.cn-beijing.volces.com/api/v3/chat/completions',{
      method:'POST',redirect:'error',signal:controller.signal,
      headers:{'Authorization':'Bearer '+process.env.ARK_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:process.env.ARK_VISION_MODEL,temperature:0.1,max_tokens:650,
        messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:imageUrl}}]}]})
    });
    if(!response.ok)throw new Error('UPSTREAM_UNAVAILABLE');
    const answer=await response.json();
    let content=extractContent(answer).trim();
    if(content.startsWith('```'))content=content.replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');
    let obj;
    try{obj=JSON.parse(content);}catch{throw new Error('VISION_PARSE_FAILED');}
    const suggestion=normalizeGarmentSuggestion(obj);
    if(!suggestion)throw new Error('VISION_PARSE_FAILED');
    return suggestion;
  } finally {clearTimeout(timer);}
}
export async function handleVision(req,res,requestId,respond,sendError,ip) {
  if(!visionEnabled())return sendError(res,requestId,'VISION_NOT_CONFIGURED',503,'衣物识别服务尚未启用',false);
  if(!rateLimit(ip))return sendError(res,requestId,'VISION_RATE_LIMITED',429,'衣物识别每小时最多使用 8 次',true);
  if(inFlight>=2)return sendError(res,requestId,'VISION_BUSY',429,'识别繁忙，请稍后重试',true);
  inFlight++;
  try {
    if(!(req.headers['content-type']||'').startsWith('application/json'))
      return sendError(res,requestId,'INVALID_ARGUMENT',415,'需要 JSON 请求体');
    const request=await readJson(req);
    parseImageDataUrl(request.dataUrl);
    const recognized=await recognizeGarment(request.dataUrl);
    return respond(res,200,{schemaVersion:1,requestId,recognized,notice:'AI 建议仅供参考，保存前必须由用户确认'});
  }catch(e){
    const code=e instanceof Error?e.message:'VISION_UNAVAILABLE';
    if(code==='BODY_TOO_LARGE'||code==='IMAGE_TOO_LARGE')return sendError(res,requestId,code,413,'图片不得超过 4MB');
    if(code==='IMAGE_INVALID'||code==='INVALID_JSON')return sendError(res,requestId,code,400,'需要有效的 JPEG、PNG 或 WebP 图片');
    return sendError(res,requestId,code==='VISION_PARSE_FAILED'?code:'VISION_UNAVAILABLE',502,
      code==='VISION_PARSE_FAILED'?'无法可靠识别衣物，请手动填写':'衣物识别暂时不可用，请稍后重试',true);
  } finally {inFlight--;}
}
