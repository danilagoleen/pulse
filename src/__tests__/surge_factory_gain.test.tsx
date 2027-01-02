// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {ToneEditor} from '../views/ToneEditor';
import {DEFAULT_TONE_SETTINGS,INTERNAL_DEFAULTS,TONE_PROFILES,SURGE_FACTORY_PROFILE,gainBoostDb,readToneSettings,mapFx} from '../audio/ToneControls';
import {SurgeLayer} from '../audio/SurgeLayer';
afterEach(cleanup);
it('preserves the exact old factory 80% unity and +18 dB maximum and extends only explicit factory Gain to +30 dB',()=>{
 const p={profile:SURGE_FACTORY_PROFILE,values:{...INTERNAL_DEFAULTS,gain:.8},mapping:{x:'none' as const,y:'cutoff' as const},open:false,native:true,hand:null,enabled:true,onOpen:vi.fn(),onParam:vi.fn(),onMap:vi.fn()};
 const {rerender}=render(<ToneEditor {...p}/>);
 const gain=screen.getByRole('slider',{name:'Gain'}) as HTMLInputElement;
 expect(gain.max).toBe('1.2');expect(gain.value).toBe('0.8');expect(screen.queryByText('+30 dB')).toBeNull();
 expect(gainBoostDb(SURGE_FACTORY_PROFILE,.8)).toBe(0);
 for(const v of [.81,.9,.99,1])expect(gainBoostDb(SURGE_FACTORY_PROFILE,v)).toBeCloseTo((v-.8)/.2*18,10);
 expect(gainBoostDb(SURGE_FACTORY_PROFILE,1.1)).toBeCloseTo(24);
 expect(gainBoostDb(SURGE_FACTORY_PROFILE,1.2)).toBeCloseTo(30);
 fireEvent.change(gain,{target:{value:'1.2'}});expect(p.onParam).toHaveBeenCalledWith('gain',1.2);
 rerender(<ToneEditor {...p} values={{...p.values,gain:1.2}}/>);expect(screen.getByText('+30 dB')).toBeTruthy();
 rerender(<ToneEditor {...p} profile={TONE_PROFILES.dexed} values={{...p.values,gain:1}}/>);expect(gain.max).toBe('1');expect(screen.getByText('+18 dB')).toBeTruthy();
 rerender(<ToneEditor {...p} profile={TONE_PROFILES.surge} values={{...p.values,gain:.8}}/>);expect(gain.max).toBe('1');
 expect(mapFx({x:'gain',y:'none'},1,.5)).toEqual({gain:1});
});
it('round-trips explicit factory headroom; old factory values and nonfactory bounds remain intact',()=>{
 const s=structuredClone(DEFAULT_TONE_SETTINGS);
 s.surgePreset=12;s.patches.surge['12']={gain:1.2,cutoff:1};s.patches.surge['13']={gain:1};s.patches.surge['14']={gain:1.9,cutoff:1.5};
 s.patches.surge['4']={gain:1.2};s.patches.internal['0']={gain:1.2};s.patches.dexed['9']={gain:1.2};
 const result=readToneSettings({getItem:()=>JSON.stringify(s)});
 expect(result.patches.surge['12']).toEqual({gain:1.2,cutoff:1});expect(result.patches.surge['13']).toEqual({gain:1});expect(result.patches.surge['14']).toEqual({gain:1.2,cutoff:1});
 expect(result.patches.surge['4']).toEqual({gain:1});expect(result.patches.internal['0']).toEqual({gain:1});expect(result.patches.dexed['9']).toEqual({gain:1});
});
it('forwards factory-only extended gain with exact preset identity and clamps other Surge patches to their old range',async()=>{
 const names=['Silk Lead','Ladder Bass','Slow Bloom','Glass Pluck','FM Glimmer','Factory quiet'];
 const send=vi.fn(async(_command:string,_args?:Record<string,unknown>)=>({ok:true,ready:true,presets:names,voice:0}));
 const layer=new SurgeLayer(send);
 await layer.start(.08,false,5,{gain:1.17});
 expect(send.mock.calls).toContainEqual(['surge_action',{command:{op:'parameters',values:{gain:1.17},expectedVoice:5}}]);
 layer.parameters({gain:1.2});await layer.flush();
 expect(send.mock.calls).toContainEqual(['surge_action',{command:{op:'parameters',values:{gain:1.2},expectedVoice:5}}]);
 layer.modulate({gain:1.1});await layer.flush();
 expect(send.mock.calls).toContainEqual(['surge_action',{command:{op:'parameters',values:{gain:1.1},expectedVoice:5}}]);
 layer.adoptLiveVoice(4,{gain:.99});layer.parameters({gain:1.2});await layer.flush();
 expect(send.mock.calls).toContainEqual(['surge_action',{command:{op:'parameters',values:{gain:1}}}]);
 await layer.stop();
});
