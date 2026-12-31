// @vitest-environment jsdom
import {createRef} from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {initialAutoListen} from '../audio/AutoListen';
import {PerformanceA2,type PerformanceA2Props} from '../views/PerformanceA2';

afterEach(cleanup);
function mockProps():PerformanceA2Props{
 const loop={mode:'idle' as const,length:16,step:0,pattern:null,current:null};
 return {videoRef:createRef(),canvasRef:createRef(),isReady:true,isTracking:false,isSmartAudioActive:false,
 frame:{width:640,height:480},gesture:{leftHand:null,rightHand:null},leftNotes:true,currentNoteName:null,currentFilter:.5,playMode:'normal',
 camelot:'8B',scaleName:'Ionian (Major)',keyMode:'auto',scaleMode:'auto',heardNotes:[],bpm:120,tempoMode:'manual',beatPhase:0,hasPhase:false,
 presetNames:['Plucky Keys'],presetIndex:0,externalMidi:false,engine:'internal',onSelectEngine:vi.fn(),masterOutput:.25,masterMuted:false,onMasterOutput:vi.fn(),onMasterMute:vi.fn(),adsr:{attack:.1,decay:.2,sustain:.5,release:.3},arp:{gate:.62,swing:.5},
 tracks:Array.from({length:12},(_,id)=>({id,engine:'internal',level:1,muted:false,solo:false,loop,note:null,octave:0,range:3})),activeTrack:11,onTrackSelect:vi.fn(),onTrackMix:vi.fn(),onCheck:vi.fn(),onToggleJamTrack:vi.fn(),jamAssigned:true,playHarmony:{camelot:'7A',scale:'Aeolian (Natural Minor)'},
 onStart:vi.fn(),onStop:vi.fn(),onSmartAudio:vi.fn(),onSwap:vi.fn(),onFrameSize:vi.fn(),onSelectKey:vi.fn(),onSelectScale:vi.fn(),onKeyMode:vi.fn(),onScaleMode:vi.fn(),onManualBpm:vi.fn(),onAutoTempo:vi.fn(),onShiftPreset:vi.fn(),onAdvanced:vi.fn()};
}
it('MCP permission is directly beside the Track selector, independent of Engine; track 12 and actual harmony are explicit',()=>{
 const p=mockProps();const {container,rerender}=render(<PerformanceA2 {...p}/>);
 const button=screen.getByRole('button',{name:'Assign current track to local MCP'});
 expect(container.querySelector('header')?.contains(button)).toBe(false);
 expect(button.closest('.a2-console-engine')).toBeNull();
 expect(screen.getByRole('combobox',{name:'Sound engine'}).closest('.a2-console-engine')).toBeTruthy();
 const tracks=screen.getByRole('combobox',{name:'Active track'}) as HTMLSelectElement;
 expect(tracks.nextElementSibling).toBe(button);
 expect(button.nextElementSibling?.querySelector('[aria-label="Track gain"]')).toBeTruthy();
 expect(tracks.value).toBe('11');
 expect(tracks.selectedOptions[0].textContent).toContain('Track 12');
 expect(button.getAttribute('aria-pressed')).toBe('true');
 expect(button.title).toContain('Track 12');
 expect(screen.queryByText('Track 12: D Aeolian · MCP · track override')).toBeNull();
 expect((screen.getByRole('combobox',{name:'Scale mode'}) as HTMLSelectElement).value).toBe('Aeolian (Natural Minor)');
 expect(screen.getByRole('button',{name:'7A D minor'}).getAttribute('aria-pressed')).toBe('true');
 fireEvent.click(button);expect(p.onToggleJamTrack).toHaveBeenCalledOnce();
 fireEvent.change(tracks,{target:{value:'9'}});expect(p.onTrackSelect).toHaveBeenCalledWith(9);
 rerender(<PerformanceA2 {...p} activeTrack={9} jamAssigned={false} playHarmony={{camelot:'8B',scale:'Ionian (Major)'}}/>);
 expect(button.getAttribute('aria-pressed')).toBe('false');
 expect(button.title).toContain('Track 10');
 expect(screen.queryByText('Track 12: D Aeolian · MCP · track override')).toBeNull();
 expect((screen.getByRole('combobox',{name:'Scale mode'}) as HTMLSelectElement).value).toBe('Ionian (Major)');
 expect(screen.getByRole('button',{name:'8B C major'}).getAttribute('aria-pressed')).toBe('true');
});
it('shows real Track 11 G Dorian in primary wheel, swatches and dropdown, not the C Ionian global edit reference',()=>{
 const p={...mockProps(),activeTrack:10,camelot:'8B',scaleName:'Ionian (Major)',playHarmony:{camelot:'6A',scale:'Dorian'},harmonyScope:'all' as const,harmonyTargets:Array.from({length:12},(_,i)=>i)};
 const {container,rerender}=render(<PerformanceA2 {...p}/>);
 const pitches='0,2,4,5,7,9,10';
 expect(screen.getByRole('button',{name:'6A G minor'}).getAttribute('aria-pressed')).toBe('true');
 expect(screen.getByRole('button',{name:'8B C major'}).getAttribute('aria-pressed')).toBe('false');
 expect(screen.getByTestId('scale-polygon').getAttribute('data-pitches')).toBe(pitches);
 expect(container.querySelector('.a2-harmony-info strong')?.textContent).toBe('G');
 expect([...container.querySelectorAll('.a2-pitch-cell')].flatMap((el,i)=>el.getAttribute('data-in-scale')==='true'?[i]:[]).join(',')).toBe(pitches);
 expect((screen.getByRole('combobox',{name:'Scale mode'}) as HTMLSelectElement).value).toBe('Dorian');
 expect(screen.queryByText(/track override/)).toBeNull();
 expect(p.onSelectScale).not.toHaveBeenCalled();expect(p.onSelectKey).not.toHaveBeenCalled();
 rerender(<PerformanceA2 {...p} harmonyScope="group" harmonyTargets={[0]} harmonyContours={[{id:0,camelot:'8B',scale:'Ionian (Major)'}]}/>);
 expect(screen.getByTestId('scale-polygon').getAttribute('data-pitches')).toBe(pitches);
 expect(container.querySelector('[data-track-contour="0"]')).toBeTruthy();
 expect(screen.getByRole('button',{name:'6A G minor'}).getAttribute('aria-pressed')).toBe('true');
 expect(p.onSelectScale).not.toHaveBeenCalled();expect(p.onSelectKey).not.toHaveBeenCalled();
 rerender(<PerformanceA2 {...p} harmonyScope="group" harmonyTargets={[]}/>);
 expect(screen.getByRole('button',{name:'6A G minor'}).getAttribute('aria-disabled')).toBe('true');
 expect((screen.getByRole('combobox',{name:'Scale mode'}) as HTMLSelectElement).disabled).toBe(true);
});
it('makes agent Check origin and phase visible, without calling global harmony or tempo controls',()=>{
 const p=mockProps();const {rerender}=render(<PerformanceA2 {...p} onCheck={vi.fn()} checkStatus={{phase:'capture',kind:'harmony'}} checkSource={{source:'mcp',track:12}}/>);
 expect(screen.getByText('MCP T12 · Harmony listening…')).toBeTruthy();
 rerender(<PerformanceA2 {...p} checkStatus={{phase:'analyze',kind:'bpm'}} checkSource={{source:'mcp',track:12}}/>);
 expect(screen.getByText('MCP T12 · BPM analyzing…')).toBeTruthy();
 expect(p.onSelectKey).not.toHaveBeenCalled();expect(p.onSelectScale).not.toHaveBeenCalled();expect(p.onManualBpm).not.toHaveBeenCalled();
});

it('keeps selected two-digit track label compact and the counted Solo alert inside the Engine caption',()=>{
 const p=mockProps();
 const tracks=p.tracks!.map(t=>({...t,solo:[9,10,11].includes(t.id),muted:t.id===11}));
 const {container,rerender}=render(<PerformanceA2 {...p} tracks={tracks}/>);
 const select=screen.getByRole('combobox',{name:'Active track'}) as HTMLSelectElement;
 expect(select.selectedOptions[0].textContent).toBe('Track 12 · empty');
 expect(select.options[9].textContent).toBe('Track 10 · empty · S');
 expect(screen.getByRole('button',{name:'Mute selected track'}).getAttribute('aria-pressed')).toBe('true');
 expect(screen.getByRole('button',{name:'Solo selected track'}).getAttribute('aria-pressed')).toBe('true');
 const badge=container.querySelector('.a2-engine-caption .a2-solo-badge')!;
 expect(badge.textContent).toBe('S×3');
 expect(badge.getAttribute('title')).toBe('Solo: Track 10, Track 11, Track 12');
 expect(badge.getAttribute('data-active')).toBe('true');
 expect(container.querySelector('.a2-mini-mixer .a2-solo-badge')).toBeNull();
 rerender(<PerformanceA2 {...p} tracks={tracks.map(t=>({...t,solo:t.id===0||t.id===11}))}/>);
 expect(badge.textContent).toBe('S1,12');
 expect(badge.getAttribute('title')).toBe('Solo: Track 1, Track 12');
 rerender(<PerformanceA2 {...p} tracks={tracks.map(t=>({...t,solo:t.id===9||t.id===11}))}/>);
 expect(badge.textContent).toBe('S10,12');
 rerender(<PerformanceA2 {...p} tracks={tracks.map(t=>({...t,solo:t.id===11}))}/>);
 expect(badge.textContent).toBe('S12');
 rerender(<PerformanceA2 {...p} tracks={tracks.map(t=>({...t,solo:true}))}/>);
 expect(badge.textContent).toBe('S×12');
 rerender(<PerformanceA2 {...p}/>);
 expect(badge.getAttribute('data-active')).toBe('false');
 expect(badge.getAttribute('aria-hidden')).toBe('true');
});

it('global AUTO Listen requires an explicit click, shows advisory state and keeps native BPM unchanged',()=>{
 const p={...mockProps(),onToggleAutoListen:vi.fn(),autoListen:initialAutoListen()};
 const {rerender}=render(<PerformanceA2 {...p}/>);
 const button=screen.getByRole('button',{name:'AUTO Listen'});
 expect(button.getAttribute('aria-pressed')).toBe('false');
 expect(p.onToggleAutoListen).not.toHaveBeenCalled();
 fireEvent.click(button);expect(p.onToggleAutoListen).toHaveBeenCalledOnce();
 rerender(<PerformanceA2 {...p} autoListen={{...initialAutoListen(),enabled:true,phase:'listening',capturedSeconds:24,latestBpm:[120],rhythmConfidence:{...initialAutoListen().rhythmConfidence,state:'candidate',periodMs:500}}} bpmCheckResults={[120]}/>);
 expect(button.getAttribute('aria-pressed')).toBe('true');
 expect(screen.getByText('EXT 120 · candidate · 24s')).toBeTruthy();
 expect((screen.getByRole('button',{name:'Harmony Check'}) as HTMLButtonElement).disabled).toBe(true);
 expect((screen.getByRole('button',{name:'BPM Check'}) as HTMLButtonElement).disabled).toBe(true);
 expect(screen.getByRole('img',{name:'Tempo pulse'})).toBeTruthy();
 expect(p.onManualBpm).not.toHaveBeenCalled();expect(p.onSelectScale).not.toHaveBeenCalled();expect(p.onSelectKey).not.toHaveBeenCalled();
});

it('same tap control becomes Tap Downbeat only during AUTO and never changes native BPM',()=>{
 const p={...mockProps(),onToggleAutoListen:vi.fn(),onTapDownbeat:vi.fn(),autoListen:initialAutoListen()};
 const {rerender}=render(<PerformanceA2 {...p}/>);
 fireEvent.click(screen.getByRole('button',{name:'Tap tempo'}));expect(p.onTapDownbeat).not.toHaveBeenCalled();
 rerender(<PerformanceA2 {...p} autoListen={{...initialAutoListen(),enabled:true,phase:'listening'}}/>);
 expect(screen.queryByRole('button',{name:'Tap tempo'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Tap Downbeat'}));expect(p.onTapDownbeat).toHaveBeenCalledOnce();
 expect(p.onManualBpm).not.toHaveBeenCalled();expect(p.onSelectScale).not.toHaveBeenCalled();
});
