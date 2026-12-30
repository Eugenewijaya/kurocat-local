/**
 * 100% Offline Local Camera Face & Eye Tracking Controller.
 *
 * Privacy & Safety Guarantees:
 * - Opt-in ONLY (disabled by default; zero camera access until user enables it).
 * - Video ONLY (`audio: false` — microphone is NEVER requested).
 * - 100% on-device MediaPipe FaceLandmarker WASM loaded solely from local `/models/mediapipe/`.
 * - Uses `delegate: 'CPU'` (XNNPACK SIMD) at ~12 FPS on a tiny 320x240 frame so it NEVER competes
 *   with Three.js WebGL context or exhausts GPU VRAM.
 * - Video frames stay purely in RAM and are NEVER written to disk or sent over any network.
 * - Automatically pauses during password privacy guard or when window is hidden/paused.
 * - `stop()` immediately stops every MediaStreamTrack so the physical webcam LED turns OFF.
 */

import {
  FaceExpressionSmoother,
  type FaceLandmarkerSample,
  type FaceTrackingVisualFrame,
} from './faceExpressionClassifier';

export type FaceTrackerStatus =
  | 'off'
  | 'starting'
  | 'active'
  | 'no-face'
  | 'paused'
  | 'error';

export interface FaceTrackerCallbacks {
  onFrame: (frame: FaceTrackingVisualFrame | null) => void;
  onStatus?: (status: FaceTrackerStatus, detail?: string) => void;
}

const LOCAL_WASM_BASE = '/models/mediapipe';
const LOCAL_MODEL_PATH = '/models/mediapipe/face_landmarker.task';
const SAMPLE_INTERVAL_MS = 84; // ~12 FPS — smooth with low CPU footprint
const NO_FACE_RELEASE_MS = 2400; // Fall back to mouse gaze after 2.4s without face

interface FaceLandmarkerLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): {
    faceBlendshapes?: Array<{ categories: Array<{ categoryName: string; score: number }> }>;
    faceLandmarks?: Array<Array<{ x: number; y: number; z?: number }>>;
    facialTransformationMatrixes?: Array<{ data: Float32Array | number[] }>;
  };
  close(): void;
}

export class LocalFaceTracker {
  private readonly cb: FaceTrackerCallbacks;
  private readonly smoother = new FaceExpressionSmoother();

  private enabled = false;
  private paused = false;
  private runToken = 0;

  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private landmarker: FaceLandmarkerLike | null = null;
  private rafId: number | null = null;

  private lastInferAt = 0;
  private lastVideoTime = -1;
  private lastFaceSeenAt = 0;
  private status: FaceTrackerStatus = 'off';
  private visibilityBound = false;
  private readonly reusableSample: FaceLandmarkerSample = {
    blendshapes: [],
    landmarks: undefined,
    transformationMatrix: undefined,
    timestampMs: 0,
  };

  constructor(callbacks: FaceTrackerCallbacks) {
    this.cb = callbacks;
  }

  public getStatus(): FaceTrackerStatus {
    return this.status;
  }

  public isRunning(): boolean {
    return this.enabled && (this.status === 'active' || this.status === 'no-face');
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!this.enabled) return;
    if (paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.emitStatus('paused');
      this.cb.onFrame(null);
    } else if (this.stream && this.landmarker) {
      this.emitStatus('active');
      this.scheduleNextTick();
    }
  }

  public async setEnabled(nextEnabled: boolean): Promise<void> {
    if (nextEnabled === this.enabled) return;
    if (!nextEnabled) {
      this.stop();
      return;
    }
    await this.start();
  }

  public async start(): Promise<void> {
    const token = ++this.runToken;
    this.enabled = true;
    this.smoother.reset();
    this.lastInferAt = 0;
    this.lastVideoTime = -1;
    this.lastFaceSeenAt = 0;
    this.emitStatus('starting');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.enabled = false;
      this.emitStatus('error', 'Kamera tidak didukung di environment WebView ini.');
      return;
    }

    try {
      // 1) Request video-only low-res webcam stream (NEVER audio/microphone)
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320, max: 640 },
          height: { ideal: 240, max: 480 },
          frameRate: { ideal: 15, max: 24 },
          facingMode: 'user',
        },
        audio: false,
      });

      if (token !== this.runToken || !this.enabled) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      this.stream = stream;

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.width = 320;
      video.height = 240;
      video.srcObject = stream;
      await video.play();

      if (token !== this.runToken || !this.enabled) {
        this.cleanupResources();
        return;
      }
      this.video = video;

      // 2) Lazy-load MediaPipe Tasks Vision strictly from local bundled assets (100% offline)
      const visionMod = await import('@mediapipe/tasks-vision');
      const fileset = await visionMod.FilesetResolver.forVisionTasks(LOCAL_WASM_BASE);
      const landmarker = await visionMod.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: LOCAL_MODEL_PATH,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });

      if (token !== this.runToken || !this.enabled) {
        try {
          landmarker.close();
        } catch {
          // ignore
        }
        this.cleanupResources();
        return;
      }

      this.landmarker = landmarker;
      this.lastFaceSeenAt = performance.now();
      this.bindVisibilityListener();
      this.emitStatus(this.paused ? 'paused' : 'active');
      if (!this.paused) {
        this.scheduleNextTick();
      }
    } catch (err) {
      if (token !== this.runToken) return;
      this.cleanupResources();
      this.enabled = false;
      const msg = this.formatCameraError(err);
      this.emitStatus('error', msg);
    }
  }

  public stop(): void {
    this.runToken++;
    this.enabled = false;
    this.cleanupResources();
    this.smoother.reset();
    this.cb.onFrame(null);
    this.emitStatus('off');
  }

  public dispose(): void {
    this.stop();
  }

  private readonly handleVisibilityChange = (): void => {
    if (!this.enabled || this.paused) return;
    if (document.hidden) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (this.video && this.landmarker) {
      this.scheduleNextTick();
    }
  };

  private bindVisibilityListener(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.visibilityBound = true;
  }

  private unbindVisibilityListener(): void {
    if (!this.visibilityBound || typeof document === 'undefined') return;
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.visibilityBound = false;
  }

  private cleanupResources(): void {
    this.unbindVisibilityListener();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // ignore
      }
      this.landmarker = null;
    }
    if (this.video) {
      try {
        this.video.pause();
        this.video.srcObject = null;
      } catch {
        // ignore
      }
      this.video = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.stream = null;
    }
  }

  private scheduleNextTick(): void {
    if (this.rafId !== null || !this.enabled || this.paused) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (!this.enabled || this.paused || !this.video || !this.landmarker) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    if (nowMs - this.lastInferAt >= SAMPLE_INTERVAL_MS && this.video.readyState >= 2) {
      const vt = this.video.currentTime;
      if (vt !== this.lastVideoTime && this.video.videoWidth > 0 && this.video.videoHeight > 0) {
        this.lastInferAt = nowMs;
        this.lastVideoTime = vt;
        try {
          const result = this.landmarker.detectForVideo(this.video, nowMs);
          const bsCats = result.faceBlendshapes?.[0]?.categories;
          if (bsCats && bsCats.length > 0) {
            this.lastFaceSeenAt = nowMs;
            this.reusableSample.blendshapes = bsCats;
            this.reusableSample.landmarks = result.faceLandmarks?.[0];
            this.reusableSample.transformationMatrix = result.facialTransformationMatrixes?.[0]?.data;
            this.reusableSample.timestampMs = nowMs;
            const frame = this.smoother.update(this.reusableSample, nowMs);
            if (this.status !== 'active') this.emitStatus('active');
            this.cb.onFrame(frame);
          } else {
            const frame = this.smoother.update(null, nowMs);
            if (nowMs - this.lastFaceSeenAt > NO_FACE_RELEASE_MS) {
              if (this.status !== 'no-face') this.emitStatus('no-face');
              this.cb.onFrame(null);
            } else {
              this.cb.onFrame(frame);
            }
          }
        } catch {
          // Transient inference error on dropped camera frame — ignore and keep loop alive
        }
      }
    }

    this.scheduleNextTick();
  };

  private emitStatus(next: FaceTrackerStatus, detail?: string): void {
    this.status = next;
    this.cb.onStatus?.(next, detail);
  }

  private formatCameraError(err: unknown): string {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Izin kamera ditolak. Cek Windows Settings → Privacy & Security → Camera.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Webcam tidak terdeteksi di perangkat ini.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Webcam sedang dipakai aplikasi lain.';
    }
    return `Gagal mengaktifkan kamera: ${msg.slice(0, 90)}`;
  }
}
