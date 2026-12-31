// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from 'vitest';
import {cleanup,render,screen,fireEvent} from '@testing-library/react';
import {MixerPanel} from '../views/MixerWindow';
import {parseMixerCommand,meterPercent,TRACK_COLORS,type MixerSnapshot} from '../music/MixerModel';
afterEach(cleanup);
const state: MixerSnapshot={active:0,busy:false,tracking:true,error:null,master:{level:.25,muted:false,meter:{peakL:1.1,peakR:.2,rmsL:.6,rmsR:.1}},tracks:Array.from({length:12},(_,id)=>({id,name:'Voice '+(id+1),engine:'internal',level:1,pan:0,muted:false,solo:false,mode:'playing',saved:true,length:16,meter:null}))};
describe('independent mixer',()=>{
 it('validates incoming commands and bounds pan and gains',()=>{expect(parseMixerCommand({op:'pan',id:11,value:-2})).toEqual({op:'pan',id:11,value:-1});expect(parseMixerCommand({op:'level',id:12,value:1})).toBeNull();expect(parseMixerCommand({op:'level',id:1,value:NaN})).toBeNull();expect(parseMixerCommand({op:'mute',id:1,value:1})).toBeNull();expect(parseMixerCommand({op:'hover',id:-1})).toEqual({op:'hover',id:-1});expect(parseMixerCommand({op:'master',value:7})).toEqual({op:'master',value:1});expect(parseMixerCommand({op:'delete',id:0})).toBeNull()});
 it('has 12 distinct colors, exact -6dB meter threshold, and honest clip',()=>{expect(new Set(TRACK_COLORS).size).toBe(12);expect(meterPercent(10**(-6/20))).toBeCloseTo(90);const {container}=render(<MixerPanel state={state} send={vi.fn()}/>);expect(container.querySelectorAll('.mix-channel')).toHaveLength(12);expect(container.querySelectorAll('.mix-meter-lane[data-clip=true]')).toHaveLength(1);expect(container.querySelectorAll('video,canvas')).toHaveLength(0)});
 it('adjusts an inactive track without selecting it and dispatches exact target',()=>{const send=vi.fn();const {rerender}=render(<MixerPanel state={state} send={send}/>);fireEvent.change(screen.getByRole('slider',{name:'Track 12 pan'}),{target:{value:'-75'}});expect(send).toHaveBeenCalledWith({op:'pan',id:11,value:-.75});fireEvent.change(screen.getByRole('slider',{name:'Track 7 volume'}),{target:{value:'25'}});expect(send).toHaveBeenCalledWith({op:'level',id:6,value:.25});fireEvent.click(screen.getByRole('button',{name:'Track 8 solo'}));expect(send).toHaveBeenCalledWith({op:'solo',id:7,value:true});fireEvent.click(screen.getByRole('button',{name:/TRACK 08/}));expect(send).toHaveBeenCalledWith({op:'select',id:7});rerender(<MixerPanel state={{...state,active:7}} send={send}/>);expect(screen.getByRole('button',{name:/TRACK 08/}).getAttribute('aria-pressed')).toBe('true')});
});

it('reserved harmony rings target only selection, never solo or active lane',()=>{
 const send=vi.fn();const {rerender,container}=render(<MixerPanel state={{...state,harmonySelection:{enabled:true,ids:[1]}}} send={send}/>);
 expect(container.querySelectorAll('.mix-harmony-slot')).toHaveLength(12);
 expect(screen.getByRole('button',{name:'Harmony target Track 2'}).getAttribute('aria-pressed')).toBe('true');
 fireEvent.click(screen.getByRole('button',{name:'Harmony target Track 3'}));
 expect(send).toHaveBeenCalledTimes(1);expect(send).toHaveBeenCalledWith({op:'harmonyToggle',id:2});
 expect(parseMixerCommand({op:'harmonyToggle',id:12})).toBeNull();expect(parseMixerCommand({op:'harmonyToggle',id:2})).toEqual({op:'harmonyToggle',id:2});
 rerender(<MixerPanel state={{...state,harmonySelection:{enabled:false,ids:[1]}}} send={send}/>);
 expect(container.querySelectorAll('.mix-harmony-slot')).toHaveLength(12);expect(screen.queryByRole('button',{name:'Harmony target Track 2'})).toBeNull();
});

it('keeps the full preset name in a tooltip while engine labels stay short',()=>{
 const tracks=state.tracks.map((t,id)=>id===0?{...t,name:'Very Long Synth Preset Name',engine:'internal' as const}:id===1?{...t,engine:'surge' as const}:t);
 render(<MixerPanel state={{...state,tracks}} send={vi.fn()}/>);
 expect(screen.getByTitle('Very Long Synth Preset Name')).toBeTruthy();
 expect(screen.getAllByTitle('Internal (native preview)')[0].textContent).toBe('Internal');
 expect(screen.getByTitle('Surge XT').textContent).toBe('Surge XT');
});

it('shows every key in ALL and selected modes, with a noninteractive grey ring in ALL',()=>{
 const send=vi.fn(),tracks=state.tracks.map((t,id)=>({...t,harmony:{camelot:id===2?'7B':'8B',scale:'Dorian'}}));
 const {rerender}=render(<MixerPanel state={{...state,tracks,harmonySelection:{enabled:false,ids:[2]}}} send={send}/>);
 const key=screen.getByRole('button',{name:'Track 3 harmony key 7B'}) as HTMLButtonElement;
 expect(key.disabled).toBe(true);expect(key.textContent).toContain('7B');expect(key.getAttribute('aria-pressed')).toBe('false');
 fireEvent.click(key);expect(send).not.toHaveBeenCalled();
 rerender(<MixerPanel state={{...state,tracks,harmonySelection:{enabled:true,ids:[2]}}} send={send}/>);
 const target=screen.getByRole('button',{name:'Harmony target Track 3'});expect(target.textContent).toContain('7B');expect(target.getAttribute('aria-pressed')).toBe('true');
});

it('AUTO REC is independent of note REC; read locks only recorded parameters',()=>{
 const send=vi.fn();render(<MixerPanel state={{...state,automation:{armed:false,enabled:true,undo:true,hasCurves:true},tracks:state.tracks.map((t,i)=>i===0?{...t,autoRead:['level']}:t)}} send={send}/>);
 fireEvent.click(screen.getByRole('button',{name:'● AUTO REC'}));expect(send).toHaveBeenCalledWith({op:'record'});
 fireEvent.click(screen.getByRole('button',{name:'AUTO'}));expect(send).toHaveBeenCalledWith({op:'autoToggle'});
 expect((screen.getByRole('slider',{name:'Track 1 volume'}) as HTMLInputElement).disabled).toBe(true);
 expect((screen.getByRole('slider',{name:'Track 1 pan'}) as HTMLInputElement).disabled).toBe(false);
 expect(parseMixerCommand({op:'autoUndo'})).toEqual({op:'autoUndo'});
});

it('shows true mixer transport state with one fixed Play label and no pretend Pause',()=>{
 const send=vi.fn();
 const {rerender}=render(<MixerPanel state={{...state,transport:'stopped'}} send={send}/>);
 const play=()=>screen.getByRole('button',{name:'Play mix'});
 expect(play().getAttribute('aria-pressed')).toBe('false');fireEvent.click(play());expect(send).toHaveBeenCalledWith({op:'playAll'});
 rerender(<MixerPanel state={{...state,transport:'starting'}} send={send}/>);expect(play().getAttribute('aria-pressed')).toBe('true');expect(play().getAttribute('data-transport')).toBe('starting');expect((play() as HTMLButtonElement).disabled).toBe(true);
 rerender(<MixerPanel state={{...state,transport:'count-in'}} send={send}/>);expect(play().getAttribute('data-transport')).toBe('count-in');
 rerender(<MixerPanel state={{...state,transport:'playing'}} send={send}/>);expect(play().getAttribute('aria-pressed')).toBe('true');expect(play().textContent).toBe('▶ Play');expect((play() as HTMLButtonElement).disabled).toBe(false);
 expect(screen.queryByRole('button',{name:'Pause'})).toBeNull();
});

it('keeps duration display outside the transport with a fixed timecode format',()=>{
 const send=vi.fn();const {rerender,container}=render(<MixerPanel state={{...state,automation:{armed:true,enabled:true,undo:false,hasCurves:false,position:48000*9}}} send={send}/>);
 const timer=()=>container.querySelector('.mix-timecode')!;
 expect(timer().textContent).toBe('00:00:09 / --:--:--');expect(timer().closest('.mix-transport')).toBeNull();
 rerender(<MixerPanel state={{...state,automation:{armed:false,enabled:true,undo:true,hasCurves:true,position:48000*61,duration:48000*3670}}} send={send}/>);
 expect(timer().textContent).toBe('00:01:01 / 01:01:10');
 rerender(<MixerPanel state={state} send={send}/>);expect(timer().textContent).toBe('--:--:-- / --:--:--');
 expect(timer().closest('.mix-heading')).toBeTruthy();
});
