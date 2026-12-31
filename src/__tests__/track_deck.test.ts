import {expect,it} from 'vitest';
import {mixTracks,TRACK_COUNT,FIXED_MIX_TRIM,type TrackData} from '../music/TrackDeck';
import {DEFAULT_ARP} from '../audio/ArpControls';
import {DEFAULT_TONE_SETTINGS} from '../audio/ToneControls';
const d=():TrackData=>({sequence:null,tone:DEFAULT_TONE_SETTINGS,arp:DEFAULT_ARP,engine:'surge',level:1,muted:false,solo:false});
it('holds aggregate per-host output at master ceiling and applies individual mute/solo',()=>{
 const a=d(),b=d();expect(mixTracks([a,b],[true,true],0,1,false)).toEqual([{level:FIXED_MIX_TRIM,muted:false},{level:FIXED_MIX_TRIM,muted:false}]);
 expect(mixTracks([a,{...b,solo:true}],[true,true],1,.25,false)).toEqual([{level:.25*FIXED_MIX_TRIM,muted:true},{level:.25*FIXED_MIX_TRIM,muted:false}]);
 expect(mixTracks([a,{...b,muted:true}],[true,true],0,.25,false)[1].muted).toBe(true);
 expect(mixTracks([a,b],[true,true],0,1,true).every(t=>t.muted)).toBe(true);
});

it('bounds aggregate output across twelve voices',()=>{expect(TRACK_COUNT).toBe(12);const m=mixTracks(Array.from({length:TRACK_COUNT},d),Array(TRACK_COUNT).fill(true),0,1,false);expect(m.reduce((sum,x)=>sum+x.level,0)).toBeCloseTo(1,12);expect(m.every(x=>!x.muted)).toBe(true);});

it('choosing any idle or running lane does not change the gain of existing tracks and preserves headroom',()=>{
 const tracks=Array.from({length:12},d);const running=tracks.map((_,i)=>i<4);
 const m=mixTracks(tracks,running,0,1,false);
 for(let i=0;i<12;i++){
  const next=mixTracks(tracks,running,i,1,false);
  expect(next.slice(0,4)).toEqual(m.slice(0,4));
  expect(next.filter(t=>!t.muted).reduce((a,t)=>a+t.level,0)).toBeLessThanOrEqual(1.000001);
 }
});
it('global solo does not flip when an idle solo track is selected or deselected',()=>{
 const tracks=[d(),{...d(),solo:true},d()];
 expect(mixTracks(tracks,[true,false,true],0,1,false)[0].muted).toBe(true);
 expect(mixTracks(tracks,[true,false,true],1,1,false)[0].muted).toBe(true);
});

it('all gains remain exactly equal across Solo/Mute/Play, including zero faders and active track',()=>{
 const tracks=Array.from({length:TRACK_COUNT},(_,i)=>({...d(),level:i===0?.71:i/12}));
 const running=tracks.map(()=>true),original=mixTracks(tracks,running,0,.25,false);
 const states=[
  [tracks.map((t,i)=>({...t,solo:i===0})),running,0],
  [tracks.map((t,i)=>({...t,muted:i!==0})),running,0],
  [tracks,tracks.map((_,i)=>i===0),0],
  [tracks,tracks.map(()=>false),0],
  [tracks,tracks.map((_,i)=>i<4),9]
 ] as const;
 for(const [t,r,a] of states){
   const next=mixTracks(t,[...r],a,.25,false);
   expect(next.map(v=>v.level)).toEqual(original.map(v=>v.level));
 }
 expect(mixTracks(tracks.map((t,i)=>({...t,solo:i===0})),running,0,.25,false)[0].muted).toBe(false);
 expect(mixTracks(tracks,running,0,.5,false)[0].level).toBe(original[0].level*2);
});