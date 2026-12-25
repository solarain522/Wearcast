import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {baseline,bundle,compile,read,sources} from './modules.mjs';

const output=new URL('../../build/outfit-lab.html',import.meta.url);
const modules=sources();
modules['./scenarios']=compile(read('scripts/outfit-lab/scenarios.mjs'));
let previous='null',version='工作区';
try {
  const git=args=>execFileSync('git',args,{encoding:'utf8',windowsHide:true}).trim();
  version=git(['log','-1','--format=%h','--','core/','entry/src/main/ets/domain/'])||version;
  if(git(['status','--porcelain','--','core/','entry/src/main/ets/domain/'])) version+=' + 本地修改';
  execFileSync('git',['cat-file','-e',baseline],{stdio:'ignore',windowsHide:true});
  previous=bundle(sources(true));
} catch(error) {
  console.warn('当前副本无法加载 899ffca，已禁用旧版对照：',error.message);
}
const script=`"use strict";\nconst load=${bundle(modules)}, historical=${previous}, revision=${JSON.stringify(version)};\n`+
  read('scripts/outfit-lab/app.js');
const html=read('scripts/outfit-lab/index.html')
  .replace('/*STYLE*/',()=>read('scripts/outfit-lab/style.css'))
  .replace('/*SCRIPT*/',()=>script.replace(/<\/script/gi,'<\\/script'));
mkdirSync(new URL('.',output),{recursive:true});
writeFileSync(output,html);
console.log(`离线测试台已生成，双击打开：${output.href}`);
