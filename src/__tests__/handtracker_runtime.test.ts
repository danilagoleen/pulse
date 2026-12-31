import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mp = vi.hoisted(() => ({
  locate: vi.fn<(name: string) => string>(),
  initialize: vi.fn<() => Promise<void>>(),
  send: vi.fn<() => Promise<void>>(),
  close: vi.fn<() => Promise<void>>(),
  onResults: vi.fn<(callback: (result: unknown) => void) => void>(),
}));
vi.mock('@mediapipe/hands', () => ({
  HAND_CONNECTIONS: [],
  Hands: class {
    constructor(options: { locateFile: (name: string) => string }) { mp.locate.mockImplementation(options.locateFile); }
    initialize = mp.initialize;
    send = mp.send;
    close = mp.close;
    setOptions() {}
    onResults = mp.onResults;
  },
}));
import { HandTracker } from '../vision/HandTracker';

const video = {} as HTMLVideoElement;
const canvas = { getContext: () => ({}) } as unknown as HTMLCanvasElement;
let nextFrame: FrameRequestCallback | undefined;
const requestFrame = vi.fn((callback: FrameRequestCallback) => { nextFrame = callback; return 42; });
const cancelFrame = vi.fn();
const gesture = vi.fn();
const failure = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  mp.initialize.mockResolvedValue(undefined);
  mp.send.mockResolvedValue(undefined);
  mp.close.mockResolvedValue(undefined);
  requestFrame.mockImplementation((callback) => { nextFrame = callback; return 42; });
  nextFrame = undefined;
  vi.stubGlobal('document', { baseURI: 'tauri://localhost/index.html',createElement:()=>({width:0,height:0,getContext:()=>({fillRect:vi.fn()})}) });
  vi.stubGlobal('requestAnimationFrame', requestFrame);
  vi.stubGlobal('cancelAnimationFrame', cancelFrame);
});
afterEach(() => vi.unstubAllGlobals());

describe('HandTracker runtime contract', () => {
  it.each(['hands.binarypb', 'hand_landmark_full.tflite', 'hand_landmark_lite.tflite', 'hands_solution_packed_assets.data', 'hands_solution_packed_assets_loader.js', 'hands_solution_simd_wasm_bin.data', 'hands_solution_simd_wasm_bin.js', 'hands_solution_simd_wasm_bin.wasm', 'hands_solution_wasm_bin.js', 'hands_solution_wasm_bin.wasm'])('loads %s from bundled same-origin assets', async (asset) => {
    await new HandTracker().initialize(video, canvas, gesture, failure);
    expect(mp.locate(asset)).toBe(`tauri://localhost/mediapipe-hands/0.4.1675469240/${asset}`);
    expect(mp.initialize).toHaveBeenCalledOnce();
  });
  it('emits real mirrored landmarks and does not draw the frame in landmark-only mode', async () => {
    const ctx = { save:vi.fn(), restore:vi.fn(), clearRect:vi.fn(), translate:vi.fn(), scale:vi.fn(), drawImage:vi.fn(), beginPath:vi.fn(), moveTo:vi.fn(), lineTo:vi.fn(), stroke:vi.fn(), arc:vi.fn(), fill:vi.fn() };
    const canvas2={width:640,height:480,getContext:()=>ctx} as unknown as HTMLCanvasElement;
    const tracker = new HandTracker();
    await tracker.initialize(video,canvas2,gesture,failure,false);
    const points=Array.from({length:21},(_,i)=>({x:.2+i*.001,y:.4,z:0}));
    mp.onResults.mock.calls[0][0]({ image:{}, multiHandLandmarks:[points], multiHandedness:[{label:'Right'}] });
    expect(ctx.drawImage).not.toHaveBeenCalled();expect(ctx.clearRect).not.toHaveBeenCalled();expect(ctx.stroke).not.toHaveBeenCalled();
    const data=gesture.mock.calls.at(-1)?.[0].leftHand;
    expect(data.landmarks).toHaveLength(21);expect(data.landmarks[8].x).toBeCloseTo(1-points[8].x);expect(data.x).toBeCloseTo(1-points[8].x);
  });
  it('maps unmirrored MediaPipe handedness to actual physical hands while mirroring coordinates',async()=>{
    const ctx={save:vi.fn(),restore:vi.fn(),clearRect:vi.fn(),translate:vi.fn(),scale:vi.fn(),drawImage:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn(),arc:vi.fn(),fill:vi.fn()};
    const t=new HandTracker();await t.initialize(video,{width:640,height:480,getContext:()=>ctx} as unknown as HTMLCanvasElement,gesture,failure,false);
    const rawLeft=Array.from({length:21},()=>({x:.8,y:.4,z:0})),rawRight=Array.from({length:21},()=>({x:.2,y:.4,z:0}));
    mp.onResults.mock.calls[0][0]({image:{},multiHandLandmarks:[rawLeft,rawRight],multiHandedness:[{label:'Right'},{label:'Left'}]});
    const result=gesture.mock.calls.at(-1)?.[0];expect(result.leftHand.x).toBeCloseTo(.2);expect(result.rightHand.x).toBeCloseTo(.8);
  });
  it('warms one blank frame without gestures and reuses the initialized model for camera',async()=>{
    const tracker=new HandTracker();expect(await tracker.prewarm()).toBe(true);expect(mp.send).toHaveBeenCalledOnce();expect(gesture).not.toHaveBeenCalled();
    await tracker.initialize(video,canvas,gesture,failure);expect(mp.initialize).toHaveBeenCalledOnce();expect(mp.close).not.toHaveBeenCalled();await tracker.start();expect(mp.send).toHaveBeenCalledTimes(2);
  });
  it('falls back to normal initialization when warmup fails',async()=>{
    const tracker=new HandTracker();mp.send.mockRejectedValueOnce(new Error('synthetic frame failed'));expect(await tracker.prewarm()).toBe(false);expect(mp.close).toHaveBeenCalledOnce();await tracker.initialize(video,canvas,gesture,failure);expect(mp.initialize).toHaveBeenCalledTimes(2);await tracker.start();expect(requestFrame).toHaveBeenCalledOnce();
  });
  it('propagates failed model initialization' , async () => {
    mp.initialize.mockRejectedValueOnce(new Error('missing model'));
    const tracker = new HandTracker();
    await expect(tracker.initialize(video, canvas, gesture, failure)).rejects.toThrow('missing model');
    expect(mp.close).toHaveBeenCalledOnce();
    await expect(tracker.start()).rejects.toThrow();
    expect(requestFrame).not.toHaveBeenCalled();
  });
  it('reports failed first frame instead of claiming tracking started', async () => {
    const tracker = new HandTracker();
    await tracker.initialize(video, canvas, gesture, failure);
    mp.send.mockRejectedValueOnce(new Error('missing wasm'));
    await expect(tracker.start()).rejects.toThrow('missing wasm');
    expect(requestFrame).not.toHaveBeenCalled();
    expect(gesture).toHaveBeenCalledWith({ leftHand: null, rightHand: null });
  });
  it('stops the loop and reports later frame failures', async () => {
    const tracker = new HandTracker();
    await tracker.initialize(video, canvas, gesture, failure);
    await tracker.start();
    expect(requestFrame).toHaveBeenCalledOnce();
    mp.send.mockRejectedValueOnce(new Error('frame failed'));
    nextFrame!(1);
    await vi.waitFor(() => expect(failure).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('frame failed') })));
    expect(requestFrame).toHaveBeenCalledOnce();
    expect(gesture).toHaveBeenCalledWith({ leftHand: null, rightHand: null });
  });
});
