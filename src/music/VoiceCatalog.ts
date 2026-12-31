import type {TrackEngine} from './TrackDeck';
export type VoiceEntry={index:number;id:string;name:string;category:string;bank:string};
export type VoiceSnapshot={track:number;engine:TrackEngine;current:number;entries:VoiceEntry[];busy:boolean;playing:boolean;liveSwitch?:boolean;pending?:number|null;error?:string|null};
export type VoiceCommand={op:'ready'|'stop'}|{op:'track'|'cancel';track:number}|{op:'engine';track:number;engine:TrackEngine}|{op:'choose';track:number;engine:TrackEngine;index:number;id:string};
export const FAVORITES_KEY='pulse.voice-favorites.v1';
export const NEGATIVES_KEY='pulse.voice-negative.v1';
export type Ratings={favorites:Set<string>;negatives:Set<string>};
function readIds(storage:Pick<Storage,'getItem'>,key:string):Set<string>{try{const a=JSON.parse(storage.getItem(key)||'[]');return new Set(Array.isArray(a)?a.filter((v:unknown)=>typeof v==='string').slice(0,10000):[])}catch{return new Set()}}
export function readFavorites(storage:Pick<Storage,'getItem'>):Set<string>{return readIds(storage,FAVORITES_KEY)}
export function writeFavorites(storage:Pick<Storage,'setItem'>,values:Set<string>){try{storage.setItem(FAVORITES_KEY,JSON.stringify([...values]))}catch{}}
export function readRatings(storage:Pick<Storage,'getItem'>):Ratings{const favorites=readFavorites(storage),negatives=readIds(storage,NEGATIVES_KEY);for(const id of favorites)negatives.delete(id);return {favorites,negatives}}
export function writeRatings(storage:Pick<Storage,'setItem'>,ratings:Ratings){writeFavorites(storage,ratings.favorites);try{storage.setItem(NEGATIVES_KEY,JSON.stringify([...ratings.negatives]))}catch{}}
export function toggleRating(previous:Ratings,id:string,kind:'favorite'|'negative'):Ratings{
 const favorites=new Set(previous.favorites),negatives=new Set(previous.negatives);
 const selected=kind==='favorite'?favorites:negatives,other=kind==='favorite'?negatives:favorites;
 if(selected.has(id))selected.delete(id);else {selected.add(id);other.delete(id)}
 return {favorites,negatives};
}
const categoryLeaf=(category:string)=>category.split('/').pop()||category;
export function voiceCategories(entries:VoiceEntry[]){return [...new Set(entries.map(x=>categoryLeaf(x.category)))].sort((a,b)=>a.localeCompare(b))}
export function requiresAudioInput(entry:VoiceEntry){return categoryLeaf(entry.category).toLowerCase()==='audio in'}
export function filterVoices(entries:VoiceEntry[],search:string,category:string,favorites:Set<string>,favoriteOnly:boolean,negatives:Set<string>=new Set(),negativeOnly=false){
 const query=search.trim().normalize('NFKC').toLocaleLowerCase();
 return entries.filter(e=>(!category||categoryLeaf(e.category)===category)&&(!favoriteOnly||favorites.has(e.id))&&(!negativeOnly||negatives.has(e.id))&&(!query||e.name.normalize('NFKC').toLocaleLowerCase().includes(query)));
}
export function parseVoiceCommand(raw:unknown):VoiceCommand|null {
 if(!raw||typeof raw!=='object')return null;const v=raw as Record<string,unknown>;
 if(v.op==='ready'||v.op==='stop')return {op:v.op};
 if(!Number.isInteger(v.track)||Number(v.track)<0||Number(v.track)>11)return null;
 if(v.op==='track'||v.op==='cancel')return {op:v.op,track:Number(v.track)};
 const engine=(v.engine==='internal'||v.engine==='surge'||v.engine==='dexed')?v.engine:null;
 if(v.op==='engine'&&engine)return {op:'engine',track:Number(v.track),engine};
 if(v.op==='choose'&&engine&&Number.isInteger(v.index)&&Number(v.index)>=0&&Number(v.index)<=4095&&typeof v.id==='string'&&v.id.length<=1024)return {op:'choose',track:Number(v.track),engine,index:Number(v.index),id:v.id};
 return null;
}
