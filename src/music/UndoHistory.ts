import type {PulseProject} from './PulseProject';
import type {TrackData} from './TrackDeck';

type ProjectField='mixerTimeline'|'harmony'|'master'|'tempo'|'keyMode'|'scaleMode'|'leftNotes';
type TrackField=Exclude<keyof TrackData,'solo'>;
type Field={track:number;field:TrackField}|{field:ProjectField};
type Change={field:Field;before:unknown;after:unknown};
type Entry={label:string;key?:string;at:number;changes:Change[]};
const projectFields:ProjectField[]=['mixerTimeline','harmony','master','tempo','keyMode','scaleMode','leftNotes'];
const trackFields:TrackField[]=['sequence','length','tone','arp','engine','level','pan','muted','automation'];
const path=(f:Field)=>'track' in f?f.track+':'+f.field:'project:'+f.field;
const equal=(a:unknown,b:unknown)=>(Object.is(a,b)||JSON.stringify(a)===JSON.stringify(b));
function changesBetween(before:PulseProject,after:PulseProject):Change[]{
 const changes:Change[]=[];
 const add=(field:Field,a:unknown,b:unknown)=>{if(!equal(a,b))changes.push({field,before:a,after:b});};
 for(const field of projectFields)add({field},before[field],after[field]);
 for(let track=0;track<before.tracks.length;track++)for(const field of trackFields)add({track,field},before.tracks[track][field],after.tracks[track][field]);
 return changes;
}
function apply(p:PulseProject,entry:Entry,direction:'undo'|'redo'):PulseProject{
 const next={...p,tracks:[...p.tracks],voiceIds:[...p.voiceIds]};
 for(const c of entry.changes){
  const v=direction==='undo'?c.before:c.after;
  if('track' in c.field){
   const {track,field}=c.field;next.tracks[track]={...next.tracks[track],[field]:v};
   if(field==='engine'||field==='tone')next.voiceIds[track]=null;
  }else if(c.field.field==='mixerTimeline'&&v===undefined)delete next.mixerTimeline;
  else Object.assign(next,{[c.field.field]:v});
 }
 return next;
}
/** Edits store only changed fields, sharing immutable sequences/takes. Selection,
 * Solo and the playhead are deliberately outside history. A failed native restore
 * never consumes the pending step; call commit only after it succeeds. */
export class UndoHistory{
 private past:Entry[]=[];private future:Entry[]=[];private sizes=new WeakMap<object,number>();
 constructor(private maxEntries=64,private coalesceMs=400,private maxBytes=128*1024*1024){}
 private budget(){
  const seen=new Set<object>();let bytes=0;
  for(const entry of [...this.past,...this.future])for(const change of entry.changes)for(const val of [change.before,change.after]){
   if(!val||typeof val!=='object'||seen.has(val))continue;
   seen.add(val);let size=this.sizes.get(val);if(size===undefined){size=JSON.stringify(val).length*2;this.sizes.set(val,size);}bytes+=size;
  }
  return bytes;
 }
 reset(){this.past=[];this.future=[];}
 record(label:string,before:PulseProject,after:PulseProject,key?:string,at=Date.now()){
  const changes=changesBetween(before,after);if(!changes.length)return;
  const prev=this.past[this.past.length-1];
  if(key&&prev?.key===key&&at-prev.at<=this.coalesceMs&&this.future.length===0){
   const merged=new Map(prev.changes.map(c=>[path(c.field),c]));
   for(const c of changes){const old=merged.get(path(c.field));merged.set(path(c.field),old?{...c,before:old.before}:c);}
   prev.changes=[...merged.values()].filter(c=>!equal(c.before,c.after));prev.at=at;
   if(!prev.changes.length)this.past.pop();
  }else{this.past.push({label,key,at,changes});if(this.past.length>this.maxEntries)this.past.shift();}
  this.future=[];while(this.past.length>1&&this.budget()>this.maxBytes)this.past.shift();
 }
 peek(direction:'undo'|'redo',current:PulseProject){
  const stack=direction==='undo'?this.past:this.future;const entry=stack[stack.length-1];if(!entry)return null;
  const mixerOnly=entry.changes.every(c=>'track' in c.field?['level','pan','muted','automation'].includes(c.field.field):['master','mixerTimeline'].includes(c.field.field));
  return {label:entry.label,project:apply(current,entry,direction),mixerOnly};
 }
 commit(direction:'undo'|'redo'){
  const from=direction==='undo'?this.past:this.future,to=direction==='undo'?this.future:this.past;const entry=from.pop();if(entry){entry.key=undefined;to.push(entry);}
 }
}
