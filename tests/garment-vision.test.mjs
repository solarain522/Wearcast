import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGarmentPhoto, validateVisionImage, sanitizeVisionResult} from '../server/garment-vision.mjs';
import {createServer} from '../server/index.mjs';
import {once} from 'node:events';

const jpeg=Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]),Buffer.alloc(400,45)]);
const base64=jpeg.toString('base64');
test('restricts image size, encoding and detected MIME',()=>{
  assert.equal(validateVisionImage({base64}).mime,'image/jpeg');
  assert.throws(()=>validateVisionImage({base64:Buffer.alloc(410).toString('base64')}),/仅支持/);
  assert.throws(()=>validateVisionImage({base64:'a'.repeat(6_000_000)}),/4 MB/);
  assert.throws(()=>validateVisionImage({base64:'not-base64'}),/编码/);
});
test('sanitizes inconsistent image classifications and does not invent rain protection',()=>{
  const r=sanitizeVisionResult({isClothing:true,category:'bottom',subtypeId:'down_jacket',name:' 黑裤子 ',color:'黑',thickness:'unknown',liningId:'unknown',materialHint:'可能是棉',confidence:'medium',uncertainFields:[],evidence:'宽松长裤'});
  assert.equal(r.subtypeId,'');assert.equal(r.liningId,'');assert.equal(r.thickness,'');
  assert.equal(r.category,'bottom');assert.equal(r.name,'黑裤子');
  assert.ok(r.uncertainFields.some(x=>x.includes('内衬')));
  assert.equal(r.rainproof,undefined);
});
test('vision provider receives controlled schema and photo, output is sanitized',async()=>{
  let upstream;
  const fakeFetch=async(url,options)=>{
    upstream={url,options,body:JSON.parse(options.body)};
    return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({isClothing:true,category:'bottom',subtypeId:'jeans',name:'蓝色牛仔裤',color:'蓝色',thickness:'适中',liningId:'unknown',materialHint:'疑似牛仔布',confidence:'medium',uncertainFields:['是否加绒'],evidence:'长裤和可见斜纹'})}}]})};
  };
  const r=await analyzeGarmentPhoto({base64,mime:'image/jpeg'},{key:'mock-secret',fetchImpl:fakeFetch,endpoint:'https://fake.invalid/chat/completions'});
  assert.equal(r.subtypeId,'jeans');assert.equal(r.liningId,'');
  assert.equal(upstream.body.model,'doubao-seed-2-0-lite-260428');
  assert.equal(upstream.body.thinking.type,'disabled');
  assert.ok(upstream.url.endsWith('/chat/completions'));
  assert.equal(upstream.options.headers.Authorization,'Bearer mock-secret');
  assert.equal(upstream.body.response_format.type,'json_schema');
  assert.equal(upstream.body.response_format.json_schema.strict,true);
  assert.equal(upstream.body.messages[0].content[1].type,'image_url');
  assert.ok(upstream.body.messages[0].content[1].image_url.url.startsWith('data:image/jpeg;base64,'));
});
test('API is opt-in and rejects images without calling AI when disabled',async()=>{
  const oldEnabled=process.env.WARDROBE_VISION_ENABLED,oldKey=process.env.ARK_API_KEY;
  delete process.env.WARDROBE_VISION_ENABLED; delete process.env.ARK_API_KEY;
  const s=createServer(); s.listen(0,'127.0.0.1');await once(s,'listening');
  try {
    const r=await fetch(`http://127.0.0.1:${s.address().port}/v1/garments/analyze`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({base64})});
    assert.equal(r.status,503);
    assert.equal((await r.json()).error.code,'VISION_DISABLED');
  } finally {
    await new Promise(resolve=>s.close(resolve));
    if(oldEnabled===undefined)delete process.env.WARDROBE_VISION_ENABLED;else process.env.WARDROBE_VISION_ENABLED=oldEnabled;
    if(oldKey===undefined)delete process.env.ARK_API_KEY;else process.env.ARK_API_KEY=oldKey;
  }
});

test('Doubao malformed or truncated responses fail safely',async()=>{
  await assert.rejects(analyzeGarmentPhoto({base64,mime:'image/jpeg'},{key:'mock',fetchImpl:async()=>({ok:true,json:async()=>({choices:[{finish_reason:'length',message:{content:'{'}}]})})}),/数据格式不符合预期/);
});
