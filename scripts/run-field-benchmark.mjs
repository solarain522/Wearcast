#!/usr/bin/env node
// V2.4 local-only benchmark runner: no network, no photo access, no uploads.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluateFieldBenchmark} from '../build/core/field-benchmark.js';

const args=process.argv.slice(2);
if(args.includes('--help')||args.length===0){
  console.log('Usage: node scripts/run-field-benchmark.mjs --input path/to/dataset.json [--output path/to/report.json]');
  process.exit(args.includes('--help')?0:2);
}
const getArg=name=>{const i=args.indexOf(name);return i<0?null:args[i+1];};
const input=getArg('--input');
const output=getArg('--output');
if(!input||args.some(a=>!['--input','--output',input,output].includes(a))||
  args.some((x,i)=>['--input','--output'].includes(x)&&(!args[i+1]||args[i+1].startsWith('--')))){
  console.error('Specify --input and optionally --output');process.exit(2);
}
try {
  const parsed=JSON.parse(fs.readFileSync(path.resolve(input),'utf8'));
  const report=evaluateFieldBenchmark(parsed);
  if(output){fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});
    fs.writeFileSync(path.resolve(output),JSON.stringify(report,null,2)+'\n','utf8');}
  const h=report.holdout;
  console.log(`Data kind: ${report.dataKind}`);
  console.log(`Development: ${report.development.evaluated}/${report.development.records} evaluated`);
  console.log(`Holdout: ${h.evaluated}/${h.records} evaluated, ${h.excludedLowCompleteness} excluded (incomplete inputs)`);
  if(h.metrics){
    console.log(`Holdout ordinal MAE: ${h.metrics.ordinalMAE} (neutral baseline ${h.metrics.neutralBaselineMAE})`);
    console.log(`Participants: ${h.metrics.participants}; exact agreement: ${(h.metrics.exactAgreement*100).toFixed(1)}%`);
  } else console.log('No holdout metrics; collect and freeze an independent holdout split');
  if(report.dataKind==='synthetic') console.log('SYNTHETIC FIXTURE ONLY — not human validation');
  for(const w of report.warnings) console.warn('Warning:',w);
  if(output)console.log('Report written:',path.resolve(output));
} catch(e){console.error('Benchmark failed:',e instanceof Error?e.message:String(e));process.exit(1);}
