import {describe,it,expect} from 'vitest';
import {StartupTiming,type TimingEvent} from '../vision/StartupTiming';
describe('startup timing',()=>{
  it('records completed camera phases and total separately',()=>{let t=0;let rows:TimingEvent[]=[];let s=new StartupTiming('camera',e=>rows.push(e),()=>t,1);s.begin('permission');t=3;s.begin('get_user_media');t=53;s.begin('video_play');t=80;s.begin('model_init');t=104;s.begin('first_frame');t=117;s.finish(true);s.finish(false);expect(rows.map(r=>[r.stage,r.elapsedMs,r.ok])).toEqual([['permission',3,true],['get_user_media',50,true],['video_play',27,true],['model_init',24,true],['first_frame',13,true],['total',117,true]])});
  it('records the failing stage and prevents duplicate totals',()=>{let t=0;let rows:TimingEvent[]=[];let s=new StartupTiming('surge',e=>rows.push(e),()=>t,2);s.begin('host_ready');t=10;s.finish(false);expect(rows.map(r=>[r.stage,r.ok])).toEqual([['host_ready',false],['total',false]])});
});
