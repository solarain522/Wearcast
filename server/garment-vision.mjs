// Optional image-recognition relay. Key and model live on the backend ONLY.
// No image persistence, no remote image URLs (prevents SSRF), no inferred
// windproof/rainproof safety flags. Users must review before saving metadata.
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_BODY_BYTES = 6 * 1024 * 1024;
const visionWindows = new Map();
let inFlight = 0;
const CATEGORIES = new Set(['top','outer','bottom','shoes','accessory']);
const WARMTH = new Set(['薄款','适中','厚款']);
const GARMENT_SUBTYPE_CATEGORIES = new Map([["tank","top"],["thermal_top","top"],["tshirt","top"],["long_tee","top"],["polo","top"],["shirt","top"],["blouse","top"],["sport_top","top"],["knit_top","top"],["sweater","top"],["turtleneck","top"],["sweatshirt","top"],["hoodie","top"],["half_zip_top","top"],["fleece_top","top"],["hardshell_jacket","outer"],["softshell_jacket","outer"],["three_in_one_jacket","outer"],["raincoat","outer"],["windbreaker","outer"],["sun_protection_jacket","outer"],["trench","outer"],["light_jacket","outer"],["denim_jacket","outer"],["leather_jacket","outer"],["suede_jacket","outer"],["blazer","outer"],["cardigan","outer"],["shirt_jacket","outer"],["track_jacket","outer"],["varsity_jacket","outer"],["fleece_jacket","outer"],["fleece_vest","outer"],["down_vest","outer"],["padded_vest","outer"],["light_down_jacket","outer"],["down_jacket","outer"],["heavy_down_jacket","outer"],["padded_jacket","outer"],["parka","outer"],["ski_jacket","outer"],["wool_coat","outer"],["cashmere_coat","outer"],["long_coat","outer"],["long_down_coat","outer"],["rain_jacket","outer"],["shorts","bottom"],["bermuda","bottom"],["jeans","bottom"],["dress_pants","bottom"],["chinos","bottom"],["linen_pants","bottom"],["sweatpants","bottom"],["joggers","bottom"],["running_pants","bottom"],["cargo","bottom"],["corduroy","bottom"],["wide_pants","bottom"],["leggings","bottom"],["thermal_leggings","bottom"],["fleece_pants","bottom"],["softshell_pants","bottom"],["shell_pants","bottom"],["padded_pants","bottom"],["ski_pants","bottom"],["short_skirt","bottom"],["long_skirt","bottom"],["pleated_skirt","bottom"],["denim_skirt","bottom"],["culottes","bottom"],["sandals","shoes"],["slippers","shoes"],["canvas_shoes","shoes"],["sneakers","shoes"],["high_top_sneakers","shoes"],["running_shoes","shoes"],["hiking_shoes","shoes"],["trail_shoes","shoes"],["hiking_boots","shoes"],["leather_shoes","shoes"],["loafers","shoes"],["oxford_shoes","shoes"],["flats","shoes"],["mary_janes","shoes"],["boots","shoes"],["knee_high_boots","shoes"],["winter_boots","shoes"],["snow_boots","shoes"],["rain_boots","shoes"],["scarf","accessory"],["neck_warmer","accessory"],["hat","accessory"],["cap","accessory"],["beanie","accessory"],["earmuffs","accessory"],["gloves","accessory"],["socks","accessory"],["umbrella","accessory"]]);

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
    subtypeId:GARMENT_SUBTYPE_CATEGORIES.get(safeText(raw.subtypeId,50))===raw.category?safeText(raw.subtypeId,50):'',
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
function redactDiagnostic(value,max=240) {
  return String(value??'')
    .replace(/\bBearer\s+[^\s,;"]+/gi,'Bearer [REDACTED]')
    .replace(/\b(?:ark|sk)-[A-Za-z0-9_-]{8,}\b/gi,'[REDACTED]')
    .replace(/\s+/g,' ')
    .slice(0,max);
}
function upstreamErrorDetails(bodyText) {
  if(!bodyText)return {};
  try {
    const payload=JSON.parse(bodyText);
    const error=payload?.error&&typeof payload.error==='object'?payload.error:payload;
    return {
      upstreamCode:redactDiagnostic(error?.code??''),
      upstreamType:redactDiagnostic(error?.type??''),
      upstreamMessage:redactDiagnostic(error?.message??''),
      upstreamRequestId:redactDiagnostic(payload?.request_id??payload?.requestId??'')
    };
  } catch {
    return {upstreamMessage:redactDiagnostic(bodyText)};
  }
}
export async function recognizeGarment(imageUrl, fetcher=fetch, requestId='unknown') {
  if(!visionEnabled())throw new Error('VISION_NOT_CONFIGURED');
  const controller=new AbortController();
  let timedOut=false;
  let diagnosticLogged=false;
  const startedAt=Date.now();
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},45000);
  const prompt="识别图片中最主要的一件衣物，输出严格 JSON。字段：name、category、warmth、color、subtypeId、note、materialAppearance、sleeveLength、neckline、pattern、fit、garmentLength、warmthUnits、bulk、breathability、armCoverage、legCoverage、footCoverage。category只能是 top/outer/bottom/shoes/accessory；warmth只能是 薄款/适中/厚款。subtypeId必须从下列标签 ID 中选择，且必须与 category 对应；无法确定时返回空字符串。标签：tank=背心；thermal_top=保暖内衣上衣；tshirt=短袖 T 恤；long_tee=长袖 T 恤；polo=Polo 衫；shirt=衬衫；blouse=薄款女式上衣；sport_top=运动速干上衣；knit_top=针织上衣；sweater=毛衣；turtleneck=高领毛衣；sweatshirt=圆领卫衣；hoodie=连帽卫衣；half_zip_top=半拉链运动上衣；fleece_top=抓绒上衣；hardshell_jacket=硬壳冲锋衣；softshell_jacket=软壳冲锋衣；three_in_one_jacket=三合一冲锋衣；raincoat=雨衣 / 雨披；windbreaker=轻薄防风衣；sun_protection_jacket=防晒衣；trench=风衣；light_jacket=休闲薄夹克；denim_jacket=牛仔外套；leather_jacket=皮夹克 / 皮衣；suede_jacket=麂皮 / 绒面夹克；blazer=西装外套；cardigan=开衫外套；shirt_jacket=衬衫式外套；track_jacket=运动夹克；varsity_jacket=棒球夹克；fleece_jacket=抓绒外套；fleece_vest=抓绒马甲；down_vest=羽绒马甲；padded_vest=棉马甲；light_down_jacket=轻薄羽绒服；down_jacket=常规羽绒服；heavy_down_jacket=厚款 / 长款羽绒服；padded_jacket=棉服；parka=派克大衣；ski_jacket=滑雪服上衣；wool_coat=毛呢大衣；cashmere_coat=羊绒 / 羊毛大衣；long_coat=长款呢大衣；long_down_coat=长款羽绒大衣；rain_jacket=雨衣 / 冲锋衣（旧分类）；shorts=短裤；bermuda=五分裤；jeans=牛仔长裤；dress_pants=西装裤 / 正装裤；chinos=休闲棉质长裤；linen_pants=亚麻长裤；sweatpants=卫裤 / 棉运动裤；joggers=束脚运动裤；running_pants=轻薄运动长裤；cargo=工装裤；corduroy=灯芯绒长裤；wide_pants=阔腿裤；leggings=打底裤（外穿）；thermal_leggings=秋裤 / 保暖内搭；fleece_pants=抓绒长裤；softshell_pants=软壳裤；shell_pants=硬壳裤 / 雨裤；padded_pants=棉裤 / 滑雪保暖裤；ski_pants=滑雪裤；short_skirt=短裙；long_skirt=长裙；pleated_skirt=百褶裙；denim_skirt=牛仔裙；culottes=阔腿短裤 / 裙裤；sandals=凉鞋；slippers=拖鞋 / 凉拖；canvas_shoes=帆布鞋；sneakers=休闲运动鞋；high_top_sneakers=高帮运动鞋；running_shoes=跑步鞋；hiking_shoes=徒步鞋；trail_shoes=越野跑鞋；hiking_boots=登山靴；leather_shoes=正装皮鞋；loafers=乐福鞋；oxford_shoes=牛津鞋 / 德比鞋；flats=平底鞋 / 单鞋；mary_janes=玛丽珍鞋；boots=短靴 / 马丁靴；knee_high_boots=长筒靴；winter_boots=保暖靴；snow_boots=雪地靴；rain_boots=雨靴；scarf=围巾；neck_warmer=脖套 / 围脖；hat=帽子；cap=棒球帽；beanie=针织帽；earmuffs=耳罩；gloves=手套；socks=袜子；umbrella=雨伞。视觉描述字段只写照片中可见的外观特征，不确定时返回空字符串。数值字段均为可选的粗略启发式估计：warmthUnits 与 bulk 范围 0-12，breathability 与各身体区域 coverage 范围 0-1；证据不足时返回 null，禁止伪造精确测量。不可根据照片判断真实面料成分、防雨、防风、实际保暖性能或防护等级；materialAppearance 只能描述“看起来像…”的外观。不要输出人脸、身份或地点信息。";
  try {
    let response;
    try {
      response=await fetcher('https://ark.cn-beijing.volces.com/api/v3/chat/completions',{
        method:'POST',redirect:'error',signal:controller.signal,
        headers:{'Authorization':'Bearer '+process.env.ARK_API_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({model:process.env.ARK_VISION_MODEL,temperature:0.1,max_tokens:650,
          messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:imageUrl}}]}]})
      });
    } catch(error) {
      const timeout=timedOut||error?.name==='AbortError';
      console.error('[GarmentVision]',{
        event:timeout?'upstream_timeout':'upstream_network_error',
        requestId:redactDiagnostic(requestId,100),
        elapsedMs:Date.now()-startedAt,
        errorName:redactDiagnostic(error?.name??'Error',60),
        errorCode:redactDiagnostic(error?.cause?.code??error?.code??'',80),
        errorMessage:redactDiagnostic(error?.message??'')
      });
      diagnosticLogged=true;
      throw new Error(timeout?'UPSTREAM_TIMEOUT':'UPSTREAM_NETWORK_ERROR');
    }
    if(!response.ok) {
      const bodyText=await response.text().catch(()=> '');
      const details=upstreamErrorDetails(bodyText);
      console.error('[GarmentVision]',{
        event:'upstream_http_error',
        requestId:redactDiagnostic(requestId,100),
        elapsedMs:Date.now()-startedAt,
        httpStatus:response.status,
        upstreamRequestId:redactDiagnostic(response.headers?.get?.('x-request-id')??response.headers?.get?.('x-tt-logid')??'',100),
        ...details
      });
      diagnosticLogged=true;
      throw new Error('UPSTREAM_HTTP_ERROR');
    }
    const answer=await response.json();
    let content=extractContent(answer).trim();
    if(content.startsWith('```'))content=content.replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');
    let obj;
    try{obj=JSON.parse(content);}catch{
      console.error('[GarmentVision]',{
        event:'invalid_model_response',
        requestId:redactDiagnostic(requestId,100),
        elapsedMs:Date.now()-startedAt,
        contentLength:content.length,
        finishReason:redactDiagnostic(answer?.choices?.[0]?.finish_reason??'',60)
      });
      diagnosticLogged=true;
      throw new Error('VISION_PARSE_FAILED');
    }
    const suggestion=normalizeGarmentSuggestion(obj);
    if(!suggestion) {
      console.error('[GarmentVision]',{
        event:'invalid_model_schema',
        requestId:redactDiagnostic(requestId,100),
        elapsedMs:Date.now()-startedAt,
        contentLength:content.length
      });
      diagnosticLogged=true;
      throw new Error('VISION_PARSE_FAILED');
    }
    return suggestion;
  } catch(error) {
    if(!diagnosticLogged) {
      const timeout=timedOut||error?.name==='AbortError';
      console.error('[GarmentVision]',{
        event:timeout?'upstream_timeout':'response_processing_error',
        requestId:redactDiagnostic(requestId,100),
        elapsedMs:Date.now()-startedAt,
        errorName:redactDiagnostic(error?.name??'Error',60),
        errorMessage:redactDiagnostic(error?.message??'')
      });
      diagnosticLogged=true;
      if(timeout)throw new Error('UPSTREAM_TIMEOUT');
    }
    throw error;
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
    const recognized=await recognizeGarment(request.dataUrl,fetch,requestId);
    return respond(res,200,{schemaVersion:1,requestId,recognized,notice:'AI 建议仅供参考，保存前必须由用户确认'});
  }catch(e){
    const code=e instanceof Error?e.message:'VISION_UNAVAILABLE';
    if(code==='BODY_TOO_LARGE'||code==='IMAGE_TOO_LARGE')return sendError(res,requestId,code,413,'图片不得超过 4MB');
    if(code==='IMAGE_INVALID'||code==='INVALID_JSON')return sendError(res,requestId,code,400,'需要有效的 JPEG、PNG 或 WebP 图片');
    return sendError(res,requestId,code==='VISION_PARSE_FAILED'?code:'VISION_UNAVAILABLE',502,
      code==='VISION_PARSE_FAILED'?'无法可靠识别衣物，请手动填写':'衣物识别暂时不可用，请稍后重试',true);
  } finally {inFlight--;}
}
