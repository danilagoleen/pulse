// Phase-normalized curves follow each lane's own native pattern cycle, even
// after tempo/length changes. Volume/Pan interpolate; Mute is sample-and-hold.
export const AUTO_PARAMS=['level','pan','muted'] as const;
export type AutoParam=typeof AUTO_PARAMS[number];
export type AutoPoint={phase:number;value:number};
export type AutoCurve=AutoPoint[];
export type MixerAutomation=Partial<Record<AutoParam,AutoCurve>>;
export type NativePhase={position:number;length:number;epoch:number};
export const MAX_AUTO_POINTS=4096;
export function isAutomation(value:unknown):value is MixerAutomation{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 return Object.entries(value).every(([key,curve])=>{
  if(!AUTO_PARAMS.includes(key as AutoParam)||!Array.isArray(curve)||curve.length<1||curve.length>MAX_AUTO_POINTS)return false;
  return curve.every((p,i)=>p&&typeof p.phase==='number'&&Number.isFinite(p.phase)&&p.phase>=0&&p.phase<1&&(i===0?p.phase===0:p.phase>curve[i-1].phase)&&typeof p.value==='number'&&Number.isFinite(p.value)&&p.value>=(key==='pan'?-1:0)&&p.value<=1&&(key!=='muted'||p.value===0||p.value===1));
 });
}
export function autoPhase(p?:NativePhase|null):number|null{
 return p&&p.epoch>0&&p.length>0&&Number.isFinite(p.position)?Math.max(0,Math.min(1-1e-9,p.position/p.length)):null;
}
export function autoValue(curve:AutoCurve|undefined,phase:number|null,base:number,stepped=false):number{
 if(!curve?.length||phase===null)return base;
 let lo=0,hi=curve.length;while(lo+1<hi){const mid=(lo+hi)>>1;if(curve[mid].phase<=phase)lo=mid;else hi=mid;}
 const a=curve[lo];if(stepped||curve.length===1)return a.value;
 const b=curve[lo+1]??{phase:1,value:curve[0].value};return a.value+(b.value-a.value)*(phase-a.phase)/(b.phase-a.phase);
}
export type MixBase={level:number;pan?:number;muted:boolean;automation?:MixerAutomation};
export const baseValue=(t:MixBase,k:AutoParam)=>k==='muted'?+t.muted:k==='pan'?(t.pan??0):t.level;
type Draft={curve:AutoCurve;live:number};
export class AutomationTake{
 private drafts=new Map<number,Partial<Record<AutoParam,Draft>>>();
 get touched(){return this.drafts.size>0}
 record(id:number,key:AutoParam,value:number,phase:number,track:MixBase){
  const values=this.drafts.get(id)??{},old=values[key];
  const p=Math.min(65535,Math.max(0,Math.round(phase*65536)))/65536;
  const curve=old?.curve??[{phase:0,value:baseValue(track,key)}];
  const next=curve.filter(q=>q.phase!==p);next.push({phase:p,value});next.sort((a,b)=>a.phase-b.phase);
  if(next.length>MAX_AUTO_POINTS)return false;
  values[key]={curve:next,live:value};this.drafts.set(id,values);return true;
 }
 preview(id:number,track:MixBase,enabled:boolean){
  const draft=this.drafts.get(id),curves={...(enabled?track.automation:{})};
  const ans={level:track.level,pan:track.pan??0,muted:track.muted,automation:curves};
  for(const k of AUTO_PARAMS){const item=draft?.[k];if(!item)continue;delete curves[k];if(k==='muted')ans.muted=!!item.live;else ans[k]=item.live;}
  return ans;
 }
 commit<T extends MixBase>(tracks:T[]):T[]{return tracks.map((t,i)=>{const draft=this.drafts.get(i);if(!draft)return t;const automation={...t.automation};for(const k of AUTO_PARAMS)if(draft[k])automation[k]=draft[k]!.curve;return {...t,automation};});}
}

// The arrangement timeline has one native 48kHz frame origin for all tracks.
// Pattern phase and duration are deliberately absent from the data model.
export type TimelinePoint={frame:number;value:number};
export type TimelineCurves=Partial<Record<AutoParam,TimelinePoint[]>>;
export type MixerTimeline={version:1;durationFrames:number;loop:boolean;tracks:TimelineCurves[]};
const validFrame=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export const MAX_TIMELINE_POINTS=1_000_000; // storage safety, no musical duration limit
export function isMixerTimeline(raw:unknown):raw is MixerTimeline{
 const t=raw as MixerTimeline;
 if(!t||t.version!==1||!validFrame(t.durationFrames)||t.durationFrames<1||typeof t.loop!=='boolean'||!Array.isArray(t.tracks)||t.tracks.length!==12)return false;
 let count=0;
 return t.tracks.every(lane=>lane&&typeof lane==='object'&&!Array.isArray(lane)&&Object.entries(lane).every(([key,curve])=>{
  if(!AUTO_PARAMS.includes(key as AutoParam)||!Array.isArray(curve)||!curve.length)return false;
  count+=curve.length;if(count>MAX_TIMELINE_POINTS)return false;
  return curve.every((p,i)=>p&&validFrame(p.frame)&&p.frame<=t.durationFrames&&(i===0?p.frame===0:p.frame>curve[i-1].frame)&&typeof p.value==='number'&&Number.isFinite(p.value)&&p.value>=(key==='pan'?-1:0)&&p.value<=1&&(key!=='muted'||p.value===0||p.value===1));
 }));
}
export function timelinePosition(t:MixerTimeline|null,origin:number|null,clock:number|undefined):number|null{
 if(!t||origin===null||clock===undefined||clock<origin)return null;
 const elapsed=clock-origin;return t.loop?elapsed%t.durationFrames:Math.min(elapsed,t.durationFrames);
}
export function timelineValue(curve:TimelinePoint[]|undefined,frame:number|null,base:number,stepped=false):number{
 if(!curve?.length||frame===null)return base;
 let lo=0,hi=curve.length;while(lo+1<hi){const mid=(lo+hi)>>1;if(curve[mid].frame<=frame)lo=mid;else hi=mid;}
 const a=curve[lo],b=curve[lo+1];if(stepped||!b)return a.value;
 return a.value+(b.value-a.value)*(frame-a.frame)/(b.frame-a.frame);
}
export class GlobalAutomationTake{
 origin:number|null=null;
 private curves:TimelineCurves[]=Array.from({length:12},()=>({}));
 private count=0;
 get touched(){return this.count>0}
 start(frame:number){if(this.origin===null&&validFrame(frame))this.origin=frame}
 elapsed(clock:number|undefined){return this.origin===null||clock===undefined?0:Math.max(0,clock-this.origin)}
 record(id:number,key:AutoParam,value:number,clock:number,track:MixBase){
  if(this.origin===null||clock<this.origin||!validFrame(clock)||!this.curves[id])return false;
  const elapsed=this.elapsed(clock),frame=Math.floor(elapsed/480)*480; // 10ms capture bins, no pattern limit
  let curve=this.curves[id][key];
  if(this.count+3>MAX_TIMELINE_POINTS)return false;
  if(!curve){curve=[{frame:0,value:baseValue(track,key)}];this.curves[id][key]=curve;this.count++;}
  const last=curve[curve.length-1];
  if(frame<last.frame)return true; // stale meter snapshot cannot splice history
  if(frame===last.frame){last.value=value;return true}
  if(last.value===value)return true;
  // Hold across inactivity instead of interpolating toward a future movement.
  if(key!=='muted'&&frame-last.frame>2880){curve.push({frame:frame-960,value:last.value});this.count++;}
  curve.push({frame,value});this.count++;return true;
 }
 preview(id:number,track:MixBase){const c=this.curves[id];return {level:c.level?.[c.level.length-1]?.value??track.level,pan:c.pan?.[c.pan.length-1]?.value??track.pan??0,muted:!!(c.muted?.[c.muted.length-1]?.value??+track.muted)}}
 commit(clock:number|undefined,loop=false):MixerTimeline|null{
  if(!this.touched)return null;
  let end=Math.max(1,this.elapsed(clock));for(const c of this.curves)for(const points of Object.values(c))if(points?.length)end=Math.max(end,points[points.length-1].frame);
  return {version:1,durationFrames:end,loop,tracks:this.curves.map(c=>Object.fromEntries(Object.entries(c).map(([k,v])=>[k,v!.map(p=>({...p}))])))};
 }
}
