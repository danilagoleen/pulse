import { describe, it, expect, vi } from 'vitest';
import { SurgeLayer } from '../audio/SurgeLayer';
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
describe('direct native Surge layer',()=>{
  it('starts the real layer explicitly, deduplicates held notes, gates ARP, and forwards master and cutoff',async()=>{
    const send=vi.fn(async(cmd:string,args?:Record<string,unknown>)=>cmd==='surge_start'?{ok:true,ready:true,presets:['Silk Lead','Ladder Bass'],voice:0}:{ok:true,args});
    const layer=new SurgeLayer(send);
    expect(layer.isActive()).toBe(false);
    expect(await layer.start(.25,false)).toEqual(['Silk Lead','Ladder Bass']);
    layer.hold(60);layer.hold(60);layer.hold(62);layer.release();layer.release();
    layer.pulse(64,120);layer.release();layer.master(.1,true);layer.cutoff(.4);layer.cutoff(.6);
    expect(layer.shift(1)).toBe(1);await flush();await flush();
    const commands=send.mock.calls.filter(x=>x[0]==='surge_action').map(x=>x[1]?.command as any);
    expect(commands.filter(c=>c.op==='note').map(c=>c.note)).toEqual([60,62]);
    expect(commands.filter(c=>c.op==='off')).toHaveLength(2);
    expect(commands.find(c=>c.op==='pulse')).toMatchObject({note:64,seconds:.12});
    expect(commands).toContainEqual({op:'master',level:.1,muted:true});
    expect(commands.filter(c=>c.op==='cutoff').at(-1)).toEqual({op:'cutoff',value:.6});
    expect(commands).toContainEqual({op:'preset',index:1});
    await layer.stop();expect(layer.isActive()).toBe(false);expect(send.mock.calls.at(-1)?.[0]).toBe('surge_stop');
    const count=send.mock.calls.length;layer.hold(70);await flush();expect(send.mock.calls.length).toBe(count);
  });
  it('does not pretend the host is ready when loading fails',async()=>{
    const send=vi.fn(async()=>{throw Error('Audio Unit unavailable')});const layer=new SurgeLayer(send);
    await expect(layer.start(.25,false)).rejects.toThrow('Audio Unit unavailable');expect(layer.isActive()).toBe(false);
  });
});

it('routes two independent Surge instances to separate native tracks and stops only the intended slot',async()=>{
 const send=vi.fn(async(cmd:string,args?:Record<string,unknown>)=>cmd==='surge_start'?{ok:true,ready:true,presets:['A','B'],voice:0}:{ok:true,args});
 const a=new SurgeLayer(send),b=new SurgeLayer(send,()=>{},1);
 await Promise.all([a.start(.125,false,0),b.start(.125,false,1)]);a.hold(48);b.hold(72);await flush();
 expect(send.mock.calls).toContainEqual(['surge_action',{command:{op:'note',note:48,velocity:96}}]);
 expect(send.mock.calls).toContainEqual(['surge_action',{command:{op:'note',note:72,velocity:96},track:1}]);
 await b.stop();expect(a.isActive()).toBe(true);expect(send.mock.calls.at(-1)).toEqual(['surge_stop',{track:1}]);await a.stop();
});

it('reports the original command failure once; cleans up before a fresh start',async()=>{
 const errors:string[]=[];let fail=true;
 const send=vi.fn(async(cmd:string,args?:Record<string,unknown>)=>{
  if(cmd==='surge_start')return {ok:true,ready:true,presets:['A'],voice:0};
  if(cmd==='surge_action'&&(args?.command as any)?.op==='note'&&fail){fail=false;throw Error('original host failure');}
  return {ok:true};
 });
 const layer=new SurgeLayer(send,e=>errors.push(e),7);
 await layer.start(.25,false);layer.hold(60);layer.hold(62);await flush();await flush();
 expect(layer.isActive()).toBe(false);expect(errors).toEqual(['Error: original host failure']);
 await layer.start(.25,false);layer.hold(64);await flush();
 expect(layer.isActive()).toBe(true);expect(errors).toHaveLength(1);
 expect(send.mock.calls.filter(c=>c[0]==='surge_stop')).toEqual([['surge_stop',{track:7}]]);
 await layer.stop();
});

it('uses Dexed-specific catalog and filters out unsupported ADSR events',async()=>{
 const send=vi.fn(async(cmd:string,args?:Record<string,unknown>)=>({ok:true,args}));
 const layer=new SurgeLayer(send,()=>{},2);
 layer.adoptPrepared({ok:true,ready:true,layout:['internal','surge','dexed'],lanePresets:[0,0,1],presets:['Surge'],pluginCatalogs:{dexed:{presets:['FM 1','FM 2']}}},2);
 expect(layer.names()).toEqual(['FM 1','FM 2']);expect(layer.index()).toBe(1);expect(layer.isActive()).toBe(true);
 layer.parameters({gain:.7,attack:.5});layer.modulate({cutoff:.4,release:.2});layer.hold(60);layer.release();await layer.flush();
 const commands=send.mock.calls.filter(x=>x[0]==='surge_action').map(x=>x[1]?.command as any);
 expect(commands).toContainEqual({op:'parameters',values:{gain:.7}});expect(commands).toContainEqual({op:'parameters',values:{cutoff:.4}});expect(commands).toContainEqual({op:'note',note:60,velocity:96});
 await layer.stop();
});

it('uses actual factory per-lane defaults and immutable catalog metadata without mutating other lanes',()=>{
 const catalog=[{id:'surge-1.3.4:patches_factory/Pads/Distant.fxp',index:5,name:'Distant',category:'Pads',bank:'patches_factory'}];
 const ready={ok:true,ready:true,layout:['surge','surge'],lanePresets:[5,5],presets:['Silk Lead','Ladder Bass','Slow Bloom','Glass Pluck','FM Glimmer','Distant'],pluginCatalogs:{surge:{presets:['Distant'],catalog}},laneToneDefaults:[{attack:.58,gain:.62},{attack:.75,gain:.34}]};
 const a=new SurgeLayer(),b=new SurgeLayer();a.adoptPrepared(ready,0);b.adoptPrepared(ready,1);
 expect(a.presetDefaults(5).attack).toBe(.58);expect(b.presetDefaults(5).attack).toBe(.75);expect(a.voiceCatalog()).toEqual(catalog);
 a.voiceCatalog()[0].name='mutated';expect(a.voiceCatalog()[0].name).toBe('Distant');
});
