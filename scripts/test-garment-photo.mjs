// Quick manual integration smoke test; reads an image and calls LOCAL Wearcast server.
import {readFile,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
const path=process.argv[2];
if(!path){console.error('用法: node scripts/test-garment-photo.mjs "C:\\path\\to\\image.jpg"');process.exit(2);}
const file=resolve(path);
const info=await stat(file);
if(info.size>4*1024*1024){console.error('图片超过 4MB');process.exit(2);}
const b64=(await readFile(file)).toString('base64');
let response;
try{
  response=await fetch('http://127.0.0.1:8787/v1/garments/analyze',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({base64:b64}),signal:AbortSignal.timeout(45000)
  });
}catch(e){console.error('无法连接本地 Wearcast 服务，请先运行 npm run server:',e.message);process.exit(1);}
const json=await response.json();
if(!response.ok){console.error('请求失败 HTTP',response.status,JSON.stringify(json.error,null,2));process.exit(1);}
console.log(JSON.stringify(json.suggestion,null,2));
