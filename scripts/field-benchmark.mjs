// Offline-only audit. This script never uploads or writes personal diary data.
// Example: npm run build:core && node scripts/field-benchmark.mjs path/to/private-export.json
import {readFileSync} from 'node:fs';
import {auditSavedThermalFeedback} from '../build/core/field-benchmark.js';
const input=process.argv[2];
if(!input){console.error('请指定本地反馈 JSON 文件路径（对象包含 thermal 数组）');process.exit(2);}
let records;
try{
  const parsed=JSON.parse(readFileSync(input,'utf8'));
  if(!parsed||!Array.isArray(parsed.thermal))throw new Error('缺少 thermal 数组');
  records=parsed.thermal;
}catch(e){console.error('读取失败：',e.message);process.exit(2);}
const report=auditSavedThermalFeedback(records);
console.log(JSON.stringify(report,null,2));
