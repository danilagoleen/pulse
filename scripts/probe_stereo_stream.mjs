import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_ENTRY||'playwright');
const root=process.cwd(),dir=mkdtempSync(path.join(tmpdir(),'pulse-stereo-'));
const out=path.join(dir,'module.js');
await build({stdin:{contents:"export {StereoBus,NativePcmSource} from './src/audio/StereoBus'; export {SynthEngine} from './src/audio/SynthEngine';",resolveDir:root},bundle:true,format:'esm',outfile:out});
const hosts=[];
class Host{
 constructor(i){this.proc=spawn(path.resolve(root,'src-tauri/binaries/pulse-au-host-'+(process.arch==='arm64'?'aarch64':'x86_64')+'-apple-darwin'),['--pcm','--sample-rate=48000'],{stdio:['pipe','pipe','ignore']});this.pending=[];this.queue=Promise.resolve();const lines=createInterface({input:this.proc.stdout});lines.on('line',line=>{if(line.startsWith('PULSE_AU ')){const r=this.pending.shift();if(r)r(JSON.parse(line.slice(9)));}});this.ready=new Promise(res=>this.pending.push(res));this.proc.on('exit',()=>{this.pending.splice(0).forEach(r=>r({ok:false,error:'host closed'}));});}
 send(cmd){const p=this.queue.then(()=>new Promise((res,rej)=>{this.pending.push(r=>r.ok?res(r):rej(Error(r.error)));this.proc.stdin.write(JSON.stringify(cmd)+'\n');}));this.queue=p.catch(()=>{});return p;}
 async init(i){const ready=await this.ready;if(!ready.ready)throw Error('not ready');await this.send({op:'preset',index:i%5});await this.send({op:'master',level:1,muted:false});}
 async close(){try{await this.send({op:'shutdown'});}catch{}this.proc.kill();}
}
let browser,server;
try{
 for(let i=0;i<11;i++){const h=new Host(i);hosts.push(h);await h.init(i);}
 server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');if(u.pathname==='/module.js'){res.setHeader('Content-Type','text/javascript');res.end(readFileSync(out));}else if(u.pathname==='/pulse-audio-worklet.js'){res.setHeader('Content-Type','text/javascript');res.end(readFileSync('public/pulse-audio-worklet.js'));}else if(u.pathname==='/cmd'){const i=Number(u.searchParams.get('i'));const data=JSON.parse(u.searchParams.get('cmd'));const r=await hosts[i].send(data);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(r));}else if(u.pathname==='/pcm'){const i=Number(u.searchParams.get('i'));const r=await hosts[i].send({op:'render_pcm',frames:Number(u.searchParams.get('n'))});const data=Buffer.from(r.pcm,'base64');res.setHeader('Content-Type','application/octet-stream');res.end(data);}else{res.setHeader('Content-Type','text/html');res.end('<html><body><button id="go">Start</button></body></html>');}}catch(e){res.statusCode=500;res.end(String(e));}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
 for(const count of [2,12]){
  await Promise.all(hosts.map((h,i)=>h.send({op:'preset',index:count===2?3:i%5})));
  const p=await browser.newPage();const errors=[];p.on('pageerror',e=>errors.push(String(e)));await p.goto('http://127.0.0.1:'+server.address().port);
  const result=await p.evaluate(async count=>{const {StereoBus,NativePcmSource,SynthEngine}=await import('/module.js');const ctx=new AudioContext({sampleRate:48000});const bus=new StereoBus(ctx,count);await bus.ready;bus.setMaster(.5,false);const n=count-1,sources=[];const failures=[];
    for(let i=0;i<n;i++){bus.setPan(i,i%2===0?-1:1);bus.setTrackLevel(i,.3,false);const src=new NativePcmSource(ctx,bus.input(i),async frames=>{const r=await fetch('/pcm?i='+i+'&n='+frames);if(!r.ok)throw Error(await r.text());return r.arrayBuffer()},e=>failures.push(e));await src.start();src.setGain(1,false);sources.push(src);}
    bus.setPan(n,1);bus.setTrackLevel(n,.3,false);const synth=new SynthEngine(ctx,bus.internalInput(n));await new Promise(r=>setTimeout(r,150));synth.setMasterOutput(1,false);synth.setToneParameters({attack:.005,release:.01},synth.getToneDefaults());synth.start();await ctx.resume();await Promise.all(sources.map(s=>s.waitReady()));await new Promise(r=>setTimeout(r,150));const trigger=ctx.currentTime;const notes=sources.map((src,i)=>fetch('/cmd?i='+i+'&cmd='+encodeURIComponent(JSON.stringify({op:'note',note:count===2?65:48+i,velocity:80,atFrame:src.eventFrame()}))));synth.holdNoteFromMidi(65);await Promise.all(notes);await new Promise(r=>setTimeout(r,2000));
    const first=bus.reading,healthStart=sources.map(s=>s.underrunFrames);await new Promise(r=>setTimeout(r,5000));const reading=bus.reading,healthEnd=sources.map(s=>s.underrunFrames);const onsets=reading?.tracks.map(t=>t.onsetFrame);const measured={count,trigger,onsets,onsetSpreadMs:count===2&&onsets?Math.abs(onsets[0]-onsets[1])/48:null,contextState:ctx.state,reading,healthStart,healthEnd,blocks:sources.map(s=>s.blocksReceived),queued:sources.map(s=>s.queuedFrames),delta:healthEnd.map((x,i)=>x-healthStart[i]),failures};sources.forEach(s=>s.stop());synth.dispose();bus.dispose();await ctx.close();return measured;
  },count);console.log(JSON.stringify({result,errors}));await p.close();
  if(!result.reading||result.failures.length||errors.length)throw Error('no real read');if(result.delta.some(n=>n>0))throw Error('PCM underrun after warmup');
  if(count===2){const tracks=result.reading.tracks;if(!(tracks[0].peakL>.0001&&tracks[0].peakR<.0001&&tracks[1].peakR>.0001&&tracks[1].peakL<.0001))throw Error('pan or mixing failed');}
 }
}finally{if(browser)await browser.close();if(server)server.close();await Promise.all(hosts.map(h=>h.close()));rmSync(dir,{recursive:true,force:true});}
