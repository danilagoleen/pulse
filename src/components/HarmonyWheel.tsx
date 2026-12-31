import {trackColor} from '../music/MixerModel';
import type {Harmony} from '../music/HarmonyScope';
import { CAMELOT_TO_KEY, NOTE_NAMES } from '../music/theory';
import { CAMELOT_ORDER, camelotPitchAngle, orderPitchesOnCamelot, harmonySnapshot, PITCH_COLORS, pointOnCircle, ringSector } from '../music/performanceGeometry';

interface Props { camelot: string; scaleName: string; activePitch: number; onSelectKey: (key: string) => void; contours?:({id:number}&Harmony)[]; soloIds?:number[]; disabled?:boolean; primaryTrack?:number; }
export function HarmonyWheel({camelot, scaleName, activePitch, onSelectKey, contours, soloIds=[], disabled=false, primaryTrack}: Props) {
  const monitoringSolo=soloIds.length>0;const isSolo=(id:number)=>soloIds.includes(id);
  const harmony = harmonySnapshot(camelot, scaleName);
  const point = (n: number, r = 65) => pointOnCircle(150,150,r,camelotPitchAngle(n));
  const vertexPitches = orderPitchesOnCamelot(harmony.pitchClasses);
  const points = vertexPitches.map(n => { const p = point(n); return `${p.x},${p.y}`; }).join(' ');
  const shapes=new Map<string,{tracks:({id:number}&Harmony)[];pitches:number[]}>();
  for(const lane of contours??[]){
    const notes=orderPitchesOnCamelot(harmonySnapshot(lane.camelot,lane.scale).pitchClasses);
    const signature=notes.join(',');
    const entry=shapes.get(signature);
    if(entry)entry.tracks.push(lane);else shapes.set(signature,{tracks:[lane],pitches:notes});
  }
  // Group/Solo contours remain monitoring overlays. If the actually selected
  // lane is outside them, retain its primary shape as a quiet neutral outline.
  const showPrimary=!contours||(primaryTrack!==undefined&&!contours.some(t=>t.id===primaryTrack&&(!monitoringSolo||isSolo(t.id))));
  return <svg className="a2-wheel" viewBox="0 0 300 300" role="group" aria-label="Camelot harmony wheel, 24 keys" data-testid="harmony-wheel" data-solo-monitor={monitoringSolo}>
    <circle cx="150" cy="150" r="146" fill="#111316" stroke="#5b5e64" />
    {CAMELOT_ORDER.map((num,i) => (['B','A'] as const).map(lane => {
      const key = `${num}${lane}`, selected = key === camelot, angle = i*30-90;
      const outer = lane === 'B' ? 144 : 111, inner = lane === 'B' ? 113 : 77;
      const label = pointOnCircle(150,150,(inner+outer)/2,angle);
      const hue = PITCH_COLORS[(num-1)%12];
      const root = CAMELOT_TO_KEY[key];
      return <g key={key} role="button" tabIndex={0} aria-label={`${key} ${root} ${lane === 'B' ? 'major' : 'minor'}`} aria-pressed={selected} aria-disabled={disabled} data-camelot={key}
        onClick={() => {if(!disabled)onSelectKey(key);}} onKeyDown={e => { if (!disabled&&(e.key==='Enter'||e.key===' ')) {e.preventDefault();onSelectKey(key);} }} className="a2-sector">
        <path d={ringSector(150,150,inner,outer,angle-14.8,angle+14.8)} fill={hue} fillOpacity={selected ? 0.84 : lane==='B' ? 0.35 : 0.19} stroke={selected ? '#f3f4f6' : '#22262c'} strokeWidth={selected ? 1.5 : 0.8} />
        <text x={label.x} y={label.y-1} textAnchor="middle" className="a2-wheel-key">{key}</text>
        <text x={label.x} y={label.y+10} textAnchor="middle" className="a2-wheel-root">{root}{lane==='A'?'m':''}</text>
        {(contours??[]).filter(t=>t.camelot===key).map((t,j,arr)=>{const marker=pointOnCircle(150,150,outer-4,angle+(j-(arr.length-1)/2)*Math.min(5,24/Math.max(1,arr.length-1)));return <circle key={t.id} data-track-key={t.id} data-solo={monitoringSolo&&isSolo(t.id)} opacity={monitoringSolo && !isSolo(t.id) ? .25 : 1} cx={marker.x} cy={marker.y} r={monitoringSolo&&isSolo(t.id)?3.4:2.2} fill={trackColor(t.id)} stroke="#16181a" strokeWidth=".6"><title>{`T${t.id+1}: ${t.camelot} · ${t.scale}`}</title></circle>})}
      </g>;
    }))}
    <circle cx="150" cy="150" r="73" fill="#17191d" stroke="#565b65" />
    <circle cx="150" cy="150" r="65" fill="none" stroke="#35383e" />
    {showPrimary&&(harmony.pitchClasses.length > 2 ? <polygon data-testid="scale-polygon" data-pitches={harmony.pitchClasses.join(',')} data-vertex-pitches={vertexPitches.join(',')} points={points} fill={PITCH_COLORS[harmony.tonicPitch]} fillOpacity=".08" stroke="#e0e3e9" strokeOpacity={contours&&monitoringSolo?.35:1} strokeWidth="1.7" /> : <polyline data-testid="scale-polygon" data-pitches={harmony.pitchClasses.join(',')} data-vertex-pitches={vertexPitches.join(',')} points={points} fill="none" stroke="#e0e3e9" strokeOpacity={contours&&monitoringSolo?.35:1} strokeWidth="1.7" />)}
    {Array.from(shapes.entries()).sort((a,b)=>Number(a[1].tracks.some(t=>isSolo(t.id)))-Number(b[1].tracks.some(t=>isSolo(t.id)))).map(([signature,shape])=>{
      const coords=shape.pitches.map(n=>{const p=point(n);return `${p.x},${p.y}`;}).join(' ');
      const displayTracks=monitoringSolo&&shape.tracks.some(t=>isSolo(t.id))?shape.tracks.filter(t=>isSolo(t.id)):shape.tracks;
      const count=displayTracks.length,Tag=shape.pitches.length>2?'polygon':'polyline';
      return <g key={signature} data-testid="harmony-contour" data-tracks={shape.tracks.map(t=>t.id).join(',')} data-pitches={signature} data-solo={shape.tracks.some(t=>isSolo(t.id))} pointerEvents="none">
        <title>{shape.tracks.map(t=>`T${t.id+1}: ${t.camelot} · ${t.scale}`).join(' | ')}</title>
        {displayTracks.map((t,i)=><Tag key={t.id} data-track-contour={t.id} data-solo={monitoringSolo&&isSolo(t.id)} opacity={monitoringSolo && !isSolo(t.id) ? .18 : 1} points={coords} pathLength="100" fill="none" stroke={trackColor(t.id)} strokeWidth={monitoringSolo&&isSolo(t.id)?3.1:2.2} strokeLinecap="round" strokeDasharray={count>1?`${100/count} ${100-100/count}`:undefined} strokeDashoffset={count>1?-100*i/count:undefined}/>)}
      </g>;
    })}
    {NOTE_NAMES.map((name,n) => {
      const p=point(n), inScale=contours?Array.from(shapes.values()).some(s=>(!monitoringSolo||s.tracks.some(t=>isSolo(t.id)))&&s.pitches.includes(n)):harmony.pitchClasses.includes(n), active=n===activePitch;
      return <circle key={name} data-pitch={n} cx={p.x} cy={p.y} r={active ? 5.5 : inScale ? 3.7 : 1.6} fill={inScale || active ? PITCH_COLORS[n] : '#5c6068'} stroke={n===harmony.tonicPitch?'#fff':undefined} strokeWidth="1.5"><title>{name}{inScale?' · in scale':''}{active?' · played':''}</title></circle>;
    })}
    <text x="150" y="148" textAnchor="middle" className="a2-wheel-tonic">{harmony.tonic}</text>
    <text x="150" y="161" textAnchor="middle" className="a2-wheel-root">{primaryTrack!==undefined?"TONIC":monitoringSolo?"SOLO":contours?.length?"REFERENCE":"TONIC"}</text>
  </svg>;
}
