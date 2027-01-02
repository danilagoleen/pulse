// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../App';

const notes=vi.hoisted(()=>({pulse:vi.fn(),hold:vi.fn(),release:vi.fn(),lane:vi.fn(),mix:vi.fn(),fx:vi.fn(),instances:0,native:false,failLayout:false,liveVoice:false,voiceResult:null as any,projectReplies:new Map<string,unknown>(),clockFrame:0,phase:null as any,gesture:null as null|((s:any)=>void),eventHandlers:new Map<string,(e:any)=>void>()}));
// UI/controller contract against the current native layer boundary. Native IPC
// serialization and audio itself are verified separately (native_internal_layer.test.ts
// and scripts/test_native_fastmeters.py).
vi.mock('../audio/SynthEngine',()=>({DEFAULT_MASTER_OUTPUT:.25}));
vi.mock('../audio/NativeInternalLayer',()=>({nativeInternalPreset:(i:number)=>i,nativeInternalDefaults:()=>({attack:.2,decay:.3,sustain:.8,release:.4,cutoff:.5,resonance:.1,gain:.4}),NativeInternalLayer:class{
  constructor(readonly id:number,readonly enabled:boolean){notes.instances++;}
  ready(){return Promise.resolve();} pan(){} adoptPrepared(){}
  getPresetNames(){return ['Test'];} getCurrentPresetIndex(){return 0;} setPresetByIndex(){return 0;} getToneDefaults(){return {attack:.2,decay:.3,sustain:.8,release:.4,cutoff:.5,resonance:.1,gain:.4};} setToneParameters(p:any){notes.fx(this.id,p);} releaseNote(){notes.release();} start(){} stop(){} setMasterOutput(level:number,muted:boolean){notes.mix(this.id,level,muted);} holdNoteFromMidi(n:number){notes.hold(n);notes.lane(this.id,n);} triggerRhythmicPulse(n:number){notes.pulse(n);notes.lane(this.id,n);}
  getCurrentAdsr(){return {attack:.1,decay:.2,sustain:.5,release:.3};} dispose(){}
}}));
vi.mock('../vision/HandTracker',()=>({HandTracker:class{setHandMode(){} dispose(){} stop(){} async prewarm(){return true;} async initialize(_video:unknown,_canvas:unknown,cb:(s:any)=>void){notes.gesture=cb;} async start(){}}}));
vi.mock('../audio/ExternalMidiLayer',()=>({ExternalMidiLayer:class{
  async initialize(){return false;} isReady(){return false;} stopAll(){}
}}));
vi.mock('../audio/KeyDetector',()=>({KeyDetector:class{setSensitivity(){} stop(){}}}));
vi.mock('../audio/SmartAudioEngine',()=>({SmartAudioEngine:class{setSensitivity(){} stop(){}}}));
vi.mock('../music/personalizationSettings',()=>({readPersonalizationEnabled:()=>false,setPersonalizationEnabledStorage:vi.fn()}));
vi.mock('@tauri-apps/api/core',()=>({isTauri:()=>notes.native,invoke:vi.fn(async(op:string,args?:any)=>op.startsWith('project_')?(notes.projectReplies.get(op)??null):op==='pulse_transport_action'&&args?.command?.op==='configure_engines'&&notes.failLayout?Promise.reject('candidate failed'):op==='pulse_transport_action'&&args?.command?.op==='configure_engines'?{ok:true,ready:true,masterLoudAvailable:true,presets:['Silk Lead','Ladder Bass','Slow Bloom','Glass Pluck','FM Glimmer'],pluginCatalogs:{dexed:{presets:Array.from({length:32},(_,i)=>'Dexed '+i)}},layout:args.command.layout.map((l:any)=>l.engine),lanePresets:args.command.layout.map((l:any)=>l.preset),liveVoiceTracks:notes.liveVoice?args.command.layout.flatMap((l:any,i:number)=>l.engine==='surge'?[i]:[]):[]}:op==='pulse_transport_action'&&args?.command?.op==='master_loud'?{ok:true,enabled:args.command.enabled}:op==='pulse_transport_action'&&String(args?.command?.op).startsWith('voice_')?notes.voiceResult:op==='pulse_transport_action'&&args?.command?.op==='transport_batch_start'?{ok:true,frame:notes.clockFrame+2048+(args.command.countIn?96000:0),armedFrame:notes.clockFrame,countInFrames:args.command.countIn?96000:0,rate:48000,tracks:args.command.plans.map((p:any)=>p.track)}:op==='pulse_native_meters'?{clockFrame:notes.clockFrame,transport:notes.phase,tracks:[],master:null}:({ok:true,frame:notes.clockFrame,spectral_events_count:0,plugins:[]}))}));
vi.mock('@tauri-apps/api/event',()=>({listen:vi.fn(async(name:string,handler:(e:any)=>void)=>{notes.eventHandlers.set(name,handler);return ()=>{notes.eventHandlers.delete(name)}}),emitTo:vi.fn(async()=>{})}));
vi.mock('../views/DevPanelView',()=>({DevPanelView:({onToggleView}:{onToggleView:()=>void})=><button onClick={onToggleView}>Back to A2</button>}));
afterEach(()=>{cleanup();localStorage.clear();vi.useRealTimers();vi.clearAllMocks();notes.instances=0;notes.native=false;notes.failLayout=false;notes.liveVoice=false;notes.voiceResult=null;notes.projectReplies.clear();notes.clockFrame=0;notes.phase=null;notes.gesture=null;notes.eventHandlers.clear();});

describe('sole performance view',()=>{
  it.each(['v2','v3','a2','unknown'])('starts A2 with stored preference %s and clears only obsolete choice',async(saved)=>{
    localStorage.setItem('pulse.performance.variant.a2',saved);
    localStorage.setItem('unrelated','keep');
    await act(async()=>{render(<App/>);});
    expect(screen.getByTestId('harmony-wheel')).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Legacy'})).toBeNull();
    expect(localStorage.getItem('pulse.performance.variant.a2')).toBeNull();
    expect(localStorage.getItem('unrelated')).toBe('keep');
    fireEvent.keyDown(window,{key:'d'});
    expect(screen.getByRole('button',{name:'Back to A2'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Back to A2'}));
    expect(screen.getByTestId('harmony-wheel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Advanced controls'}));
    expect(screen.getByRole('button',{name:'Back to A2'})).toBeTruthy();
  });
});

it('plays stored role gesture through the live ARP, and changing Pattern and Key does not rewrite the recording',async()=>{
 vi.useFakeTimers();
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.01,y:.85,isPinching:true},fx:null},{t:12,notes:null,fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 await act(async()=>{render(<App/>);});
 fireEvent.change(screen.getByLabelText('ARP Pattern'),{target:{value:'up'}});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 act(()=>vi.advanceTimersByTime(300));
 const first=notes.pulse.mock.calls.map(c=>c[0]);expect(first.length).toBeGreaterThanOrEqual(3);expect(new Set(first).size).toBeGreaterThan(1);
 fireEvent.change(screen.getByLabelText('ARP Pattern'),{target:{value:'pulse'}});
 fireEvent.click(screen.getByRole('button',{name:/^2B /}));
 const count=notes.pulse.mock.calls.length;act(()=>vi.advanceTimersByTime(400));
 const second=notes.pulse.mock.calls.slice(count+1).map(c=>c[0]);expect(second.length).toBeGreaterThanOrEqual(2);expect(new Set(second).size).toBe(1);expect(second[0]).not.toBe(first[0]);
 act(()=>fireEvent.click(screen.getByRole('button',{name:'Stop gesture loop'})));const stopped=notes.pulse.mock.calls.length;act(()=>vi.advanceTimersByTime(500));expect(notes.pulse.mock.calls.length).toBe(stopped);expect(localStorage.getItem('pulse.gesture.sequence.v1')).toBe(JSON.stringify(seq));
});

it('plays two independently pitched/voiced tracks; selecting and changing ARP affects only active track',async()=>{
 vi.useFakeTimers();const {DEFAULT_TONE_SETTINGS}=await import('../audio/ToneControls');const {DEFAULT_ARP}=await import('../audio/ArpControls');
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.01,y:.85,isPinching:true},fx:null}]};
 const d=(octave:number)=>({sequence:seq,engine:'internal',tone:{...DEFAULT_TONE_SETTINGS,octave},arp:DEFAULT_ARP,level:1,muted:false,solo:false});
 localStorage.setItem('pulse.two-track-deck.v1',JSON.stringify([d(0),d(1)]));
 await act(async()=>{render(<App/>);});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 act(()=>vi.advanceTimersByTime(280));
 let calls=notes.lane.mock.calls;
 expect(calls.some(c=>c[0]===0)).toBe(true);expect(calls.some(c=>c[0]===1)).toBe(true);
 expect(calls.find(c=>c[0]===1)![1]-calls.find(c=>c[0]===0)![1]).toBe(12);
 expect(notes.mix.mock.calls).toContainEqual([0,.25/12,false]);expect(notes.mix.mock.calls).toContainEqual([1,.25/12,false]);
 const lastMix=(id:number)=>notes.mix.mock.calls.filter(c=>c[0]===id).at(-1);const mix0=lastMix(0),mix1=lastMix(1);
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'11'}});});expect(lastMix(0)).toEqual(mix0);expect(lastMix(1)).toEqual(mix1);
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'1'}});});
 fireEvent.change(screen.getByLabelText('ARP Pattern'),{target:{value:'up'}});
 const before=calls.length;act(()=>vi.advanceTimersByTime(420));calls=notes.lane.mock.calls.slice(before);
 expect(new Set(calls.filter(c=>c[0]===0).map(c=>c[1])).size).toBe(1);expect(new Set(calls.filter(c=>c[0]===1).map(c=>c[1])).size).toBeGreaterThan(1);
 fireEvent.click(screen.getByRole('button',{name:'Solo selected track'}));expect(notes.mix.mock.calls.some(c=>c[0]===0&&c[2]===true)).toBe(true);
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'0'}});});expect((screen.getByLabelText('ARP Pattern') as HTMLSelectElement).value).toBe('pulse');
 act(()=>fireEvent.click(screen.getByRole('button',{name:'Stop gesture loop'})));const count=notes.lane.mock.calls.length;act(()=>vi.advanceTimersByTime(1000));expect(notes.lane.mock.calls.length).toBe(count);
 // Diagnostic build keeps the original gesture deck immutable; the changed ARP
 // is live session state, not a committed project change.
 const saved=JSON.parse(localStorage.getItem('pulse.two-track-deck.v1')!);expect(saved[0]).toEqual(d(0));expect(saved[1]).toEqual(d(1));expect(localStorage.getItem('pulse.track-deck.v2')).toBeNull();
});
it('Overdub into empty track 2 while track 1 plays, without stopping the first track',async()=>{
 vi.useFakeTimers();const seq={version:1,length:16,frames:[{t:0,notes:{x:.01,y:.85,isPinching:true},fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 const g=vi.fn(async()=>({id:'test',getTracks:()=>[{stop:vi.fn()}]}));
 const prior=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:g},configurable:true});
 const video=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 try{
 await act(async()=>{render(<App/>);});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});act(()=>vi.advanceTimersByTime(200));
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'1'}});});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Start camera'}));});
 expect(notes.gesture).not.toBeNull();
 act(()=>notes.gesture?.({leftHand:{x:.4,y:.85,z:0,isPinching:true},rightHand:null}));
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'}));});
 const count=notes.lane.mock.calls.length;act(()=>{vi.advanceTimersByTime(250);notes.gesture?.({leftHand:{x:.7,y:.85,z:0,isPinching:true},rightHand:null});vi.advanceTimersByTime(200);});
 expect(notes.lane.mock.calls.slice(count).some(c=>c[0]===0)).toBe(true);expect(notes.lane.mock.calls.slice(count).some(c=>c[0]===1)).toBe(true);
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'}));});
 const saved=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).tracks;expect(saved[0].sequence).toEqual(seq);expect(saved[1].sequence.frames.some((f:any)=>f.notes?.isPinching)).toBe(true);
 act(()=>fireEvent.click(screen.getByRole('button',{name:'Stop gesture loop'})));
 }finally{video.mockRestore();if(prior)Object.defineProperty(navigator,'mediaDevices',prior);else delete (navigator as any).mediaDevices;}
});

it('keeps recorded NOTES playing while selected live FX overrides recorded FX, Hold freezes it and Preview cannot stop playback',async()=>{
 vi.useFakeTimers();
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.01,y:.85,isPinching:true},fx:{x:.5,y:.1,isPinching:false}}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 const prior=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:vi.fn(async()=>({id:'test',getTracks:()=>[{stop:vi.fn()}]}))},configurable:true});
 const video=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 try{
 await act(async()=>{render(<App/>);});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));fireEvent.click(screen.getByRole('button',{name:'Start camera'}));});
 act(()=>vi.advanceTimersByTime(300));
 const before=notes.lane.mock.calls.length;
 act(()=>{for(let i=0;i<12;i++){notes.gesture?.({leftHand:{x:.9,y:.85,z:0,isPinching:true},rightHand:{x:.5,y:.9,z:0,isPinching:false}});vi.advanceTimersByTime(20);}});
 const last=notes.fx.mock.calls.filter(c=>c[0]===0&&c[1].cutoff!==undefined).at(-1)![1].cutoff;
 expect(last).toBeLessThan(.15);
 expect(notes.lane.mock.calls.slice(before).length).toBeGreaterThan(0);
 expect(new Set(notes.lane.mock.calls.filter(c=>c[0]===0).map(c=>c[1])).size).toBe(1);
 expect((screen.getByRole('button',{name:'Preview note'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Preview note'}));
 expect(screen.getByRole('button',{name:'Play gesture loop'}).getAttribute('aria-pressed')).toBe('true');
 fireEvent.click(screen.getByRole('button',{name:'FX Hold'}));
 const count=notes.fx.mock.calls.length;
 act(()=>{notes.gesture?.({leftHand:null,rightHand:{x:.5,y:.1,z:0,isPinching:false}});vi.advanceTimersByTime(300);});
 expect(notes.fx.mock.calls.length).toBe(count);
 expect(screen.getByRole('button',{name:'Play gesture loop'}).getAttribute('aria-pressed')).toBe('true');
 expect(localStorage.getItem('pulse.gesture.sequence.v1')).toBe(JSON.stringify(seq));
 }finally{video.mockRestore();if(prior)Object.defineProperty(navigator,'mediaDevices',prior);else delete (navigator as any).mediaDevices;}
});

it('[diagnostic read-only migration] loads four saved tracks as twelve, retains lengths and saves only mix overlay',async()=>{
 vi.useFakeTimers();
 const {DEFAULT_TONE_SETTINGS}=await import('../audio/ToneControls');const {DEFAULT_ARP}=await import('../audio/ArpControls');
 const d=(i:number)=>({sequence:{version:1,length:[16,15,32,256][i%4],frames:[{t:0,notes:{x:.1+i*.03,y:.85,isPinching:true},fx:null}]},engine:'internal',tone:{...DEFAULT_TONE_SETTINGS,octave:0},arp:DEFAULT_ARP,level:1,muted:false,solo:false});
 const old=Array.from({length:4},(_,i)=>d(i));localStorage.setItem('pulse.two-track-deck.v1',JSON.stringify(old));
 await act(async()=>{render(<App/>);});
 expect(screen.getByLabelText('Active track').querySelectorAll('option').length).toBe(12);
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'11'}});});
 fireEvent.keyDown(screen.getByLabelText('Track gain'),{key:'PageDown'});fireEvent.keyDown(screen.getByLabelText('Track gain'),{key:'PageDown'});for(let i=0;i<5;i++)fireEvent.keyDown(screen.getByLabelText('Track gain'),{key:'ArrowDown'});
 const {initialDeck}=await import('../music/TrackDeck');const {applyDiagnosticMixer}=await import('../music/DiagnosticMixerSettings');
 const saved=applyDiagnosticMixer(initialDeck());
 expect(saved.length).toBe(12);expect(saved[11].level).toBe(.75);expect(saved[11].sequence).toBeNull();
 for(let i=0;i<4;i++)expect(saved[i].sequence).toEqual(old[i].sequence);
 expect(localStorage.getItem('pulse.two-track-deck.v1')).toBe(JSON.stringify(old));
 expect(localStorage.getItem('pulse.track-deck.v2')).toBeNull();
});
it('twelve tracks run concurrently and their independent stored lengths and mix survive selection',async()=>{
 vi.useFakeTimers();
 const {DEFAULT_TONE_SETTINGS}=await import('../audio/ToneControls');const {DEFAULT_ARP}=await import('../audio/ArpControls');
 const d=(i:number)=>({sequence:{version:1,length:i+13,frames:[{t:0,notes:{x:.1+i*.03,y:.85,isPinching:true},fx:null}]},engine:'internal',tone:DEFAULT_TONE_SETTINGS,arp:DEFAULT_ARP,level:1,muted:false,solo:false});
 const old=Array.from({length:12},(_,i)=>d(i));localStorage.setItem('pulse.track-deck.v2',JSON.stringify(old));
 await act(async()=>{render(<App/>);});await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 act(()=>vi.advanceTimersByTime(500));
 expect(new Set(notes.lane.mock.calls.map(c=>c[0])).size).toBe(12);
 for(let i=0;i<12;i++)expect(notes.mix.mock.calls).toContainEqual([i,.25/12,false]);
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'11'}});});
 expect((screen.getByLabelText('Sequence length') as HTMLSelectElement).value).toBe('24');
 fireEvent.click(screen.getByRole('button',{name:'Solo selected track'}));expect(notes.mix.mock.calls.some(c=>c[0]===0&&c[2]===true)).toBe(true);
 expect(screen.getByRole('button',{name:'Solo selected track'}).getAttribute('aria-pressed')).toBe('true');
 const soloWarning=screen.getByLabelText('Solo: 1 selected tracks · Track 12');
 expect(soloWarning.textContent).toBe('S12');expect(soloWarning.getAttribute('data-active')).toBe('true');
 expect(soloWarning.getAttribute('title')).toBe('Solo: Track 12');
 expect((screen.getByLabelText('Active track') as HTMLSelectElement).selectedOptions[0].textContent).toMatch(/^Track 12(?: · saved| ▶)?$/);
 const {initialDeck}=await import('../music/TrackDeck');const {applyDiagnosticMixer}=await import('../music/DiagnosticMixerSettings');
 const saved=applyDiagnosticMixer(initialDeck());expect(saved[11].solo).toBe(true);
 expect(saved.map(t=>t.sequence!.length)).toEqual(old.map(t=>t.sequence.length));
 expect(localStorage.getItem('pulse.track-deck.v2')).toBe(JSON.stringify(old));
 act(()=>fireEvent.click(screen.getByRole('button',{name:'Stop gesture loop'})));const count=notes.lane.mock.calls.length;act(()=>vi.advanceTimersByTime(500));expect(notes.lane.mock.calls.length).toBe(count);
});

it('starts stored lanes with REC from Stop without changing mute or solo, and persists independent playback Length',async()=>{
 vi.useFakeTimers();const {DEFAULT_TONE_SETTINGS}=await import('../audio/ToneControls');const {DEFAULT_ARP}=await import('../audio/ArpControls');
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.1,y:.85,isPinching:true},fx:null}]};
 const d=()=>({sequence:seq,engine:'internal',tone:DEFAULT_TONE_SETTINGS,arp:DEFAULT_ARP,level:1,muted:false,solo:false});
 localStorage.setItem('pulse.track-deck.v2',JSON.stringify([d(),d()]));
 const prior=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:vi.fn(async()=>({id:'test',getTracks:()=>[{stop:vi.fn()}]}))},configurable:true});
 const video=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 try{
 await act(async()=>{render(<App/>);});
 fireEvent.change(screen.getByLabelText('Sequence length'),{target:{value:'32'}});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 expect((screen.getByLabelText('Sequence length') as HTMLSelectElement).value).toBe('32');
 act(()=>fireEvent.click(screen.getByRole('button',{name:'Stop gesture loop'})));
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'1'}});fireEvent.click(screen.getByRole('button',{name:'Start camera'}));});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'}));});act(()=>{notes.gesture?.({leftHand:{x:.4,y:.85,z:0,isPinching:true},rightHand:null});vi.advanceTimersByTime(300);});
 expect(screen.getByRole('option',{name:/Track 1.*▶/})).toBeTruthy();expect(screen.getByRole('option',{name:/Track 2.*REC/})).toBeTruthy();
 expect(notes.lane.mock.calls.some(c=>c[0]===0)).toBe(true);
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'}));});
 const saved=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).tracks;expect(saved[0].sequence).toEqual(seq);expect(saved[0].length).toBe(32);expect(saved.every((t:any)=>!t.solo&&!t.muted)).toBe(true);
 }finally{video.mockRestore();if(prior)Object.defineProperty(navigator,'mediaDevices',prior);else delete (navigator as any).mediaDevices;}
});

// The release cannot be accepted while these project-writing obligations are disabled.

it('migrated project saves independent ARP and length in a new deck without rewriting its source',async()=>{
 const {DEFAULT_TONE_SETTINGS}=await import('../audio/ToneControls');const {DEFAULT_ARP}=await import('../audio/ArpControls');
 const {initialDeck,NATIVE_DECK_KEY}=await import('../music/TrackDeck');
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.1,y:.5,isPinching:true},fx:null}]};
 const tracks=Array.from({length:2},()=>({sequence:seq,engine:'internal',tone:DEFAULT_TONE_SETTINGS,arp:DEFAULT_ARP,level:1,muted:false,solo:false}));
 const raw=JSON.stringify(tracks);localStorage.setItem('pulse.two-track-deck.v1',raw);
 await act(async()=>{render(<App/>);});
 fireEvent.change(screen.getByLabelText('Sequence length'),{target:{value:'64'}});
 fireEvent.change(screen.getByLabelText('ARP Pattern'),{target:{value:'up'}});
 const saved=initialDeck();expect(saved).toHaveLength(12);expect(saved[0].length).toBe(64);expect(saved[0].arp.pattern).toBe('up');
 expect(saved[1].sequence).toEqual(seq);expect(saved[1].arp).toEqual(DEFAULT_ARP);
 expect(localStorage.getItem('pulse.two-track-deck.v1')).toBe(raw);
 expect(localStorage.getItem('pulse.track-deck.v2')).toBeNull();expect(localStorage.getItem(NATIVE_DECK_KEY)).toBeTruthy();
});


it('native playing lane auditions NOTES before REC, debounces a missing frame and returns without changing the pattern',async()=>{
 vi.useFakeTimers();notes.native=true;
 const {invoke}=await import('@tauri-apps/api/core');
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.01,y:.85,isPinching:true},fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 const prior=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:vi.fn(async()=>({id:'test',getTracks:()=>[{stop:vi.fn()}]}))},configurable:true});
 const video=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 const commands=()=>vi.mocked(invoke).mock.calls.flatMap(([op,args])=>op==='pulse_transport_action'&&(args as any)?.command?.op==='transport_live'?[(args as any).command]:[]);
 const gesture=(pinch:boolean)=>({leftHand:{x:.9,y:.5,z:0,isPinching:pinch},rightHand:null});
 const absent={leftHand:null,rightHand:null};
 try{
  await act(async()=>{render(<App/>);});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));fireEvent.click(screen.getByRole('button',{name:'Start camera'}));});
  act(()=>notes.gesture?.(gesture(false)));
  expect(commands().at(-1)?.mode).toBe(1);expect(screen.getByText(/LIVE TAKEOVER/)).toBeTruthy();
  act(()=>notes.gesture?.(gesture(true)));
  expect(commands().at(-1)?.mode).toBe(2);expect(commands().at(-1)?.track).toBe(0);expect(screen.getByTestId('live-note-stripe')).toBeTruthy();
  act(()=>notes.gesture?.(absent));expect(commands().at(-1)?.mode).toBe(2);
  act(()=>notes.gesture?.(gesture(true)));expect(commands().at(-1)?.mode).toBe(2);
  act(()=>{notes.gesture?.(absent);notes.gesture?.(absent);});
  expect(commands().at(-1)?.mode).toBe(0);expect(screen.queryByText(/LIVE TAKEOVER/)).toBeNull();
  expect(notes.lane).not.toHaveBeenCalled();
  expect(localStorage.getItem('pulse.gesture.sequence.v1')).toBe(JSON.stringify(seq));
  act(()=>notes.gesture?.(gesture(true)));
  await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'11'}});});
  expect(commands().at(-1)?.mode).toBe(0);expect(commands().at(-1)?.track).toBe(0);
 }finally{video.mockRestore();if(prior)Object.defineProperty(navigator,'mediaDevices',prior);else delete (navigator as any).mediaDevices;}
});

it('native REC starts during existing live audition without retrigger, replaces traversed phase only, publishes and restores the new pattern',async()=>{
 vi.useFakeTimers();notes.native=true;
 const {invoke}=await import('@tauri-apps/api/core');
 const {frameAt}=await import('../music/GestureLoop');
 const {initialDeck,NATIVE_DECK_KEY}=await import('../music/TrackDeck');
 const source={version:1,length:16,frames:[{t:0,notes:{x:.1,y:.5,isPinching:true},fx:null},{t:4,notes:{x:.4,y:.5,isPinching:true},fx:null},{t:8,notes:{x:.8,y:.5,isPinching:true},fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(source));
 const prior=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:vi.fn(async()=>({id:'test',getTracks:()=>[{stop:vi.fn()}]}))},configurable:true});
 const video=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 const commands=()=>vi.mocked(invoke).mock.calls.flatMap(([op,args])=>op==='pulse_transport_action'?[(args as any).command]:[]);
 const gesture=(x:number)=>({leftHand:{x,y:.5,z:0,isPinching:true},rightHand:null});
 const phase=async(position:number,epoch=1)=>{notes.phase=[{position,cycle:0,length:16,epoch,note:60,bpm:120}];await act(async()=>{vi.advanceTimersByTime(35);});};
 try{
  await act(async()=>{render(<App/>);});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));fireEvent.click(screen.getByRole('button',{name:'Start camera'}));});
  await phase(2);act(()=>notes.gesture?.(gesture(.9)));expect(localStorage.getItem(NATIVE_DECK_KEY)).toBeNull();
  await phase(3);const count=commands().filter(c=>c.op==='transport_live').length;
  act(()=>fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'})));
  expect(commands().filter(c=>c.op==='transport_live')).toHaveLength(count);
  expect(screen.getByRole('button',{name:'Record gesture loop'}).getAttribute('aria-pressed')).toBe('true');
  await phase(4);act(()=>notes.gesture?.(gesture(.7)));await phase(5);
  act(()=>fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'})));
  expect(screen.getByRole('button',{name:'Record gesture loop'}).getAttribute('aria-pressed')).toBe('false');
  const saved=initialDeck()[0].sequence!;
  expect(frameAt(saved.frames,2.5).notes?.x).toBe(.1);
  expect(frameAt(saved.frames,3.5).notes?.x).toBe(.9);
  expect(frameAt(saved.frames,4.5).notes?.x).toBe(.7);
  expect(frameAt(saved.frames,8.5).notes?.x).toBe(.8);
  expect(localStorage.getItem('pulse.gesture.sequence.v1')).toBe(JSON.stringify(source));
  const absent={leftHand:null,rightHand:null};
  act(()=>{notes.gesture?.(absent);notes.gesture?.(absent);});
  expect(commands().filter(c=>c.op==='transport_live').at(-1)?.mode).toBe(1);
  await phase(5.5);const plan=commands().filter(c=>c.op==='transport_plan').at(-1)!;
  expect(plan.epoch).toBe(2);expect(plan.startFrame).toBeGreaterThan(0);
  await phase(5.8,2);
  expect(commands().filter(c=>c.op==='transport_live').at(-1)?.mode).toBe(0);
  expect(commands().filter(c=>c.op==='transport_stop')).toHaveLength(0);
 }finally{video.mockRestore();if(prior)Object.defineProperty(navigator,'mediaDevices',prior);else delete (navigator as any).mediaDevices;}
});

it('empty native recording lane starts on the running ensemble phase and saves without stopping other tracks',async()=>{
 vi.useFakeTimers();notes.native=true;
 const {invoke}=await import('@tauri-apps/api/core');const {initialDeck}=await import('../music/TrackDeck');
 const source={version:1,length:16,frames:[{t:0,notes:{x:.1,y:.5,isPinching:true},fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(source));
 const prior=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:vi.fn(async()=>({id:'test',getTracks:()=>[{stop:vi.fn()}]}))},configurable:true});
 const video=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 const commands=()=>vi.mocked(invoke).mock.calls.flatMap(([op,args])=>op==='pulse_transport_action'?[(args as any).command]:[]);
 const gesture=(x:number)=>({leftHand:{x,y:.5,z:0,isPinching:true},rightHand:null});
 try{
  await act(async()=>{render(<App/>);});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));fireEvent.click(screen.getByRole('button',{name:'Start camera'}));});
  await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'1'}});});
  notes.clockFrame=31288;act(()=>notes.gesture?.(gesture(.5)));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'}));});
  const plan=commands().filter(c=>c.op==='transport_plan'&&c.track===1).at(-1)!;expect(plan.initialPhase).toBeGreaterThan(0);
  notes.phase=[{position:plan.initialPhase+.4,cycle:0,length:16,epoch:1,note:60,bpm:120},{position:plan.initialPhase+.4,cycle:0,length:16,epoch:2,note:65,bpm:120}];
  await act(async()=>{vi.advanceTimersByTime(35);});act(()=>notes.gesture?.(gesture(.7)));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'}));});
  expect(initialDeck()[0].sequence).toEqual(source);expect(initialDeck()[1].sequence?.frames.some(f=>f.notes?.x===.7)).toBe(true);
  expect(commands().filter(c=>c.op==='transport_stop')).toHaveLength(0);
 }finally{video.mockRestore();if(prior)Object.defineProperty(navigator,'mediaDevices',prior);else delete (navigator as any).mediaDevices;}
});

it('native PLAY keeps Length editable and adopts only selected lane at its old cycle boundary, preserving other lanes and source gestures',async()=>{
 vi.useFakeTimers();notes.native=true;
 const {invoke}=await import('@tauri-apps/api/core');
 const {initialDeck}=await import('../music/TrackDeck');
 const {DEFAULT_TONE_SETTINGS}=await import('../audio/ToneControls');
 const {DEFAULT_ARP}=await import('../audio/ArpControls');
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.5,isPinching:true},fx:null},{t:12,notes:null,fx:null}]};
 const lanes=[16,32].map(length=>({sequence:{...seq,length},engine:'internal',tone:DEFAULT_TONE_SETTINGS,arp:DEFAULT_ARP,level:1,muted:false,solo:false}));
 const original=JSON.stringify(lanes);localStorage.setItem('pulse.track-deck.v2',original);
 const commands=()=>vi.mocked(invoke).mock.calls.flatMap(([op,args])=>op==='pulse_transport_action'?[(args as any).command]:[]);
 const phase=(length:number,epoch:number,position:number,cycle=0)=>({position,cycle,length,epoch,note:60,bpm:120});
 const settle=async()=>{await act(async()=>{vi.advanceTimersByTime(35);});};
 await act(async()=>{render(<App/>);});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 const batch=commands().find(c=>c.op==='transport_batch_start')!;
 expect(batch.plans.map((p:any)=>p.length)).toEqual([16,32]);
 notes.clockFrame=30000;notes.phase=[phase(16,batch.plans[0].epoch,4),phase(32,batch.plans[1].epoch,4)];await settle();
 const length=screen.getByRole('combobox',{name:'Sequence length'}) as HTMLSelectElement;
 expect(length.disabled).toBe(false);expect(length.value).toBe('16');
 fireEvent.change(length,{target:{value:'64'}});
 expect(length.value).toBe('64');expect(length.title).toContain('next loop boundary');
 await settle();
 const changed=commands().filter(c=>c.op==='transport_plan');expect(changed).toHaveLength(1);
 expect(changed[0]).toMatchObject({track:0,length:64,startFrame:0});
 expect(commands().filter(c=>c.op==='transport_stop')).toHaveLength(0);
 // While the old native epoch still sounds, requested length is visible but
 // the loop timer's position and actual length remain on the old cycle.
 expect(length.value).toBe('64');expect(length.title).toContain('Applies at the next loop boundary');
 notes.clockFrame=98000;notes.phase=[phase(64,changed[0].epoch,0,1),phase(32,batch.plans[1].epoch,16)];await settle();
 expect(length.value).toBe('64');expect(length.title).not.toBe('Applies at the next loop boundary');
 expect(initialDeck()[0].sequence).toEqual(lanes[0].sequence);expect(initialDeck()[0].length).toBe(64);expect(initialDeck()[1].sequence).toEqual(lanes[1].sequence);
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'1'}});});
 expect(length.value).toBe('32');expect(commands().filter(c=>c.op==='transport_plan')).toHaveLength(1);
 expect(localStorage.getItem('pulse.track-deck.v2')).toBe(original);
});

it('native Harmony scope changes only target plans at one sample, preserves SHIFT offsets and UNIFY is explicit',async()=>{
 vi.useFakeTimers();notes.native=true;
 const {invoke}=await import('@tauri-apps/api/core');const {readProjectHarmony}=await import('../music/TrackDeck');
 const {trackHarmony}=await import('../music/HarmonyScope');
 const {DEFAULT_TONE_SETTINGS}=await import('../audio/ToneControls');const {DEFAULT_ARP}=await import('../audio/ArpControls');
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.5,isPinching:true},fx:null}]};
 const tracks=[16,32,64].map(length=>({sequence:{...seq,length},engine:'internal',tone:DEFAULT_TONE_SETTINGS,arp:DEFAULT_ARP,level:1,muted:false,solo:false}));
 const original=JSON.stringify(tracks);localStorage.setItem('pulse.track-deck.v2',original);
 const plans=()=>vi.mocked(invoke).mock.calls.flatMap(([op,args])=>op==='pulse_transport_action'&&(args as any)?.command?.op==='transport_plan'?[(args as any).command]:op==='pulse_transport_action'&&(args as any)?.command?.op==='transport_batch_start'?(args as any).command.plans:[]);
 const settle=async()=>{await act(async()=>{vi.advanceTimersByTime(35);});};
 const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}));
 await act(async()=>{render(<App/>);});
 click('Harmony ALL');
 const mixer=(id:number)=>act(()=>notes.eventHandlers.get('pulse-mixer-command')?.({payload:{op:'harmonyToggle',id}}));
 mixer(0);click(/^10B /);
 expect(trackHarmony(readProjectHarmony(),0).camelot).toBe('10B');expect(trackHarmony(readProjectHarmony(),1).camelot).toBe('8B');
 await act(async()=>{click('Play gesture loop');});expect(plans()).toHaveLength(3);
 notes.clockFrame=30000;
 mixer(1);expect(screen.getAllByTestId('harmony-contour')).toHaveLength(2);
 expect(screen.getByRole('button',{name:'Harmony key Shift'}).getAttribute('aria-pressed')).toBe('false');
 click(/^9B /);await settle();
 let updates=plans().slice(3);
 expect(updates.map(p=>p.track)).toEqual([0,1]);expect(new Set(updates.map(p=>p.startFrame)).size).toBe(1);expect(updates[0].startFrame).toBeGreaterThan(notes.clockFrame);
 let h=readProjectHarmony();expect(trackHarmony(h,0).camelot).toBe('9B');expect(trackHarmony(h,1).camelot).toBe('7B');expect(trackHarmony(h,2).camelot).toBe('8B');expect(h.global.camelot).toBe('8B');
 const before=plans().length;click('Harmony SELECTED');await settle();expect(plans()).toHaveLength(before);
 click(/^10B /);await settle();updates=plans().slice(before);expect(updates.map(p=>p.track)).toEqual([0,1,2]);expect(new Set(updates.map(p=>p.startFrame)).size).toBe(1);
 h=readProjectHarmony();expect(trackHarmony(h,0).camelot).toBe('11B');expect(trackHarmony(h,1).camelot).toBe('9B');expect(trackHarmony(h,2).camelot).toBe('10B');
 const count=plans().length;click('Harmony key Shift');expect(screen.getByRole('button',{name:'Harmony key Unify'})).toBeTruthy();click(/^10B /);await settle();
 updates=plans().slice(count);expect(updates.map(p=>p.track)).toEqual([0,1]);
 h=readProjectHarmony();expect([0,1,2].map(i=>trackHarmony(h,i).camelot)).toEqual(['10B','10B','10B']);
 const hBefore=readProjectHarmony();const nPlans=plans().length;
 act(()=>notes.eventHandlers.get('pulse-mixer-command')?.({payload:{op:'solo',id:2,value:true}}));
 expect(screen.getByTestId('harmony-wheel').getAttribute('data-solo-monitor')).toBe('true');
 expect(document.querySelector('[data-track-contour="2"]')?.getAttribute('data-solo')).toBe('true');
 expect(readProjectHarmony()).toEqual(hBefore);
 await settle();expect(plans()).toHaveLength(nPlans);
 act(()=>notes.eventHandlers.get('pulse-mixer-command')?.({payload:{op:'mute',id:2,value:true}}));
 expect(screen.getByTestId('harmony-wheel').getAttribute('data-solo-monitor')).toBe('false');expect(readProjectHarmony()).toEqual(hBefore);
 expect(localStorage.getItem('pulse.track-deck.v2')).toBe(original);
});


it('assigns Surge to a formerly Internal lane without modifying saved patterns, and rolls back failed replacement',async()=>{
 notes.native=true;
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.85,isPinching:true},fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 await act(async()=>{render(<App/>);});
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'2'}});});
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'surge'}});});
 const first=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);
 expect(first.tracks[2].engine).toBe('surge');expect(first.tracks[0].sequence).toEqual(seq);expect(first.tracks.filter((d:any)=>d.engine==='surge')).toHaveLength(1);
 notes.failLayout=true;
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'internal'}});});
 expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!)).toEqual(first);
 expect((screen.getByLabelText('Sound engine') as HTMLSelectElement).value).toBe('surge');
 notes.failLayout=false;
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'internal'}});});
 const final=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);expect(final.tracks[2].engine).toBe('internal');expect(final.tracks[0].sequence).toEqual(seq);expect(final.harmony).toEqual(first.harmony);
});

it('selects native Dexed on any lane, preserves distinct FM presets and hides fake ADSR',async()=>{
 notes.native=true;
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.3,y:.85,isPinching:true},fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 await act(async()=>{render(<App/>);});
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'11'}});});
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'dexed'}});});
 expect(screen.getByText('Dexed 0')).toBeTruthy();
 expect(screen.queryByRole('group',{name:'ADSR envelope shape'})).toBeNull();
 expect(screen.getByRole('slider',{name:'Cutoff'})).toBeTruthy();
 expect(screen.getByRole('combobox',{name:'X mapping'}).querySelector('option[value="attack"]')).toBeNull();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Next voice'}));});
 await act(async()=>{fireEvent.change(screen.getByRole('slider',{name:'Gain'}),{target:{value:'0.7'}});});
 let saved=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);
 expect(saved.tracks[11].engine).toBe('dexed');expect(saved.tracks[11].tone.dexedPreset).toBe(1);expect(saved.tracks[11].tone.patches.dexed['1'].gain).toBe(.7);expect(saved.tracks[0].sequence).toEqual(seq);
 notes.failLayout=true;
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'internal'}});});
 expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!)).toEqual(saved);
 expect((screen.getByLabelText('Sound engine') as HTMLSelectElement).value).toBe('dexed');
 notes.failLayout=false;
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'surge'}});});
 expect(screen.getByRole('group',{name:'ADSR envelope shape'})).toBeTruthy();
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'dexed'}});});
 expect(screen.getByText('Dexed 1')).toBeTruthy();
 expect((screen.getByRole('slider',{name:'Gain'}) as HTMLInputElement).value).toBe('0.7');
 const end=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);
 expect(end.tracks[0].sequence).toEqual(seq);
 expect(end.harmony).toEqual(saved.harmony);
});

it('changes a library from Voice and synchronizes main engine without rewriting patterns',async()=>{
 notes.native=true;
 const seq={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.85,isPinching:true},fx:null}]};
 localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 await act(async()=>{render(<App/>);});
 await act(async()=>{fireEvent.change(screen.getByLabelText('Active track'),{target:{value:'2'}});});
 await act(async()=>{notes.eventHandlers.get('pulse-voice-command')?.({payload:{op:'engine',track:2,engine:'surge'}});});
 expect((screen.getByLabelText('Sound engine') as HTMLSelectElement).value).toBe('surge');
 let saved=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);expect(saved.tracks[2].engine).toBe('surge');expect(saved.tracks[0].sequence).toEqual(seq);
 await act(async()=>{notes.eventHandlers.get('pulse-voice-command')?.({payload:{op:'engine',track:11,engine:'dexed'}});});expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!)).toEqual(saved);
 notes.failLayout=true;await act(async()=>{notes.eventHandlers.get('pulse-voice-command')?.({payload:{op:'engine',track:2,engine:'internal'}});});expect((screen.getByLabelText('Sound engine') as HTMLSelectElement).value).toBe('surge');expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!)).toEqual(saved);
});


it('persists a new Surge voice only after native confirmation, keeps the running pattern',async()=>{
 notes.native=true;notes.liveVoice=true;vi.useFakeTimers();const seq={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.85,isPinching:true},fx:null}]};localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 await act(async()=>{render(<App/>);});await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'surge'}});});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 const initial=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);const old=initial.tracks[0].tone.surgePreset;
 notes.voiceResult={ok:true,serial:0,voice:old,pending:1,queued:1};
 await act(async()=>{notes.eventHandlers.get('pulse-voice-command')?.({payload:{op:'choose',track:0,engine:'surge',index:2,id:'surge:2'}});});
 expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).tracks[0].tone.surgePreset).toBe(old);
 notes.voiceResult={ok:true,serial:1,voice:2,pending:0,toneDefaults:{cutoff:.6}};
 await act(async()=>{await vi.advanceTimersByTimeAsync(220);});
 const end=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);expect(end.tracks[0].tone.surgePreset).toBe(2);expect(end.tracks[0].sequence).toEqual(seq);expect(end.tracks.slice(1)).toEqual(initial.tracks.slice(1));expect(end.harmony).toEqual(initial.harmony);
 expect(screen.getByRole('button',{name:'Stop gesture loop'})).toBeTruthy();
});


it('File menu Save As captures the live deck, Open validates and commits only the chosen new project',async()=>{
 notes.native=true; const seq={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.85,isPinching:true},fx:null}]};localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 const {invoke}=await import('@tauri-apps/api/core');
 await act(async()=>{render(<App/>);});
 notes.projectReplies.set('project_save',{name:'Jam A'});await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload:'saveAs'});});
 const calls=vi.mocked(invoke).mock.calls;const args=[...calls].reverse().find(x=>x[0]==='project_save')?.[1] as any;expect(args.saveAs).toBe(true);const original=args.document;expect(original.tracks).toHaveLength(12);expect(original.tracks[0].sequence).toEqual(seq);expect(screen.getByLabelText('Project: Jam A')).toBeTruthy();
 notes.projectReplies.set('project_choose_open',{name:'Bad',document:{...original,version:999}});await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload:'open'});});expect(screen.getByLabelText('Project: Jam A')).toBeTruthy();
 const other=structuredClone(original);other.tempo={mode:'manual',bpm:144};other.tracks[0].sequence=null;other.tracks[0].length=64;other.harmony.global.camelot='2A';other.master.level=.4;notes.projectReplies.set('project_choose_open',{name:'Jam B',document:other});notes.projectReplies.set('project_confirm_unsaved','discard');
 notes.failLayout=true;await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload:'open'});});expect(screen.getByLabelText('Project: Jam A')).toBeTruthy();expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).tracks[0].sequence).toEqual(seq);
 notes.failLayout=false;await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload:'open'});});expect(screen.getByLabelText('Project: Jam B')).toBeTruthy();const loaded=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);expect(loaded.tracks[0].sequence).toBeNull();expect(loaded.tracks[0].length).toBe(64);expect(loaded.harmony.global.camelot).toBe('2A');expect(original.tracks[0].sequence).toEqual(seq);expect(vi.mocked(invoke).mock.calls.some(x=>x[0]==='project_accept_open')).toBe(true);
});

it('records one shared timeline through mixer bridge, beyond one 256-step cycle, with Clear and Undo',async()=>{
 notes.native=true;vi.useFakeTimers();const seq={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.85,isPinching:true},fx:null}]};localStorage.setItem('pulse.gesture.sequence.v1',JSON.stringify(seq));
 const {invoke}=await import('@tauri-apps/api/core');await act(async()=>{render(<App/>);});await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 notes.clockFrame=48000;await act(async()=>{await vi.advanceTimersByTimeAsync(40);});
 const send=async(payload:any)=>{await act(async()=>{notes.eventHandlers.get('pulse-mixer-command')?.({payload});});};
 await send({op:'record'});
 notes.clockFrame=48000+24000;await act(async()=>{await vi.advanceTimersByTimeAsync(40);});await send({op:'level',id:0,value:.25});
 notes.clockFrame=48000+48000*45;await act(async()=>{await vi.advanceTimersByTimeAsync(40);});await send({op:'pan',id:5,value:-.8});await send({op:'solo',id:0,value:true});
 notes.clockFrame=48000+48000*60;await act(async()=>{await vi.advanceTimersByTimeAsync(40);});await send({op:'record'});
 const saved=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!),t=saved.mixerTimeline;expect(saved.tracks[0].sequence).toEqual(seq);expect(saved.tracks[0].level).toBe(1);expect(saved.tracks[0].solo).toBe(true);expect(t.durationFrames).toBe(48000*60);expect(t.tracks[0].level.at(-1)).toEqual({frame:24000,value:.25});expect(t.tracks[5].pan.at(-1)).toEqual({frame:48000*45,value:-.8});expect(t.tracks[0].solo).toBeUndefined();
 const commands=vi.mocked(invoke).mock.calls.map(c=>(c[1] as any)?.command).filter(c=>c?.op==='automation_mix'&&c.timeline);expect(commands.at(-1).timeline.durationFrames).toBe(t.durationFrames);
 await send({op:'autoClear'});expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).mixerTimeline).toBeUndefined();
 await send({op:'autoUndo'});expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).mixerTimeline).toEqual(t);
 notes.projectReplies.set('project_save',{name:'Timeline demo'});await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload:'saveAs'});});expect(([...vi.mocked(invoke).mock.calls].reverse().find(c=>c[0]==='project_save')?.[1] as any).document.mixerTimeline).toEqual(t);
});

it('fresh Mix Play submits a single batch, visual count-in follows native frames, Stop cancels',async()=>{
 notes.native=true;vi.useFakeTimers();const {invoke}=await import('@tauri-apps/api/core');const {newProject}=await import('../music/PulseProject');
 const p=newProject();p.tracks[0].sequence={version:1,length:16,frames:[{t:0,notes:{x:.2,y:.8,isPinching:true},fx:null}]};p.tracks[1].sequence={...p.tracks[0].sequence,length:32};localStorage.setItem('pulse.track-deck.v2',JSON.stringify(p.tracks));
 await act(async()=>{render(<App/>);});fireEvent.click(screen.getByRole('button',{name:'One bar count-in'}));
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 const commands=()=>vi.mocked(invoke).mock.calls.map(c=>(c[1] as any)?.command).filter(Boolean);
 const batches=commands().filter(c=>c.op==='transport_batch_start');expect(batches).toHaveLength(1);expect(batches[0].countIn).toBe(true);expect(batches[0].plans.map((p:any)=>p.track)).toEqual([0,1]);expect(commands().filter(c=>c.op==='transport_plan')).toHaveLength(0);
 expect(screen.getByRole('button',{name:'One bar count-in'}).textContent).toBe('4');
 notes.clockFrame=50000;await act(async()=>{await vi.advanceTimersByTimeAsync(40);});expect(screen.getByRole('button',{name:'One bar count-in'}).textContent).toBe('3');
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Stop gesture loop'}));});
 expect(commands().filter(c=>c.op==='transport_stop').map(c=>c.track)).toEqual([0,1]);expect(screen.getByRole('button',{name:'One bar count-in'}).textContent).toBe('4');
});

it('preloads the long automation before fresh Mix Play and arms its common origin without retransmitting curves',async()=>{
 notes.native=true;vi.useFakeTimers();const {invoke}=await import('@tauri-apps/api/core');const {newProject}=await import('../music/PulseProject');const {saveDeck}=await import('../music/TrackDeck');
 const p=newProject();p.tracks[0].sequence={version:1,length:16,frames:[{t:0,notes:{x:.2,y:.8,isPinching:true},fx:null}]};p.tracks[1].sequence={...p.tracks[0].sequence,length:32};
 const timeline={version:1 as const,durationFrames:48000*90,loop:false,tracks:Array.from({length:12},(_,i)=>i===0?{level:[{frame:0,value:0},{frame:48000*60,value:1}]}:{})};expect(saveDeck(p.tracks,p.harmony,timeline)).toBe(true);
 await act(async()=>{render(<App/>);});await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));});
 const cs=vi.mocked(invoke).mock.calls.map(c=>(c[1] as any)?.command).filter(Boolean),batch=cs.findIndex(c=>c.op==='transport_batch_start');
 expect(batch).toBeGreaterThan(0);expect(cs[batch].autoPlay).toBe(true);expect(cs.slice(0,batch).some(c=>c.op==='automation_mix'&&c.timeline?.durationFrames===timeline.durationFrames&&c.timelineOrigin===null)).toBe(true);
 const after=cs.slice(batch+1).filter(c=>c.op==='automation_mix');expect(after.some(c=>c.timelineOrigin===2048)).toBe(true);expect(after.every(c=>c.timeline===undefined)).toBe(true);
});

it('one AUTO REC press starts stopped Mix Play with count-in and does not restart an already playing deck',async()=>{
 notes.native=true;vi.useFakeTimers();const {invoke}=await import('@tauri-apps/api/core');const {newProject}=await import('../music/PulseProject');const p=newProject();
 p.tracks[0].sequence={version:1,length:16,frames:[{t:0,notes:{x:.2,y:.8,isPinching:true},fx:null}]};p.tracks[1].sequence={...p.tracks[0].sequence,length:64};localStorage.setItem('pulse.track-deck.v2',JSON.stringify(p.tracks));
 await act(async()=>{render(<App/>);});fireEvent.click(screen.getByRole('button',{name:'One bar count-in'}));
 const send=async(payload:any)=>{await act(async()=>{notes.eventHandlers.get('pulse-mixer-command')?.({payload});});};
 const batches=()=>vi.mocked(invoke).mock.calls.map(c=>(c[1] as any)?.command).filter(c=>c?.op==='transport_batch_start');
 await send({op:'record'});expect(batches()).toHaveLength(1);expect(batches()[0].countIn).toBe(true);expect(batches()[0].plans.map((p:any)=>p.track)).toEqual([0,1]);
 notes.clockFrame=98048+48000;await act(async()=>{await vi.advanceTimersByTimeAsync(40);});await send({op:'pan',id:1,value:.5});await send({op:'record'});
 const saved=JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).mixerTimeline;expect(saved.durationFrames).toBe(48000);expect(saved.tracks[1].pan.at(-1).frame).toBe(48000);
 await send({op:'record'});expect(batches()).toHaveLength(1);await send({op:'stopAll'});expect(JSON.parse(localStorage.getItem('pulse.native-deck.v1')!).mixerTimeline).toEqual(saved);
});
it('AUTO REC on empty project neither starts transport nor erases the previous timeline',async()=>{
 notes.native=true;const {invoke}=await import('@tauri-apps/api/core');await act(async()=>{render(<App/>);});await act(async()=>{notes.eventHandlers.get('pulse-mixer-command')?.({payload:{op:'record'}});});
 expect(vi.mocked(invoke).mock.calls.some(c=>(c[1] as any)?.command?.op==='transport_batch_start')).toBe(false);
 expect(screen.getByText('Record at least one pattern before starting mixer automation.')).toBeTruthy();
});

it('system Undo/Redo restores Clear and fader edits during Play without restarting native transport or changing Solo',async()=>{
 notes.native=true;vi.useFakeTimers();const {invoke}=await import('@tauri-apps/api/core');const {newProject}=await import('../music/PulseProject');const p=newProject();
 p.tracks[0].sequence={version:1,length:16,frames:[{t:0,notes:{x:.2,y:.8,isPinching:true},fx:null}]};localStorage.setItem('pulse.track-deck.v2',JSON.stringify(p.tracks));
 await act(async()=>{render(<App/>);});const send=async(payload:any)=>{await act(async()=>{notes.eventHandlers.get('pulse-mixer-command')?.({payload});});};
 const edit=async(payload:string)=>{await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload});});};
 const read=()=>JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);
 await send({op:'record'});notes.clockFrame=50000;await act(async()=>{await vi.advanceTimersByTimeAsync(40);});await send({op:'pan',id:0,value:.5});await send({op:'record'});const t=read().mixerTimeline;expect(t).toBeTruthy();
 await send({op:'autoClear'});await send({op:'solo',id:1,value:true});await edit('undo');expect(read().mixerTimeline).toEqual(t);expect(read().tracks[1].solo).toBe(true);
 await edit('redo');expect(read().mixerTimeline).toBeUndefined();await send({op:'level',id:0,value:.7});await send({op:'level',id:0,value:.5});await edit('undo');expect(read().tracks[0].level).toBe(1);await edit('redo');expect(read().tracks[0].level).toBe(.5);
 const commands=vi.mocked(invoke).mock.calls.map(c=>(c[1] as any)?.command).filter(Boolean);expect(commands.filter(c=>c.op==='transport_batch_start')).toHaveLength(1);expect(commands.filter(c=>c.op==='configure_engines')).toHaveLength(1);expect(commands.filter(c=>c.op==='automation_mix').at(-1).tracks[0].level).toBe(.5);
});
it('system Undo rejects failed native candidate, preserves history, and never writes named file',async()=>{
 notes.native=true;const {invoke}=await import('@tauri-apps/api/core');await act(async()=>{render(<App/>);});
 const edit=async(payload:string)=>{await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload});});};
 const read=()=>JSON.parse(localStorage.getItem('pulse.native-deck.v1')!);
 await act(async()=>{fireEvent.change(screen.getByLabelText('Sound engine'),{target:{value:'surge'}});});expect(read().tracks[0].engine).toBe('surge');
 notes.failLayout=true;await edit('undo');expect(read().tracks[0].engine).toBe('surge');
 notes.failLayout=false;await edit('undo');expect(read().tracks[0].engine).toBe('internal');
 await edit('redo');expect(read().tracks[0].engine).toBe('surge');expect(vi.mocked(invoke).mock.calls.some(c=>c[0]==='project_save')).toBe(false);
});

it('Undo of ARP and tempo while stopped reuses the ready native graph',async()=>{
 notes.native=true;const {invoke}=await import('@tauri-apps/api/core');await act(async()=>{render(<App/>);});
 const edit=async(payload:string)=>{await act(async()=>{notes.eventHandlers.get('pulse-project-command')?.({payload});});};
 const original=(screen.getByLabelText('ARP Pattern') as HTMLSelectElement).value;
 fireEvent.change(screen.getByLabelText('ARP Pattern'),{target:{value:'up'}});await edit('undo');expect((screen.getByLabelText('ARP Pattern') as HTMLSelectElement).value).toBe(original);
 await edit('redo');expect((screen.getByLabelText('ARP Pattern') as HTMLSelectElement).value).toBe('up');
 expect(vi.mocked(invoke).mock.calls.filter(c=>(c[1] as any)?.command?.op==='configure_engines')).toHaveLength(1);
});

it('native master LOUD is explicit, default off, toggles only the master bus and leaves OUTPUT/project track mix unchanged',async()=>{
 notes.native=true;const {invoke}=await import('@tauri-apps/api/core');
 await act(async()=>{render(<App/>);});
 const button=screen.getByRole('button',{name:'Master LOUD boost'});
 const slider=screen.getByRole('slider',{name:'Master output volume'}) as HTMLInputElement;
 const previous=slider.value,mixCount=notes.mix.mock.calls.length;
 const commands=()=>vi.mocked(invoke).mock.calls.flatMap(([op,args])=>op==='pulse_transport_action'&&(args as any)?.command?.op==='master_loud'?[(args as any).command]:[]);
 expect(button.getAttribute('aria-pressed')).toBe('false');expect(commands()).toEqual([]);
 await act(async()=>{fireEvent.click(button);});
 expect(button.getAttribute('aria-pressed')).toBe('true');expect(commands()).toEqual([{op:'master_loud',enabled:true}]);
 expect(slider.value).toBe(previous);expect(notes.mix.mock.calls.length).toBe(mixCount);
 await act(async()=>{fireEvent.click(button);});
 expect(button.getAttribute('aria-pressed')).toBe('false');expect(commands()).toEqual([{op:'master_loud',enabled:true},{op:'master_loud',enabled:false}]);
 expect(slider.value).toBe(previous);expect(notes.mix.mock.calls.length).toBe(mixCount);
});
