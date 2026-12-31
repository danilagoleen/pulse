import { Hands, Results, HAND_CONNECTIONS } from "@mediapipe/hands";
import assets from "./mediapipeHandsAssets.json";
import {StartupTiming} from "./StartupTiming";

function locateHandsAsset(file: string): string {
  if (!assets.files.includes(file)) {
    throw new Error(`Unknown MediaPipe Hands resource: ${file}`);
  }
  return new URL(`mediapipe-hands/${assets.version}/${file}`, document.baseURI).href;
}

function trackingError(stage: string, cause: unknown): Error {
  return new Error(`Hand tracking ${stage}: ${cause instanceof Error ? cause.message : String(cause)}`);
}

export interface HandLandmark { x: number; y: number; z: number; }

export interface HandData {
  x: number;
  y: number;
  z: number;
  isPinching: boolean;
  landmarks?: readonly HandLandmark[];
}

export interface GestureState {
  leftHand: HandData | null;
  rightHand: HandData | null;
}

export class HandTracker {
  private hands: Hands | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private canvasElement: HTMLCanvasElement | null = null;
  private canvasCtx: CanvasRenderingContext2D | null = null;
  private onGesture: ((state: GestureState) => void) | null = null;
  private onError: ((error: Error) => void) | null = null;
  private isRunning: boolean = false;
  private animationFrameId: number | null = null;
  private isLeftHandNotes: boolean = true;
  private renderCameraImage = true;
  private warming:Promise<boolean>|null=null;
  private warmed=false;
  private disposed=false;

  private smoothingFactor = 0.3;
  private prevLeft: HandData | null = null;
  private prevRight: HandData | null = null;

  constructor() {}

  public setHandMode(isLeftHandNotes: boolean): void {
    this.isLeftHandNotes = isLeftHandNotes;
    console.log("[HandTracker] Hand mode set:", isLeftHandNotes ? "Left=Notes" : "Right=Notes");
  }

  public async initialize(
    videoEl: HTMLVideoElement,
    canvasEl: HTMLCanvasElement,
    onGesture: (state: GestureState) => void,
    onError?: (error: Error) => void,
    renderCameraImage = true
  ): Promise<void> {
    console.log("[HandTracker] Initializing...");
    
    await this.stop();
    if(this.warming)await this.warming;
    if(this.disposed)throw new Error("Hand tracker disposed");
    const reuse=this.warmed&&this.hands!==null;
    this.warmed=false;
    if(!reuse)await this.closeHands();
    this.videoElement = videoEl;
    this.canvasElement = canvasEl;
    this.canvasCtx = canvasEl.getContext("2d");
    this.onGesture = onGesture;
    this.onError = onError ?? null;
    this.renderCameraImage = renderCameraImage;

    if (!this.canvasCtx) throw new Error("Hand tracking requires a 2D canvas context");
    if(!reuse)await this.createHands();
    console.log("[HandTracker] MediaPipe Hands initialized");
  }

  /** Warm up only a synthetic blank frame, never a camera or microphone. */
  public prewarm():Promise<boolean> {
    if(this.disposed||this.videoElement||this.isRunning)return Promise.resolve(false);
    if(this.warming)return this.warming;
    if(this.warmed)return Promise.resolve(true);
    const trace=new StartupTiming('warmup');
    this.warming=(async()=>{
      try{
        trace.begin('model_init'); await this.createHands();
        trace.begin('first_frame');const blank=document.createElement('canvas');blank.width=640;blank.height=480;
        const ctx=blank.getContext('2d');if(!ctx)throw Error('No synthetic canvas');ctx.fillStyle='#000';ctx.fillRect(0,0,640,480);
        if(this.disposed)throw Error('Hand tracker disposed');
        await this.hands!.send({image:blank});
        this.warmed=!this.disposed;trace.finish(this.warmed);if(this.disposed)await this.closeHands();return this.warmed;
      }catch(e){trace.finish(false);await this.closeHands();console.warn('[HandTracker] Warmup failed; normal camera start remains available',e);return false;}
    })().finally(()=>{this.warming=null;});return this.warming;
  }

  private async createHands():Promise<void> {
    this.hands = new Hands({ locateFile: locateHandsAsset });

    this.hands.setOptions({
      selfieMode: false, // Raw camera input is unmirrored; only display coordinates are mirrored.
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    this.hands.onResults((results) => this.onResults(results));
    try {
      await this.hands.initialize();
    } catch (cause) {
      await this.closeHands();
      throw trackingError("initialization failed", cause);
    }
  }

  private smoothValue(current: number, previous: number | undefined): number {
    if (previous === undefined) return current;
    return previous + this.smoothingFactor * (current - previous);
  }

  private async processFrame() {
    if (!this.hands || !this.videoElement || !this.isRunning) return;

    await this.hands.send({ image: this.videoElement });

    if (this.isRunning) {
      this.animationFrameId = requestAnimationFrame(() => {
        this.animationFrameId = null;
        void this.processFrame().catch((cause: unknown) => {
          if (!this.isRunning) return;
          const error = this.failFrame(cause);
          this.onError?.(error);
        });
      });
    }
  }

  private onResults(results: Results) {
    if (!this.canvasElement || !this.canvasCtx) return;

    if (this.renderCameraImage) {
    this.canvasCtx.save();
    this.canvasCtx.clearRect(0, 0, this.canvasElement.width, this.canvasElement.height);
    
    // Flip horizontally to match mirrored video
    this.canvasCtx.translate(this.canvasElement.width, 0);
    this.canvasCtx.scale(-1, 1);
      this.canvasCtx.drawImage(results.image, 0, 0, this.canvasElement.width, this.canvasElement.height);
    }

    let leftHand: HandData | null = null;
    let rightHand: HandData | null = null;

    if (results.multiHandLandmarks && results.multiHandedness) {
      for (let i = 0; i < results.multiHandLandmarks.length; i++) {
        const landmarks = results.multiHandLandmarks[i];
        const handedness = results.multiHandedness[i];
        // MediaPipe handedness assumes mirrored selfie input. Raw getUserMedia pixels are not mirrored.
        // See https://chuoling.github.io/mediapipe/solutions/hands.html#multi_handedness
        const isLeft = handedness.label === "Right";

        const indexTip = landmarks[8];
        const thumbTip = landmarks[4];
        const pinchDistance = Math.hypot(
          indexTip.x - thumbTip.x,
          indexTip.y - thumbTip.y
        );
        const isPinching = pinchDistance < 0.25;

        // Flip X coordinate to match mirrored display
        const flippedX = 1 - indexTip.x;

        const rawData: HandData = {
          x: flippedX,
          y: indexTip.y,
          z: indexTip.z,
          isPinching,
          landmarks: landmarks.map(point => ({ x: 1 - point.x, y: point.y, z: point.z })),
        };

        if (isLeft) {
          this.prevLeft = {
            x: this.smoothValue(rawData.x, this.prevLeft?.x),
            y: this.smoothValue(rawData.y, this.prevLeft?.y),
            z: this.smoothValue(rawData.z, this.prevLeft?.z),
            isPinching: rawData.isPinching,
            landmarks: rawData.landmarks,
          };
          leftHand = this.prevLeft;
        } else {
          this.prevRight = {
            x: this.smoothValue(rawData.x, this.prevRight?.x),
            y: this.smoothValue(rawData.y, this.prevRight?.y),
            z: this.smoothValue(rawData.z, this.prevRight?.z),
            isPinching: rawData.isPinching,
            landmarks: rawData.landmarks,
          };
          rightHand = this.prevRight;
        }

        const notesColor = "#00FF00";
        const filterColor = "#FF0000";
        const color = isLeft 
          ? (this.isLeftHandNotes ? notesColor : filterColor)
          : (this.isLeftHandNotes ? filterColor : notesColor);

        if(this.renderCameraImage){
        this.drawConnectors(this.canvasCtx, landmarks, HAND_CONNECTIONS, {
          color: color,
          lineWidth: 2,
        });
        this.drawLandmarks(this.canvasCtx, landmarks, {
          color: color,
          lineWidth: 1,
          radius: 3,
        });
        }
      }
    }

    if(this.renderCameraImage)this.canvasCtx.restore();

    if (this.onGesture) {
      this.onGesture({ leftHand, rightHand });
    }
  }

  private drawConnectors(
    ctx: CanvasRenderingContext2D,
    landmarks: any[],
    connections: any[],
    style: { color: string; lineWidth: number }
  ) {
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.lineWidth;

    for (const connection of connections) {
      const [start, end] = connection;
      const startPoint = landmarks[start];
      const endPoint = landmarks[end];

      if (!startPoint || !endPoint) continue;

      ctx.beginPath();
      ctx.moveTo(startPoint.x * this.canvasElement!.width, startPoint.y * this.canvasElement!.height);
      ctx.lineTo(endPoint.x * this.canvasElement!.width, endPoint.y * this.canvasElement!.height);
      ctx.stroke();
    }
  }

  private drawLandmarks(
    ctx: CanvasRenderingContext2D,
    landmarks: any[],
    style: { color: string; lineWidth: number; radius: number }
  ) {
    ctx.fillStyle = style.color;

    for (const landmark of landmarks) {
      ctx.beginPath();
      ctx.arc(
        landmark.x * this.canvasElement!.width,
        landmark.y * this.canvasElement!.height,
        style.radius,
        0,
        2 * Math.PI
      );
      ctx.fill();
    }
  }

  public async start() {
    if (this.isRunning) return;
    if (!this.hands || !this.videoElement) throw new Error("Hand tracking is not initialized");
    this.isRunning = true;
    console.log("[HandTracker] Starting...");
    try {
      await this.processFrame();
    } catch (cause) {
      throw this.failFrame(cause);
    }
  }

  public async stop() {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    console.log("[HandTracker] Stopped");
  }

  private failFrame(cause: unknown): Error {
    const error = trackingError("frame failed", cause);
    void this.stop();
    this.onGesture?.({ leftHand: null, rightHand: null });
    console.error("[HandTracker]", error);
    return error;
  }

  private async closeHands(): Promise<void> {
    const hands = this.hands;
    this.hands = null;
    try {
      await hands?.close();
    } catch (cause) {
      console.error("[HandTracker] Failed to close model:", cause);
    }
  }

  public dispose() {
    this.disposed=true;this.warmed=false;
    void this.stop();
    if(this.warming)void this.warming.finally(()=>this.closeHands());else void this.closeHands();
  }
}
