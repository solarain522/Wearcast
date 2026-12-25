import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

const root=new URL('../../',import.meta.url);
export const read=path=>readFileSync(new URL(path,root),'utf8');
const domain='entry/src/main/ets/domain/';
export const baseline='899ffcab6061a943f9c68f53495e8ff58e085cd7';
export function compile(text) {
  const result=ts.transpileModule(text,{reportDiagnostics:true,compilerOptions:{
    target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS
  }});
  if(result.diagnostics.length) throw new Error(result.diagnostics.map(d=>d.messageText).join('\n'));
  return result.outputText;
}
// The shipped domain is a flat directory of dependency-free TS modules.
// Bundle only local static relative imports; no file access or eval in the HTML.
export function sources(old=false) {
  const names=readdirSync(new URL(domain,root)).filter(n=>n.endsWith('.ts'));
  return Object.fromEntries(names.map(file=>{
    const source=old?execFileSync('git',['show',`${baseline}:core/${file}`],{cwd:root,encoding:'utf8',windowsHide:true}):
      read(domain+file);
    return ['./'+file.slice(0,-3),compile(source)];
  }));
}
export function loader(factories) {
  const modules=new Map();
  function load(name) {
    if(!Object.hasOwn(factories,name)) throw new Error(`未知模块：${name}`);
    if(!modules.has(name)) {
      const exports={};
      modules.set(name,exports);
      factories[name](exports,load);
    }
    return modules.get(name);
  }
  return load;
}
export function bundle(modules) {
  const entries=Object.entries(modules).map(([name,js])=>`${JSON.stringify(name)}:(exports,require)=>{\n${js}\n}`);
  return `(${loader.toString()})({${entries.join(',\n')}})`;
}
