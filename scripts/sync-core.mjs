import fs from 'node:fs';import path from 'node:path';
for(const name of fs.readdirSync('core').filter(x=>x.endsWith('.ts')))
 fs.copyFileSync(path.join('core',name),path.join('entry/src/main/ets/domain',name));
console.log('Core sources copied to ArkTS domain folder');
