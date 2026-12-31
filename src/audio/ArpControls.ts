import type {ArpPattern,ArpRate} from './Arpeggiator';
export type PerformancePattern='pulse'|Exclude<ArpPattern,'chord'|'ordered'>;
export type ArpSettings={rate:ArpRate|'gesture';pattern:PerformancePattern;span:3|4|5|7;gate:number;swing:number};
export const DEFAULT_ARP:ArpSettings={rate:'16n',pattern:'pulse',span:3,gate:.62,swing:.5};
export const ARP_PATTERNS:ReadonlyArray<[PerformancePattern,string]>=[
 ['pulse','Pulse'],['up','Up'],['down','Down'],['upDown','Up–Down'],['downUp','Down–Up'],
 ['random','Random'],['randomOnce','Random Once'],['randomWalk','Random Walk']
];
export const ARP_RATES:ReadonlyArray<[ArpSettings['rate'],string]>=[['4n','1/4'],['8n','1/8'],['16n','1/16'],['32n','1/32'],['gesture','Gesture']];
export function gestureRate(depth:number):ArpRate{return depth<.33?'8n':depth<.66?'16n':'32n';}
export function resolveArpRate(settings:ArpSettings,depth:number):ArpRate{return settings.rate==='gesture'?gestureRate(depth):settings.rate;}
export function arpStepMs(bpm:number,rate:ArpRate):number{return 60000/bpm*({'4n':1,'8n':.5,'16n':.25,'32n':.125}[rate]);}
/** In-scale consecutive notes beginning at the gesture anchor; shift down near upper edge to retain span. */
export function anchoredPool(notes:number[],anchor:number,span:number):number[]{
 if(!notes.length)return [anchor];
 const i=notes.indexOf(anchor),start=Math.max(0,Math.min(i<0?0:i,notes.length-span));
 return notes.slice(start,start+span);
}
export function readArpSettings(storage?:Pick<Storage,'getItem'>):ArpSettings{
 try{
  const v=JSON.parse((storage??localStorage).getItem('pulse.arp.settings')||'null');
  if(!v)return {...DEFAULT_ARP};
  return {rate:ARP_RATES.some(x=>x[0]===v.rate)?v.rate:DEFAULT_ARP.rate,
    pattern:ARP_PATTERNS.some(x=>x[0]===v.pattern)?v.pattern:DEFAULT_ARP.pattern,
    span:[3,4,5,7].includes(v.span)?v.span:3,
    gate:Number.isFinite(v.gate)?Math.max(.2,Math.min(.85,v.gate)):.62,
    swing:Number.isFinite(v.swing)?Math.max(.5,Math.min(.75,v.swing)):.5};
 }catch{return {...DEFAULT_ARP};}
}
