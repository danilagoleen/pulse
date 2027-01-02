import {spawnSync} from 'node:child_process';import {mkdirSync,statSync} from 'node:fs';import {fileURLToPath} from 'node:url';import path from 'node:path';
if(process.platform==='darwin'){
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
 const target=process.env.TAURI_ENV_TARGET_TRIPLE || (process.arch==='arm64'?'aarch64-apple-darwin':'x86_64-apple-darwin');
 const targets=target==='universal-apple-darwin'?['aarch64-apple-darwin','x86_64-apple-darwin']:[target];
 const src=path.join(root,'src-tauri','surge-host','main.swift'),masterLoud=path.join(root,'src-tauri','surge-host','master_loud.swift');const dir=path.join(root,'src-tauri','binaries');mkdirSync(dir,{recursive:true});
 for(const triple of targets){
  if(!['aarch64-apple-darwin','x86_64-apple-darwin'].includes(triple)) throw Error('Unsupported macOS target '+triple);
  const out=path.join(dir,'pulse-au-host-'+triple);
  let stale=true;try{stale=statSync(out).mtimeMs<Math.max(statSync(src).mtimeMs,statSync(masterLoud).mtimeMs)}catch{}
  const clock=path.join(root,'src-tauri','surge-host','sample_clock.c'),clockHeader=path.join(root,'src-tauri','surge-host','sample_clock.h'),clockObj=out+'.clock.o';
 const c=path.join(root,'src-tauri','surge-host','meters.c'), header=path.join(root,'src-tauri','surge-host','meters.h'), obj=out+'.o';
 if(stale||statSync(c).mtimeMs>statSync(out).mtimeMs||statSync(header).mtimeMs>statSync(out).mtimeMs||statSync(clock).mtimeMs>statSync(out).mtimeMs||statSync(clockHeader).mtimeMs>statSync(out).mtimeMs||statSync(path.join(root,'src-tauri','surge-host','internal.c')).mtimeMs>statSync(out).mtimeMs){const target=(triple.startsWith('aarch64')?'arm64':'x86_64')+'-apple-macosx10.15';const cc=spawnSync('xcrun',['clang','-O2','-std=c11','-target',target,'-c',c,'-o',obj],{stdio:'inherit'});if(cc.status!==0)process.exit(cc.status||1);const intObj=out+'.internal.o';const ic=spawnSync('xcrun',['clang','-O3','-std=c11','-target',target,'-c',path.join(root,'src-tauri','surge-host','internal.c'),'-o',intObj],{stdio:'inherit'});if(ic.status!==0)process.exit(ic.status||1);const clk=spawnSync('xcrun',['clang','-O2','-std=c11','-target',target,'-c',clock,'-o',clockObj],{stdio:'inherit'});if(clk.status!==0)process.exit(clk.status||1);const r=spawnSync('xcrun',['swiftc','-O','-target',target,'-import-objc-header',header,src,masterLoud,obj,intObj,clockObj,'-o',out],{stdio:'inherit'});if(r.status!==0)process.exit(r.status||1);}
 }
}