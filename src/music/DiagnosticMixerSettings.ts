import type {TrackData} from './TrackDeck';

// An explicitly diagnostic overlay, not the project's gesture deck. It cannot
// replace notes, gestures, patch parameters, track length, or engine assignment.
export const MIXER_DIAGNOSTIC_KEY='pulse.native-mixer-settings.v1';
const ORIGINAL_KEY='pulse.track-deck.v2';
const LEGACY_KEY='pulse.two-track-deck.v1';
type StoragePort=Pick<Storage,'getItem'|'setItem'>;
type MixLane=Pick<TrackData,'level'|'pan'|'muted'|'solo'>;
export type MasterMix={level:number;muted:boolean};
type Stored={version:1;scope:string;lanes:MixLane[];master:MasterMix};
const bounded=(v:unknown,lo:number,hi:number):number|null=>
 typeof v==='number'&&Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):null;
// Tie the overlay to the original deck, not merely to a track number.
// A changed/replaced source deck won't silently inherit unrelated mix decisions.
function scope(storage:StoragePort):string {
 const raw=storage.getItem(ORIGINAL_KEY)??storage.getItem(LEGACY_KEY)??'';
 let hash=2166136261;
 for(let i=0;i<raw.length;i++)hash=Math.imul(hash^raw.charCodeAt(i),16777619);
 return raw.length+':'+(hash>>>0).toString(16);
}
function read(storage?:StoragePort):Stored|null{
 try{
  const s=storage??localStorage;const x=JSON.parse(s.getItem(MIXER_DIAGNOSTIC_KEY)??'null');
  if(x?.version!==1||x.scope!==scope(s)||!Array.isArray(x.lanes)||x.lanes.length!==12)return null;
  const lanes=x.lanes.map((v:MixLane)=>{
    const level=bounded(v?.level,0,1),pan=bounded(v?.pan,-1,1);
    if(level===null||pan===null||typeof v.muted!=='boolean'||typeof v.solo!=='boolean')throw Error('invalid mixer lane');
    return {level,pan,muted:v.muted,solo:v.solo};
  });
  const level=bounded(x.master?.level,0,1);
  if(level===null||typeof x.master?.muted!=='boolean')return null;
  return {version:1,scope:x.scope,lanes,master:{level,muted:x.master.muted}};
 }catch{return null;}
}
export function applyDiagnosticMixer(tracks:TrackData[],storage?:StoragePort):TrackData[]{
 const x=read(storage);return x?tracks.map((t,i)=>({...t,...x.lanes[i]})):tracks;
}
export function readDiagnosticMaster(defaultLevel:number,storage?:StoragePort):MasterMix{
 return read(storage)?.master??{level:defaultLevel,muted:false};
}
export function saveDiagnosticMixer(tracks:TrackData[],master:MasterMix,storage?:StoragePort){
 try{
  if(tracks.length!==12)return false;
  const s=storage??localStorage;
  const lanes=tracks.map(t=>({level:t.level,pan:t.pan??0,muted:t.muted,solo:t.solo}));
  const data:Stored={version:1,scope:scope(s),lanes,master};
  s.setItem(MIXER_DIAGNOSTIC_KEY,JSON.stringify(data));
  return true;
 }catch{return false;}
}
