import {expect,it} from 'vitest';
import {applyDiagnosticMixer,readDiagnosticMaster,saveDiagnosticMixer,MIXER_DIAGNOSTIC_KEY} from '../music/DiagnosticMixerSettings';
import {DEFAULT_TONE_SETTINGS} from '../audio/ToneControls';
import {DEFAULT_ARP} from '../audio/ArpControls';
import type {TrackData} from '../music/TrackDeck';
it('restores twelve lanes and master from an isolated mixer key without touching or serializing gesture data',()=>{
 const values=new Map<string,string>([['pulse.track-deck.v2','original gesture bytes\u0000 data']]);
 const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v)}};
 const tracks=Array.from({length:12},(_,i):TrackData=>({sequence:null,length:i+1,tone:DEFAULT_TONE_SETTINGS,arp:DEFAULT_ARP,engine:'internal',level:.8,muted:false,solo:false}));
 const previous=JSON.stringify(tracks);
 const changed=tracks.map((t,i)=>({...t,pan:i%2?1:-1,level:i/12,muted:i===2,solo:i===7}));
 const master={level:.42,muted:true};
 expect(saveDiagnosticMixer(changed,master,storage)).toBe(true);
 expect(values.get('pulse.track-deck.v2')).toBe('original gesture bytes\u0000 data');
 expect(values.get(MIXER_DIAGNOSTIC_KEY)).not.toContain('sequence');
 expect(applyDiagnosticMixer(tracks,storage)).toEqual(changed);
 expect(JSON.stringify(tracks)).toBe(previous);
 expect(readDiagnosticMaster(.25,storage)).toEqual(master);
 values.set('pulse.track-deck.v2','different project'); // not allowed to inherit existing mix
 expect(applyDiagnosticMixer(tracks,storage)).toEqual(tracks);
 expect(readDiagnosticMaster(.25,storage)).toEqual({level:.25,muted:false});
});
