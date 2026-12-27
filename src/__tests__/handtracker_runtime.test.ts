import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mp = vi.hoisted(() => ({
  locate: vi.fn<(name: string) => string>(),
  initialize: vi.fn<() => Promise<void>>(),
  send: vi.fn<() => Promise<void>>(),
  close: vi.fn<() => Promise<void>>(),
}));
vi.mock('@mediapipe/hands', () => ({
  HAND_CONNECTIONS: [],
  Hands: class {
    constructor(options: { locateFile: (name: string) => string }) { mp.locate.mockImplementation(options.locateFile); }
    initialize = mp.initialize;
    send = mp.send;
    close = mp.close;
    setOptions() {}
    onResults() {}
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
  vi.stubGlobal('document', { baseURI: 'tauri://localhost/index.html' });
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
  it('propagates failed model initialization', async () => {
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
