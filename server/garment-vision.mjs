// Opt-in, server-side Doubao visual recognition. Never distribute ARK_API_KEY in an app.
import {GARMENT_SUBTYPES} from '../build/core/garment-catalog.js';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_REQUEST_BYTES = Math.ceil(MAX_IMAGE_BYTES * 4/3) + 2048;
const categories=['top','outer','bottom','shoes','accessory','unknown'];
const subtypes=GARMENT_SUBTYPES.map(s=>s.id);
const subtypeMap=new Map(GARMENT_SUBTYPES.map(s=>[s.id,s]));
const enumProperty=(values)=>({type:'string',enum:values});
const schema={type:'object',additionalProperties:false,properties:{
  isClothing:{type:'boolean'},
  category:enumProperty(categories),
  subtypeId:enumProperty(['unknown',...subtypes]),
  name:{type:'string'},color:{type:'string'},
  thickness:enumProperty(['薄款','适中','厚款','unknown']),
  liningId:enumProperty(['none','light','fleece','quilted','unknown']),
  materialHint:{type:'string'},
  confidence:enumProperty(['low','medium','high']),
  uncertainFields:{type:'array',items:{type:'string'}},
  evidence:{type:'string'}
},required:['isClothing','category','subtypeId','name','color','thickness','liningId','materialHint','confidence','uncertainFields','evidence']};
function short(v,n=100) {return typeof v==='string'?v.trim().slice(0,n):'';}
function detectedMime(bytes) {
  if(bytes.length>3 && bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
  if(bytes.length>8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(bytes.length>12 && bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';
  return null;
}
export function validateVisionImage(payload) {
  if(!payload||typeof payload!=='object'||typeof payload.base64!=='string')throw Object.assign(new Error('请上传照片'),{status:400});
  const input=payload.base64;
  if(!input||input.length>Math.ceil(MAX_IMAGE_BYTES*4/3)+4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input)) {
    throw Object.assign(new Error('照片超过 4 MB 或编码不正确'),{status:413});
  }
  const bytes=Buffer.from(input,'base64');
  if(bytes.length<128||bytes.length>MAX_IMAGE_BYTES)throw Object.assign(new Error('图片须在 128 字节至 4 MB 之间'),{status:413});
  const mime=detectedMime(bytes);
  if(!mime)throw Object.assign(new Error('仅支持 JPEG、PNG、WebP 图片'),{status:415});
  return {mime,base64:input};
}
export function sanitizeVisionResult(raw) {
  if(!raw||typeof raw!=='object'||raw.isClothing!==true)return {isClothing:false,category:'unknown',subtypeId:'',name:'',color:'',thickness:'',liningId:'',materialHint:'',confidence:'low',uncertainFields:['照片不是明确的一件衣物'],evidence:''};
  const category=categories.includes(raw.category)?raw.category:'unknown';
  const subtype=subtypeMap.get(raw.subtypeId);
  const subtypeId=subtype?.category===category?subtype.id:'';
  const thickness=['薄款','适中','厚款'].includes(raw.thickness)?raw.thickness:'';
  const liningId=['none','light','fleece','quilted'].includes(raw.liningId)?raw.liningId:'';
  const warnings=Array.isArray(raw.uncertainFields)?raw.uncertainFields.filter(x=>typeof x==='string').slice(0,6).map(x=>short(x,32)):[];
  if(!subtypeId)warnings.push('具体款式需确认');
  if(!thickness)warnings.push('衣物厚度需确认');
  if(!liningId)warnings.push('内衬未知，未默认断言无内衬');
  return {isClothing:true,category,subtypeId,name:short(raw.name,60),color:short(raw.color,30),thickness,liningId,
    materialHint:short(raw.materialHint,60),confidence:['low','medium','high'].includes(raw.confidence)?raw.confidence:'low',
    uncertainFields:warnings,evidence:short(raw.evidence,180)};
}
function outputText(parsed) {
  // Chat Completions returns choices[0].message.content; structured output is a JSON string.
  const choice=parsed?.choices?.[0];
  if(choice?.finish_reason==='length')throw new Error('视觉模型输出截断，请重试');
  const content=choice?.message?.content;
  if(typeof content==='string' && content.trim())return content;
  // Defensive fallback for providers that return structured text parts.
  if(Array.isArray(content)){
    const part=content.find(item=>item?.type==='text' && typeof item.text==='string');
    if(part)return part.text;
  }
  throw new Error('视觉模型没有返回识别结果');
}
export async function analyzeGarmentPhoto(image, options={}) {
  const key=options.key??process.env.ARK_API_KEY;
  if(!key)throw Object.assign(new Error('火山方舟 API Key 尚未配置'),{status:503});
  const model=options.model??process.env.DOUBAO_VISION_MODEL??'doubao-seed-2-0-lite-260428';
  const fetchImpl=options.fetchImpl??fetch;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),35000);
  try {
    const res=await fetchImpl(options.endpoint??'https://ark.cn-beijing.volces.com/api/v3/chat/completions',{
      method:'POST',signal:controller.signal,
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${key}`},
      body:JSON.stringify({model,stream:false,max_tokens:850,thinking:{type:'disabled'},
        messages:[{role:'user',content:[
          {type:'text',text:`请只识别图片里最主要的一件衣物，返回规定的 JSON 结构。可用款式清单：${GARMENT_SUBTYPES.map(s=>s.id+'='+s.label+'('+s.category+')').join('、')}。category 只能是 top、outer、bottom、shoes、accessory 或 unknown，subtypeId 必须与 category 对应；无法确定填写 unknown。根据明显可见的特征谨慎推断 thickness；无法从外观确定的加绒、衬里、面料、厚度请返回 unknown，不得把视觉猜测写成事实。liningId 只有明确看见内里时才选 none/light/fleece/quilted，否则 unknown。materialHint 只能描述疑似材质，不能作成分证明。不得推断防水、防风、品牌、真实保暖值、透气率。uncertainFields 罗列需要用户确认的属性。name 为中文简洁衣物名称。若没有单件衣物，isClothing=false。`},
          {type:'image_url',image_url:{url:`data:${image.mime};base64,${image.base64}`,detail:'high'}}
        ]}],
        response_format:{type:'json_schema',json_schema:{name:'garment_photo',strict:true,schema}}
      })
    });
    if(!res.ok){
      // Do not echo raw upstream bodies: they can contain identifiers or provider internals.
      throw Object.assign(new Error(`豆包视觉服务返回 HTTP ${res.status||'error'}`),{status:502});
    }
    let parsed;
    try {parsed=JSON.parse(outputText(await res.json()));}
    catch(e){throw Object.assign(new Error('视觉模型返回的数据格式不符合预期'),{status:502,cause:e});}
    return sanitizeVisionResult(parsed);
  } finally {clearTimeout(timer);}
}
