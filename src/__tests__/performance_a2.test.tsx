// @vitest-environment jsdom
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PerformanceA2, type PerformanceA2Props } from '../views/PerformanceA2';
import { harmonySnapshot, pitchClass, PITCH_COLORS, CAMELOT_MAJOR_PITCH_ORDER, camelotPitchAngle, orderPitchesOnCamelot } from '../music/performanceGeometry';
import { getMidiScaleNotesForKeyAndScale, quantizeToNamedScale, CAMELOT_TO_KEY } from '../music/theory';
import { SCALES_DB } from '../music/scales_db';
import { readLiveGestureControls } from '../music/liveGestureControls';
import { INTERNAL_DEFAULTS } from '../audio/ToneControls';

afterEach(cleanup);
const props=():PerformanceA2Props=>({videoRef:createRef(),canvasRef:createRef(),isReady:true,isTracking:false,isSmartAudioActive:false,
  frame:{width:640,height:480},gesture:{leftHand:null,rightHand:null},leftNotes:true,currentNoteName:null,currentFilter:.5,playMode:'normal',
  camelot:'8B',scaleName:'Ionian (Major)',keyMode:'auto',scaleMode:'auto',heardNotes:[],bpm:120,tempoMode:'auto',beatPhase:0,hasPhase:false,
  presetNames:['Theremin Classic','Moog Bass'],presetIndex:0,externalMidi:false,masterOutput:.25,masterMuted:false,onMasterOutput:vi.fn(),onMasterMute:vi.fn(),adsr:{attack:.1,decay:.2,sustain:.5,release:.3},arp:{gate:.62,swing:.5},
  onStart:vi.fn(),onStop:vi.fn(),onSmartAudio:vi.fn(),onSwap:vi.fn(),onFrameSize:vi.fn(),onSelectKey:vi.fn(),onSelectScale:vi.fn(),onKeyMode:vi.fn(),onScaleMode:vi.fn(),onManualBpm:vi.fn(),onAutoTempo:vi.fn(),onShiftPreset:vi.fn(),onAdvanced:vi.fn()});
const hand=(x:number,y:number,pinch:boolean)=>({x,y,z:0,isPinching:pinch,landmarks:Array.from({length:21},(_,i)=>({x:Math.min(.99,x+i*.001),y,z:0}))});

describe('Pulse A2',()=>{
  it('keeps transport above the playfield and Harmony within the NOTES role, without pretending the sequencer works',()=>{
    const {container}=render(<PerformanceA2 {...props()}/>);
    const transport=screen.getByRole('region',{name:'Performance transport'});
    expect(transport.contains(screen.getByRole('spinbutton',{name:'Manual BPM'}))).toBe(true);
    expect(transport.contains(screen.getByRole('button',{name:'Next voice'}))).toBe(true);
    expect(screen.getByTestId('pitch-panel').contains(screen.getByTestId('harmony-wheel'))).toBe(true);
    expect(screen.getByText('Planned · 16–256 steps · Relative / Fixed')).toBeTruthy();
    expect(container.querySelector('.a2-wide-status')?.querySelectorAll('button')).toHaveLength(0);
  });
  it('starts with no fabricated hands, visible video, microphone or camera request',()=>{
    const p=props();const {container}=render(<PerformanceA2 {...p}/>);
    expect(screen.queryByTestId('hand-left')).toBeNull();expect(screen.queryByTestId('hand-right')).toBeNull();
    const video=screen.getByTestId('hidden-camera-source');expect(video.getAttribute('aria-hidden')).toBe('true');expect(video.className).toBe('a2-private-camera');Object.defineProperty(video,'videoWidth',{value:1280});Object.defineProperty(video,'videoHeight',{value:720});fireEvent.loadedMetadata(video);expect(p.onFrameSize).toHaveBeenCalledWith({width:1280,height:720});
    expect(screen.getByTestId('hidden-tracker-canvas').hasAttribute('hidden')).toBe(true);
    expect(container.querySelectorAll('image,img')).toHaveLength(0);expect(p.onStart).not.toHaveBeenCalled();expect(p.onSmartAudio).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Start camera'}));expect(p.onStart).toHaveBeenCalledOnce();
  });
  it('keeps the full camera frame, real landmarks and role swap without geometry distortion',()=>{
    const p={...props(),isTracking:true,frame:{width:1920,height:1080},gesture:{leftHand:hand(.1,.2,true),rightHand:hand(.9,.8,false)},currentNoteName:'E4'};
    const {rerender}=render(<PerformanceA2 {...p}/>);
    const field=screen.getByTestId('camera-playfield');expect(field.getAttribute('viewBox')).toBe('0 0 1920 1080');expect(field.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
    expect(screen.getByTestId('hand-left').querySelectorAll('[data-landmark]')).toHaveLength(21);expect(screen.getByTestId('hand-right').querySelectorAll('[data-landmark]')).toHaveLength(21);
    expect(screen.getByTestId('control-left').getAttribute('cx')).toBe('192');expect(screen.getByTestId('hand-left').getAttribute('data-role')).toBe('NOTES');
    fireEvent.click(screen.getByRole('button',{name:'Swap hands'}));expect(p.onSwap).toHaveBeenCalledOnce();
    rerender(<PerformanceA2 {...p} leftNotes={false}/>);expect(screen.getByTestId('hand-left').getAttribute('data-role')).toBe('FX');expect(screen.getByTestId('hand-right').getAttribute('data-role')).toBe('NOTES');
    expect(screen.getByText('E4')).toBeTruthy();expect(screen.getByText('Y · cutoff (up = higher)')).toBeTruthy();
  });
  it('FX Hold hides only the FX hand and never substitutes it for NOTES across Swap Hands',()=>{
    const p={...props(),isTracking:true,gesture:{leftHand:hand(.1,.2,true),rightHand:hand(.9,.8,true)},toneOpen:true,toneValues:INTERNAL_DEFAULTS,toneMapping:{x:'gain' as const,y:'cutoff' as const},onToneOpen:vi.fn(),onToneParameter:vi.fn(),onToneMapping:vi.fn()};
    const {rerender}=render(<PerformanceA2 {...p}/>);expect(screen.getByTestId('hand-left')).toBeTruthy();expect(screen.queryByTestId('hand-right')).toBeNull();expect(screen.getByText('NOTES live · FX hand off')).toBeTruthy();
    rerender(<PerformanceA2 {...p} leftNotes={false}/>);expect(screen.queryByTestId('hand-left')).toBeNull();expect(screen.getByTestId('hand-right')).toBeTruthy();
    rerender(<PerformanceA2 {...p} gesture={{leftHand:null,rightHand:p.gesture.rightHand}}/>);expect(screen.queryByTestId('hand-left')).toBeNull();expect(screen.queryByTestId('hand-right')).toBeNull();expect(screen.getByText('Show your NOTES hand inside the frame')).toBeTruthy();
    rerender(<PerformanceA2 {...p} toneOpen={false}/>);expect(screen.getByTestId('hand-left')).toBeTruthy();expect(screen.getByTestId('hand-right')).toBeTruthy();
  });
  it('shows all actual keys and named modes with geometry matching the engine',()=>{
    const p=props();const {container}=render(<PerformanceA2 {...p}/>);
    expect(container.querySelectorAll('[data-camelot]')).toHaveLength(24);expect(screen.getByRole('combobox',{name:'Scale mode'}).querySelectorAll('option')).toHaveLength(33);expect(SCALES_DB).toHaveLength(33);
    const expected=harmonySnapshot('8B','Ionian (Major)');expect(expected.pitchClasses).toEqual([0,2,4,5,7,9,11]);expect(screen.getByTestId('scale-polygon').getAttribute('data-pitches')).toBe(expected.pitchClasses.join(','));
    fireEvent.click(screen.getByRole('button',{name:'7A D minor'}));expect(p.onSelectKey).toHaveBeenCalledWith('7A');
    fireEvent.change(screen.getByRole('combobox',{name:'Scale mode'}),{target:{value:'Dorian'}});expect(p.onSelectScale).toHaveBeenCalledWith('Dorian');
  });
  it('manual BPM is a real callback and locking / auto / phase labels are honest',()=>{
    const p=props();const {rerender}=render(<PerformanceA2 {...p}/>);
    const input=screen.getByRole('spinbutton',{name:'Manual BPM'});fireEvent.focus(input);fireEvent.blur(input);expect(p.onManualBpm).not.toHaveBeenCalled();
    fireEvent.change(input,{target:{value:'118'}});fireEvent.blur(input);expect(p.onManualBpm).toHaveBeenCalledWith(118);
    fireEvent.click(screen.getByRole('button',{name:'Tempo auto'}));expect(p.onAutoTempo).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Tempo pulse, not synchronized')).toBeTruthy();
    fireEvent.change(input,{target:{value:'20'}});fireEvent.blur(input);expect(p.onManualBpm).toHaveBeenCalledWith(20);fireEvent.keyDown(screen.getByRole('slider',{name:'Tempo knob'}),{key:'Home'});expect(p.onManualBpm).toHaveBeenCalledWith(20);
    rerender(<PerformanceA2 {...p} isSmartAudioActive hasPhase beatPhase={.45} bpm={118}/>);
    expect(screen.getByLabelText('Estimated beat phase')).toBeTruthy();expect(screen.queryByLabelText('Tempo pulse, not synchronized')).toBeNull();
  });
  it('has an always-available independent master output fader and mute',()=>{
    const p=props();const {rerender}=render(<PerformanceA2 {...p}/>);
    const slider=screen.getByRole('slider',{name:'Master output volume'});expect((slider as HTMLInputElement).value).toBe('25');fireEvent.change(slider,{target:{value:'10'}});expect(p.onMasterOutput).toHaveBeenCalledWith(.1);
    fireEvent.click(screen.getByRole('button',{name:'Mute internal output'}));expect(p.onMasterMute).toHaveBeenCalledOnce();
    rerender(<PerformanceA2 {...p} masterMuted externalMidi/>);expect(screen.getByRole('button',{name:'Unmute internal output'}).getAttribute('aria-pressed')).toBe('true');expect(screen.getByText('Output · internal only')).toBeTruthy();
  });
  it('shows explicitly selectable Surge with common output and preset-relative filter',()=>{
    const onSelectEngine=vi.fn();const p={...props(),engine:'surge' as const,onSelectEngine,presetNames:['Silk Lead','Ladder Bass'],presetIndex:1,isTracking:true,gesture:{leftHand:hand(.1,.2,true),rightHand:hand(.9,.8,false)}};
    render(<PerformanceA2 {...p}/>);
    expect(screen.getByRole('combobox',{name:'Sound engine'})).toBeTruthy();
    expect(screen.getByText('Ladder Bass')).toBeTruthy();
    expect(screen.getByRole('button',{name:'Mute output'})).toBeTruthy();
    expect(screen.getByText('Y · output cutoff')).toBeTruthy();
    expect(screen.getByRole('img',{name:/Notes gesture axes: X pitch low to high; Y up legato, down ARP/})).toBeTruthy();
    expect(screen.queryByText('Waiting for hand')).toBeNull();expect(screen.queryByText('Pitch / notes')).toBeNull();
    fireEvent.change(screen.getByRole('combobox',{name:'Sound engine'}),{target:{value:'internal'}});
    expect(onSelectEngine).toHaveBeenCalledWith('internal');
  });
  it('moves role panels, changes octave, and exposes genuine envelope and XY callbacks',()=>{
    const p={...props(),toneValues:INTERNAL_DEFAULTS,toneMapping:{x:'attack' as const,y:'cutoff' as const},toneOpen:true,onToneOpen:vi.fn(),onTonePreview:vi.fn(),onToneParameter:vi.fn(),onToneMapping:vi.fn(),onOctave:vi.fn(),octave:0};
    const {rerender}=render(<PerformanceA2 {...p}/>);expect(screen.getByTestId('pitch-panel').parentElement?.getAttribute('data-notes-left')).toBe('true');
    fireEvent.click(screen.getByRole('button',{name:'Octave up'}));expect(p.onOctave).toHaveBeenCalledWith(1);
    fireEvent.change(screen.getByRole('slider',{name:'Attack'}),{target:{value:.7}});expect(p.onToneParameter).toHaveBeenCalledWith('attack',.7);
    fireEvent.change(screen.getByRole('combobox',{name:'Y mapping'}),{target:{value:'release'}});expect(p.onToneMapping).toHaveBeenCalledWith('y','release');
    fireEvent.click(screen.getByRole('button',{name:'Preview note'}));expect(p.onTonePreview).toHaveBeenCalledOnce();fireEvent.click(screen.getByRole('button',{name:'FX Hold'}));expect(p.onToneOpen).toHaveBeenCalledWith(false);
    rerender(<PerformanceA2 {...p} leftNotes={false} octave={1}/>);expect(screen.getByTestId('fx-panel').parentElement?.getAttribute('data-notes-left')).toBe('false');expect(screen.getByLabelText('Octave offset').textContent).toBe('+1');
  });
  it('keeps advanced controls reachable without a legacy switch',()=>{
    const p=props();render(<PerformanceA2 {...p}/>);fireEvent.click(screen.getByRole('button',{name:'Advanced controls'}));expect(screen.queryByRole('button',{name:'Legacy'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Next voice'}));
    expect(p.onAdvanced).toHaveBeenCalledOnce();expect(p.onShiftPreset).toHaveBeenCalledWith(1);
  });
});

describe('A2 musical data and live callback contract',()=>{
  it('has canonical unique 12-note roots per Camelot lane with correct relative majors',()=>{
    expect(Object.keys(CAMELOT_TO_KEY)).toHaveLength(24);expect(PITCH_COLORS).toHaveLength(12);
    const m=['G#','D#','A#','F','C','G','D','A','E','B','F#','C#'];const M=['B','F#','C#','G#','D#','A#','F','C','G','D','A','E'];
    for(let n=1;n<=12;n++){
      expect(CAMELOT_TO_KEY[`${n}A`]).toBe(m[n-1]);expect(CAMELOT_TO_KEY[`${n}B`]).toBe(M[n-1]);
      expect((pitchClass(M[n-1])-pitchClass(m[n-1])+12)%12).toBe(3);
      for(const lane of ['A','B']){
        const key=`${n}${lane}`, h=harmonySnapshot(key,'Dorian');const root=pitchClass(CAMELOT_TO_KEY[key]);
        expect(h.tonicPitch).toBe(root);expect(h.pitchClasses).toContain(root);expect(h.pitchClasses).toEqual([...new Set(getMidiScaleNotesForKeyAndScale(key,'Dorian').map(x=>x%12))].sort((a,b)=>a-b));
        expect(quantizeToNamedScale(.4,key,'Dorian')%12).toEqual(expect.any(Number));expect(h.pitchClasses).toContain(quantizeToNamedScale(.4,key,'Dorian')%12);
      }
    }
  });
  it('includes the tonic and exact interval set, including E Ryuku, across all modes and keys',()=>{
    for(const [camelot,tonic] of Object.entries(CAMELOT_TO_KEY)){
      for(const scale of SCALES_DB){
        const root=pitchClass(tonic);
        const expected=[...new Set(scale.intervals.map(i=>(root+i)%12))].sort((a,b)=>a-b);
        expect(harmonySnapshot(camelot,scale.name).pitchClasses).toEqual(expected);
        expect(expected).toContain(root);
      }
    }
    const p={...props(),camelot:'12B',scaleName:'Ryuku',isTracking:true,currentNoteName:'E4'};
    const {container}=render(<PerformanceA2 {...p}/>);
    expect(screen.getByTestId('scale-polygon').getAttribute('data-pitches')).toBe('3,4,8,9,11');
    expect(container.querySelector('[data-pitch="4"]')?.getAttribute('r')).toBe('5.5');
  });
  it('places actual Ryuku E vertices on the matching outer Camelot B root rays',()=>{
    const p={...props(),camelot:'12B',scaleName:'Ryuku',isTracking:true,currentNoteName:'E4'};
    const {container}=render(<PerformanceA2 {...p}/>);
    const polygon=screen.getByTestId('scale-polygon');
    expect(polygon.getAttribute('data-vertex-pitches')).toBe('4,11,8,3,9');
    const vertices=polygon.getAttribute('points')!.split(' ').map(pair=>pair.split(',').map(Number));
    const expectedRoots=['12B','1B','4B','5B','11B'];
    vertices.forEach(([x,y],i)=>{
      const n=[4,11,8,3,9][i], dot=container.querySelector('[data-pitch="'+n+'"]')!;
      expect(x).toBeCloseTo(Number(dot.getAttribute('cx')),6);
      expect(y).toBeCloseTo(Number(dot.getAttribute('cy')),6);
      const sector=container.querySelector('[data-camelot="'+expectedRoots[i]+'"] text')!;
      const sx=Number(sector.getAttribute('x'))-150;
      const sy=Number(sector.getAttribute('y'))+1-150;
      expect((x-150)*sy-(y-150)*sx).toBeCloseTo(0,4);
      expect((x-150)*sx+(y-150)*sy).toBeGreaterThan(0);
    });
    expect(vertices[0][0]).toBeCloseTo(150,6);expect(vertices[0][1]).toBeCloseTo(85,6);
    expect(container.querySelector('[data-pitch="4"]')?.getAttribute('r')).toBe('5.5');
  });
  it('uses unique major-root positions, and orders every 24×33 scale without changing its pitch set',()=>{
    const expected=[4,11,6,1,8,3,10,5,0,7,2,9];
    expect(CAMELOT_MAJOR_PITCH_ORDER).toEqual(expected);
    expected.forEach((n,i)=>expect(camelotPitchAngle(n)).toBe(i*30-90));
    for(const key of Object.keys(CAMELOT_TO_KEY)){
      for(const scale of SCALES_DB){
        const h=harmonySnapshot(key,scale.name), ordered=orderPitchesOnCamelot(h.pitchClasses);
        expect([...ordered].sort((a,b)=>a-b)).toEqual(h.pitchClasses);
        expect(ordered.map(camelotPitchAngle)).toEqual(ordered.map(camelotPitchAngle).sort((a,b)=>a-b));
      }
    }
  });
  it('a camera callback registered earlier reads newly selected key, scale, BPM and output',()=>{
    const key={current:'8B'},scale={current:'Ionian (Major)'},bpm={current:120},external={current:false};
    const registered=()=>{const c=readLiveGestureControls(key,scale,bpm,external);return {...c,note:quantizeToNamedScale(.5,c.key,c.scale)};};
    expect(registered()).toMatchObject({key:'8B',bpm:120,external:false});key.current='7A';scale.current='Dorian';bpm.current=118;external.current=true;
    expect(registered()).toEqual({key:'7A',scale:'Dorian',bpm:118,external:true,note:quantizeToNamedScale(.5,'7A','Dorian')});
  });
});

it('explicit ARP controls emit independent patches and show real interval',()=>{
 const onArpSettings=vi.fn();render(<PerformanceA2 {...props()} arpSettings={{rate:'16n',pattern:'up',span:3,gate:.62,swing:.5}} effectiveArpRate="16n" onArpSettings={onArpSettings}/>);
 fireEvent.change(screen.getByLabelText('ARP Rate'),{target:{value:'4n'}});expect(onArpSettings).toHaveBeenLastCalledWith({rate:'4n'});
 fireEvent.change(screen.getByLabelText('ARP Pattern'),{target:{value:'downUp'}});expect(onArpSettings).toHaveBeenLastCalledWith({pattern:'downUp'});
 fireEvent.change(screen.getByLabelText('ARP Notes'),{target:{value:'5'}});expect(onArpSettings).toHaveBeenLastCalledWith({span:5});
 fireEvent.change(screen.getByLabelText('ARP Gate'),{target:{value:'45'}});expect(onArpSettings).toHaveBeenLastCalledWith({gate:.45});
 fireEvent.change(screen.getByLabelText('ARP Swing'),{target:{value:'65'}});expect(onArpSettings).toHaveBeenLastCalledWith({swing:.65});
 expect(screen.getByText(/125 ms · Free/)).toBeTruthy();
});

it('shows relative gesture controls and colors the same physical cell for the selected key',()=>{
 const p=props(),onLoopLength=vi.fn(),onLoopRecord=vi.fn(),onLoopPlay=vi.fn(),onLoopStop=vi.fn();
 const frame={notes:{x:.01,y:.2,isPinching:true},fx:null};
 const loop={mode:'idle' as const,length:16,pattern:{version:1 as const,length:16,frames:[{t:0,...frame}]},step:0,cycle:0,current:null};
 const {rerender}=render(<PerformanceA2 {...p} isTracking loop={loop} onLoopLength={onLoopLength} onLoopRecord={onLoopRecord} onLoopPlay={onLoopPlay} onLoopStop={onLoopStop}/>);
 const trail=screen.getByTestId('sequence-trail');const cell=trail.querySelector('[data-sequence-cell]')!;expect(cell).toBeTruthy();const color=cell.getAttribute('fill');const id=cell.getAttribute('data-sequence-cell');
 fireEvent.change(screen.getByLabelText('Sequence length'),{target:{value:'256'}});expect(onLoopLength).toHaveBeenCalledWith(256);fireEvent.click(screen.getByRole('button',{name:'Record gesture loop'}));expect(onLoopRecord).toHaveBeenCalledOnce();fireEvent.click(screen.getByRole('button',{name:'Play gesture loop'}));expect(onLoopPlay).toHaveBeenCalledOnce();
 rerender(<PerformanceA2 {...p} isTracking camelot="2B" loop={{...loop,mode:'playing',current:frame}} onLoopStop={onLoopStop}/>);
 const changed=screen.getByTestId('sequence-trail').querySelector('[data-sequence-cell]')!;expect(changed.getAttribute('data-sequence-cell')).toBe(id);expect(changed.getAttribute('fill')).not.toBe(color);expect(screen.getByTestId('sequence-playhead')).toBeTruthy();expect((screen.getByRole('button',{name:'Record gesture loop'}) as HTMLButtonElement).disabled).toBe(false);fireEvent.click(screen.getByRole('button',{name:'Stop gesture loop'}));expect(onLoopStop).toHaveBeenCalledOnce();
});

it('places sequence transport below tempo, and shows 256 as 16 groups plus 16 detailed ticks without digits in cells',()=>{
 const p=props(),frame={notes:{x:.01,y:.2,isPinching:true},fx:null};const loop={mode:'playing' as const,length:256,pattern:{version:1 as const,length:256,frames:[{t:0,...frame},{t:16,notes:{x:.8,y:.7,isPinching:true},fx:null},{t:17,notes:null,fx:null}]},step:19,position:19,cycle:0,current:null};
 const {container}=render(<PerformanceA2 {...p} loop={loop}/>);
 const rec=screen.getByRole('button',{name:'Record gesture loop'});expect(screen.getByRole('region',{name:'Performance transport'}).contains(rec)).toBe(true);expect(screen.getAllByLabelText('Sequence length')).toHaveLength(1);expect(screen.queryByLabelText('Sequence quick length')).toBeNull();
 const timer=screen.getByTestId('sequence-timer');expect(timer.querySelectorAll('[data-sequence-group]')).toHaveLength(16);expect(timer.querySelectorAll('[data-sequence-tick]')).toHaveLength(16);
 expect(screen.getByRole('region',{name:'Tempo'}).contains(screen.getByLabelText('Current sequence step'))).toBe(true);expect(screen.getByLabelText('Current sequence step').textContent).toBe('20/256');
 expect(timer.querySelector('[data-sequence-group="1"]')?.getAttribute('data-current')).toBe('true');expect(timer.querySelector('[data-sequence-tick="3"]')?.getAttribute('data-current')).toBe('true');
 const trail=screen.getByTestId('sequence-trail');const cells=trail.querySelectorAll('[data-sequence-cell]');expect(cells).toHaveLength(2);expect(Number(cells[0].getAttribute('fill-opacity'))).toBeGreaterThan(Number(cells[1].getAttribute('fill-opacity')));expect(trail.querySelectorAll('text')).toHaveLength(0);
 expect(container.querySelector('.a2-wide-status')?.contains(rec)).toBe(false);
});

it('keeps the same pitch indicator mounted regardless of coincidence',()=>{
 const p=props();const loop={mode:'playing' as const,length:16,pattern:null,step:0,cycle:0,current:null};
 const lane=(id:number,note:number)=>({id,engine:'internal' as const,level:1,muted:false,solo:false,loop,note,octave:0,range:3 as const});
 const {rerender}=render(<PerformanceA2 {...p} loop={loop} tracks={[lane(0,60),lane(1,61)]} activeTrack={0}/>);
 const marker=screen.getByTestId('same-pitch');expect(marker.getAttribute('data-active')).toBe('false');
 rerender(<PerformanceA2 {...p} loop={loop} tracks={[lane(0,60),lane(1,60)]} activeTrack={0}/>);
 expect(screen.getByTestId('same-pitch')).toBe(marker);expect(marker.getAttribute('data-active')).toBe('true');
 rerender(<PerformanceA2 {...p} loop={loop} tracks={[lane(0,60),lane(1,65)]} activeTrack={0}/>);
 expect(screen.getByTestId('same-pitch')).toBe(marker);expect(marker.getAttribute('data-active')).toBe('false');
});

it('keeps Full Range effective octave at zero and restores previous offset when a narrower range is selected',()=>{
 const p=props();const onOctave=vi.fn();const {rerender}=render(<PerformanceA2 {...p} noteRange="full" octave={2} onOctave={onOctave}/>);
 expect(screen.getByLabelText('Octave offset').textContent).toBe('0');expect((screen.getByRole('button',{name:'Octave up'}) as HTMLButtonElement).disabled).toBe(true);
 expect((screen.getByRole('button',{name:'Octave down'}) as HTMLButtonElement).disabled).toBe(true);
 rerender(<PerformanceA2 {...p} noteRange={3} octave={2} onOctave={onOctave}/>);expect(screen.getByLabelText('Octave offset').textContent).toBe('+2');
});
it('track gain knob gives a visible value and supports keyboard and reset',()=>{
 const p=props(),onTrackMix=vi.fn(),onLoopLength=vi.fn();const loop={mode:'playing' as const,length:16,pendingLength:32,pattern:null,step:3,cycle:1,current:null};
 render(<PerformanceA2 {...p} loop={loop} tracks={[{id:0,engine:'internal',level:0,muted:false,solo:false,loop,note:null,octave:0,range:3}]} activeTrack={0} onTrackMix={onTrackMix} onLoopLength={onLoopLength}/>);
 const gain=screen.getByRole('slider',{name:'Track gain'});expect(gain.getAttribute('aria-valuenow')).toBe('0');fireEvent.keyDown(gain,{key:'ArrowUp'});expect(onTrackMix).toHaveBeenLastCalledWith({level:.01});
 fireEvent.doubleClick(gain);expect(onTrackMix).toHaveBeenLastCalledWith({level:1});
 const length=screen.getByRole('combobox',{name:'Sequence length'}) as HTMLSelectElement;expect(length.disabled).toBe(false);expect(length.value).toBe('32');
 expect([...length.options].map(o=>Number(o.value)).sort((a,b)=>a-b)).toEqual(Array.from({length:256},(_,i)=>i+1));
 fireEvent.change(length,{target:{value:'64'}});expect(onLoopLength).toHaveBeenCalledWith(64);
 fireEvent.change(length,{target:{value:'17'}});expect(onLoopLength).toHaveBeenCalledWith(17);
});

it('moves the single ARP control set below Harmony only on a roomy viewport',async()=>{
 const original=window.matchMedia;let room=true,change:(()=>void)|undefined;
 Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({get matches(){return room},addEventListener:(_e:string,fn:()=>void)=>{change=fn},removeEventListener:()=>{}})});
 try{
 const {DEFAULT_ARP}=await import('../audio/ArpControls');const p={...props(),arpSettings:DEFAULT_ARP,onArpSettings:vi.fn()};
 const {container}=render(<PerformanceA2 {...p}/>);
 expect(screen.getByTestId('pitch-panel').contains(screen.getByLabelText('ARP Pattern'))).toBe(true);
 expect(container.querySelector('.a2-program-reserve')).toBeTruthy();
 expect(screen.getAllByLabelText('ARP Rate')).toHaveLength(1);
 room=false;act(()=>change?.());
 expect(screen.getByTestId('pitch-panel').contains(screen.getByLabelText('ARP Pattern'))).toBe(false);
 expect(screen.getAllByLabelText('ARP Rate')).toHaveLength(1);
 fireEvent.change(screen.getByLabelText('ARP Gate'),{target:{value:'50'}});expect(p.onArpSettings).toHaveBeenCalledWith({gate:.5});
 }finally{Object.defineProperty(window,'matchMedia',{configurable:true,value:original})}
});
it('Solo highlights a monitored contour without changing the edit controls',()=>{
 const p={...props(),harmonyScope:'group' as const,harmonyTargets:[0],harmonyContours:[{id:0,camelot:'8B',scale:'Ionian (Major)'},{id:4,camelot:'2A',scale:'Dorian'}],harmonySoloIds:[4],onHarmonyScope:vi.fn()};
 const {container,rerender}=render(<PerformanceA2 {...p}/>);
 expect(screen.getByTestId('harmony-wheel').getAttribute('data-solo-monitor')).toBe('true');
 expect(container.querySelector('[data-track-contour="4"]')?.getAttribute('data-solo')).toBe('true');
 expect(container.querySelector('[data-track-contour="0"]')?.getAttribute('opacity')).toBe('0.18');
 expect(screen.getByTestId('harmony-target-count').getAttribute('aria-label')).toContain('1');
 rerender(<PerformanceA2 {...p} harmonySoloIds={[]}/>);
 expect(screen.getByTestId('harmony-wheel').getAttribute('data-solo-monitor')).toBe('false');
 expect(container.querySelector('[data-track-contour="0"]')?.getAttribute('opacity')).toBe('1');
});

 it('shows a pending voice without replacing the sounding identity; clears on adoption',()=>{const p={...props(),presetNames:['Current','Upcoming'],presetIndex:0,onOpenVoice:vi.fn(),pendingVoice:{index:1,preparing:false}};const {rerender}=render(<PerformanceA2 {...p}/>);expect(screen.getByText('Current')).toBeTruthy();expect(screen.getByText('→ Upcoming')).toBeTruthy();expect(screen.getByRole('status',{name:'Waiting for next pattern: Upcoming'})).toBeTruthy();rerender(<PerformanceA2 {...p} presetIndex={1} pendingVoice={undefined}/>);expect(screen.queryByText('→ Upcoming')).toBeNull();expect(screen.getByText('Upcoming')).toBeTruthy()});

describe('CHECK advisory controls',()=>{
 it('two explicit checks, one-click independent actions and no legacy status text',()=>{
  const p={...props(),onCheck:vi.fn(),onCancelCheck:vi.fn(),onAcceptCheckHarmony:vi.fn(),onAcceptCheckBpm:vi.fn(),checkStatus:{phase:'idle' as const}};
  const {rerender}=render(<PerformanceA2 {...p}/>);
  fireEvent.click(screen.getByRole('button',{name:'BPM Check'}));
  fireEvent.click(screen.getByRole('button',{name:'Harmony Check'}));
  expect(p.onCheck.mock.calls).toEqual([['bpm'],['harmony']]);
  expect(screen.getByLabelText('Harmony candidates').querySelectorAll('.a2-check-placeholder')).toHaveLength(3);expect(screen.getByLabelText('BPM candidates').querySelectorAll('.a2-check-placeholder')).toHaveLength(3);expect(screen.queryByText('Default tempo')).toBeNull();expect(screen.queryByText('Tempo pulse · not synced')).toBeNull();expect(screen.queryByText('CHECK · idle')).toBeNull();
  expect(p.onAutoTempo).not.toHaveBeenCalled();expect(p.onSelectScale).not.toHaveBeenCalled();expect(p.onSmartAudio).not.toHaveBeenCalled();
  rerender(<PerformanceA2 {...p} checkStatus={{phase:'capture',kind:'harmony'}}/>);
  expect((screen.getByRole('button',{name:'BPM Check'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Harmony Check'}));expect(p.onCancelCheck).toHaveBeenCalledOnce();
  const result={kind:'harmony' as const,state:'advisory' as const,candidates:[{root:'D',scale:'Dorian',notes:[2,4,5,7,9,11,0],fit:97}],heard:[0,2,4,5,7],bpm:[60,120,240],agreement:false};
  rerender(<PerformanceA2 {...p} checkStatus={{phase:'result',kind:'harmony',result}} harmonyCheckResult={result} bpmCheckResults={result.bpm}/>);
  expect(screen.getByLabelText('Harmony candidates').querySelectorAll('.a2-check-chip,.a2-check-placeholder')).toHaveLength(3);expect(screen.getByRole('button',{name:'Harmony Check'}).parentElement?.contains(screen.getByLabelText('Detected pitch classes'))).toBe(true);expect(screen.getByLabelText('Note fit 97 percent').tagName).toBe('SMALL');expect(screen.getByLabelText('BPM candidates').querySelectorAll('.a2-check-chip')).toHaveLength(3);fireEvent.click(screen.getByRole('button',{name:'Apply D Dorian'}));expect(p.onAcceptCheckHarmony).toHaveBeenCalledWith('D','Dorian');expect(p.onAcceptCheckBpm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Apply 60 BPM'}));expect(p.onAcceptCheckBpm).toHaveBeenCalledWith(60);expect(p.onAcceptCheckHarmony).toHaveBeenCalledOnce();
  expect(p.onSelectKey).not.toHaveBeenCalled();expect(p.onSelectScale).not.toHaveBeenCalled();
 });
});
