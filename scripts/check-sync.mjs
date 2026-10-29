import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let mismatches=[];
for(const name of fs.readdirSync(path.join(root,'core')).filter(x=>x.endsWith('.ts'))) {
 const a=fs.readFileSync(path.join(root,'core',name),'utf8');
 const b=fs.readFileSync(path.join(root,'entry/src/main/ets/domain',name),'utf8');
 if(a!==b)mismatches.push(name);
}
if(mismatches.length){console.error('ArkTS domain copies are out of sync:',mismatches.join(','));process.exit(1)}
console.log('ArkTS domain copies match core TypeScript sources');
