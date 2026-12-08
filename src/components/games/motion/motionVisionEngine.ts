import type {
  HandGesture,
  MotionTrackingFrame,
  NormalizedPoint,
  TrackedFace,
  TrackedHand,
} from './motionTypes';

const MEDIAPIPE_WASM_ROOT =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// ---------------------------------------------------------------------------
// One-Euro Filter: removes camera jitter at rest while preserving instant speed
// ---------------------------------------------------------------------------
class LowPassFilter {
  private y = 0;
  private initialized = false;
  filter(value: number, alpha: number): number {
    if (!this.initialized) {
      this.initialized = true;
      this.y = value;
      return value;
    }
    this.y = alpha * value + (1 - alpha) * this.y;
    return this.y;
  }
  last(): number {
    return this.y;
  }
}

class OneEuroFilter1D {
  private xFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private lastTs = 0;

  constructor(
    private minCutoff = 1.4,
    private beta = 0.28,
    private dCutoff = 1.0
  ) {}

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / Math.max(dt, 1 / 240));
  }

  filter(value: number, tsMs: number): number {
    if (this.lastTs === 0) {
      this.lastTs = tsMs;
      return this.xFilter.filter(value, 1);
    }
    const dt = Math.max(0.004, Math.min(0.2, (tsMs - this.lastTs) / 1000));
    this.lastTs = tsMs;
    const prev = this.xFilter.last();
    const dx = (value - prev) / dt;
    const edx = this.dxFilter.filter(dx, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, this.alpha(cutoff, dt));
  }
}

interface SmoothedHandState {
  xFilter: OneEuroFilter1D;
  yFilter: OneEuroFilter1D;
  palmX: OneEuroFilter1D;
  palmY: OneEuroFilter1D;
  prevX: number;
  prevY: number;
  prevTs: number;
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function classifyHandGesture(
  lm: Array<{ x: number; y: number }>
): { gesture: HandGesture; pinchStrength: number } {
  if (!lm || lm.length < 21) return { gesture: 'unknown', pinchStrength: 0 };
  const wrist = lm[0];
  const thumbTip = lm[4];
  const indexMcp = lm[5];
  const indexPip = lm[6];
  const indexTip = lm[8];
  const middlePip = lm[10];
  const middleTip = lm[12];
  const ringPip = lm[14];
  const ringTip = lm[16];
  const pinkyPip = lm[18];
  const pinkyTip = lm[20];

  const handScale = Math.max(0.06, dist2D(wrist, lm[9]));
  const pinchDist = dist2D(thumbTip, indexTip) / handScale;
  const pinchStrength = Math.max(0, Math.min(1, 1 - (pinchDist - 0.16) / 0.42));

  const indexUp = dist2D(indexTip, wrist) > dist2D(indexPip, wrist) * 1.12;
  const middleUp = dist2D(middleTip, wrist) > dist2D(middlePip, wrist) * 1.12;
  const ringUp = dist2D(ringTip, wrist) > dist2D(ringPip, wrist) * 1.1;
  const pinkyUp = dist2D(pinkyTip, wrist) > dist2D(pinkyPip, wrist) * 1.08;

  if (pinchDist < 0.36 && dist2D(thumbTip, indexMcp) > handScale * 0.25) {
    return { gesture: 'pinch', pinchStrength };
  }
  if (indexUp && middleUp && ringUp && pinkyUp) {
    return { gesture: 'open_palm', pinchStrength };
  }
  if (indexUp && middleUp && !ringUp && !pinkyUp) {
    return { gesture: 'peace', pinchStrength };
  }
  if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    return { gesture: 'point', pinchStrength };
  }
  if (!indexUp && !middleUp && !ringUp && !pinkyUp) {
    return { gesture: 'fist', pinchStrength };
  }
  return { gesture: 'open_palm', pinchStrength };
}

type HandLandmarkerType = import('@mediapipe/tasks-vision').HandLandmarker;
type FaceLandmarkerType = import('@mediapipe/tasks-vision').FaceLandmarker;

export class MotionVisionEngine {
  private handLandmarker: HandLandmarkerType | null = null;
  private faceLandmarker: FaceLandmarkerType | null = null;
  private engineMode: MotionTrackingFrame['engineMode'] = 'optical_fallback';
  private initPromise: Promise<void> | null = null;
  private disposed = false;

  private handSmoothers = new Map<string, SmoothedHandState>();
  private lastVideoTime = -1;
  private lastDetectAtMs = 0;
  private avgDetectCostMs = 0;
  private adaptiveMinIntervalMs = 0;
  private lastFrame: MotionTrackingFrame = {
    ts: 0,
    hands: [],
    faces: [],
    motionBlobs: [],
    engineMode: 'optical_fallback',
  };

  // Ultra-fast optical-flow motion fallback (96x54 offscreen buffer)
  private optCanvas: HTMLCanvasElement | null = null;
  private optCtx: CanvasRenderingContext2D | null = null;
  private prevLuma: Uint8Array | null = null;

  getEngineMode(): MotionTrackingFrame['engineMode'] {
    return this.engineMode;
  }

  async initialize(opts?: { enableFace?: boolean }): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._loadModels(opts?.enableFace ?? true);
    return this.initPromise;
  }

  private async _loadModels(enableFace: boolean): Promise<void> {
    if (typeof window === 'undefined' || this.disposed) return;
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const { FilesetResolver, HandLandmarker, FaceLandmarker } = vision;
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      if (this.disposed) return;

      const tryCreateHand = async (delegate: 'GPU' | 'CPU') =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_URL,
            delegate,
          },
          runningMode: 'VIDEO',
          numHands: 4,
          minHandDetectionConfidence: 0.45,
          minHandPresenceConfidence: 0.45,
          minTrackingConfidence: 0.42,
        });

      try {
        this.handLandmarker = await tryCreateHand('GPU');
        this.engineMode = 'mediapipe_gpu';
      } catch {
        this.handLandmarker = await tryCreateHand('CPU');
        this.engineMode = 'mediapipe_cpu';
      }

      if (enableFace && !this.disposed) {
        const delegate = this.engineMode === 'mediapipe_gpu' ? 'GPU' : 'CPU';
        try {
          this.faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: FACE_MODEL_URL,
              delegate,
            },
            runningMode: 'VIDEO',
            numFaces: 2,
            outputFaceBlendshapes: true,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          // Face model optional if low-end device fails
          this.faceLandmarker = null;
        }
      }
    } catch {
      this.engineMode = 'optical_fallback';
    }
  }

  detect(
    video: HTMLVideoElement,
    opts: { mirror: boolean; needFace: boolean; nowMs?: number }
  ): MotionTrackingFrame {
    const nowMs = opts.nowMs ?? performance.now();
    if (
      !video ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return this.lastFrame;
    }

    // Avoid redundant MediaPipe inference on identical video frame or heavy Smart TV CPU load
    const isTvBrowser =
      typeof navigator !== 'undefined' &&
      /Tizen|SMART-TV|SmartTV|Web0S|WebOS|SamsungBrowser.*TV/i.test(navigator.userAgent || '');
    const effectiveMinInterval = isTvBrowser
      ? Math.max(32, this.adaptiveMinIntervalMs)
      : this.adaptiveMinIntervalMs;

    if (
      (video.currentTime === this.lastVideoTime && nowMs - this.lastFrame.ts < 35) ||
      (effectiveMinInterval > 0 && nowMs - this.lastDetectAtMs < effectiveMinInterval)
    ) {
      return this.lastFrame;
    }
    this.lastVideoTime = video.currentTime;
    this.lastDetectAtMs = nowMs;
    const detectStartMs = performance.now();

    const mapX = (rawX: number) => (opts.mirror ? 1 - rawX : rawX);

    if (this.handLandmarker) {
      const hands: TrackedHand[] = [];
      const faces: TrackedFace[] = [];

      try {
        const handRes = this.handLandmarker.detectForVideo(video, nowMs);
        const lmList = handRes.landmarks || [];
        const handedList = handRes.handednesses || [];

        for (let i = 0; i < lmList.length; i++) {
          const lm = lmList[i];
          if (!lm || lm.length < 21) continue;
          const rawSide = handedList[i]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right';
          const handedness: 'Left' | 'Right' = opts.mirror
            ? rawSide === 'Left'
              ? 'Right'
              : 'Left'
            : rawSide;
          const handId = `${handedness}_${i}`;

          let smoother = this.handSmoothers.get(handId);
          if (!smoother) {
            smoother = {
              xFilter: new OneEuroFilter1D(1.5, 0.32),
              yFilter: new OneEuroFilter1D(1.5, 0.32),
              palmX: new OneEuroFilter1D(1.2, 0.22),
              palmY: new OneEuroFilter1D(1.2, 0.22),
              prevX: mapX(lm[8].x),
              prevY: lm[8].y,
              prevTs: nowMs,
            };
            this.handSmoothers.set(handId, smoother);
          }

          const rawIdxX = mapX(lm[8].x);
          const rawIdxY = lm[8].y;
          const sx = smoother.xFilter.filter(rawIdxX, nowMs);
          const sy = smoother.yFilter.filter(rawIdxY, nowMs);

          const rawPalmX = mapX((lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5);
          const rawPalmY = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;
          const px = smoother.palmX.filter(rawPalmX, nowMs);
          const py = smoother.palmY.filter(rawPalmY, nowMs);

          const dt = Math.max(0.01, (nowMs - smoother.prevTs) / 1000);
          const vx = (sx - smoother.prevX) / dt;
          const vy = (sy - smoother.prevY) / dt;
          const speed = Math.hypot(vx, vy);
          smoother.prevX = sx;
          smoother.prevY = sy;
          smoother.prevTs = nowMs;

          const { gesture, pinchStrength } = classifyHandGesture(lm);
          const fingertips: NormalizedPoint[] = [4, 8, 12, 16, 20].map((idx) => ({
            x: mapX(lm[idx].x),
            y: lm[idx].y,
          }));

          hands.push({
            id: handId,
            handedness,
            indexTip: { x: sx, y: sy },
            thumbTip: { x: mapX(lm[4].x), y: lm[4].y },
            palmCenter: { x: px, y: py },
            fingertips,
            vx,
            vy,
            speed,
            gesture,
            pinchStrength,
            confidence: handedList[i]?.[0]?.score ?? 0.9,
          });
        }
      } catch {
        // Ignore transient GPU frame error
      }

      if (opts.needFace && this.faceLandmarker) {
        try {
          const faceRes = this.faceLandmarker.detectForVideo(video, nowMs);
          const fList = faceRes.faceLandmarks || [];
          const blendList = faceRes.faceBlendshapes || [];

          for (let i = 0; i < fList.length; i++) {
            const flm = fList[i];
            if (!flm || flm.length < 300) continue;

            const upperLip = flm[13];
            const lowerLip = flm[14];
            const mouthLeft = flm[61];
            const mouthRight = flm[291];
            const nose = flm[1];
            const forehead = flm[10];
            const leftEye = flm[33];
            const rightEye = flm[263];

            const faceWidth = Math.max(0.05, Math.abs(flm[454].x - flm[234].x));
            const lipGap = Math.hypot(upperLip.x - lowerLip.x, upperLip.y - lowerLip.y);
            const lipRatio = Math.min(1, lipGap / (faceWidth * 0.34));

            let jawOpenScore = lipRatio;
            let smileScore = 0;
            let blinkL = 0;
            let blinkR = 0;
            const cats = blendList[i]?.categories;
            if (cats && cats.length > 0) {
              for (const c of cats) {
                if (c.categoryName === 'jawOpen') jawOpenScore = Math.max(jawOpenScore, c.score);
                else if (c.categoryName === 'mouthSmileLeft' || c.categoryName === 'mouthSmileRight') {
                  smileScore = Math.max(smileScore, c.score);
                } else if (c.categoryName === 'eyeBlinkLeft') blinkL = c.score;
                else if (c.categoryName === 'eyeBlinkRight') blinkR = c.score;
              }
            }

            const eyeL = { x: mapX(leftEye.x), y: leftEye.y };
            const eyeR = { x: mapX(rightEye.x), y: rightEye.y };
            const headRollRad = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);

            faces.push({
              id: `face_${i}`,
              nose: { x: mapX(nose.x), y: nose.y },
              mouthCenter: {
                x: mapX((upperLip.x + lowerLip.x) / 2),
                y: (upperLip.y + lowerLip.y) / 2,
              },
              mouthWidth: Math.hypot(mouthRight.x - mouthLeft.x, mouthRight.y - mouthLeft.y),
              mouthOpenRatio: jawOpenScore,
              isMouthOpen: jawOpenScore > 0.28,
              foreheadTop: { x: mapX(forehead.x), y: Math.max(0.02, forehead.y - faceWidth * 0.25) },
              leftEye: eyeL,
              rightEye: eyeR,
              headRollRad,
              faceWidth,
              isSmiling: smileScore > 0.45,
              winkLeft: blinkL > 0.55 && blinkR < 0.35,
              winkRight: blinkR > 0.55 && blinkL < 0.35,
            });
          }
        } catch {
          // Ignore transient face frame error
        }
      }

      const costMs = performance.now() - detectStartMs;
      this.avgDetectCostMs = this.avgDetectCostMs === 0 ? costMs : this.avgDetectCostMs * 0.8 + costMs * 0.2;
      if (this.avgDetectCostMs > 26) {
        this.adaptiveMinIntervalMs = Math.min(45, Math.round(this.avgDetectCostMs * 1.15));
      } else if (this.avgDetectCostMs < 14) {
        this.adaptiveMinIntervalMs = 0;
      }

      this.lastFrame = {
        ts: nowMs,
        hands,
        faces,
        motionBlobs: [],
        engineMode: this.engineMode,
      };
      return this.lastFrame;
    }

    // Fast optical-flow fallback while MediaPipe loads or offline
    const blobs = this.detectOpticalMotionBlobs(video, opts.mirror);
    const pseudoHands: TrackedHand[] = blobs.slice(0, 2).map((b, idx) => ({
      id: `opt_${idx}`,
      handedness: b.x < 0.5 ? 'Left' : 'Right',
      indexTip: { x: b.x, y: b.y },
      thumbTip: { x: b.x, y: b.y },
      palmCenter: { x: b.x, y: b.y },
      fingertips: [{ x: b.x, y: b.y }],
      vx: 0,
      vy: 0,
      speed: Math.min(3.5, b.intensity * 3),
      gesture: 'open_palm',
      pinchStrength: 0,
      confidence: 0.7,
    }));

    this.lastFrame = {
      ts: nowMs,
      hands: pseudoHands,
      faces: [],
      motionBlobs: blobs,
      engineMode: 'optical_fallback',
    };
    return this.lastFrame;
  }

  private detectOpticalMotionBlobs(
    video: HTMLVideoElement,
    mirror: boolean
  ): Array<{ x: number; y: number; intensity: number }> {
    const W = 80;
    const H = 45;
    if (!this.optCanvas && typeof document !== 'undefined') {
      this.optCanvas = document.createElement('canvas');
      this.optCanvas.width = W;
      this.optCanvas.height = H;
      this.optCtx = this.optCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!this.optCtx) return [];

    this.optCtx.drawImage(video, 0, 0, W, H);
    const img = this.optCtx.getImageData(0, 0, W, H).data;
    const curr = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      curr[i] = (img[o] * 77 + img[o + 1] * 150 + img[o + 2] * 29) >> 8;
    }

    if (!this.prevLuma) {
      this.prevLuma = curr;
      return [];
    }

    // Divide into left half & right half so two hands can trigger independently
    let leftSumX = 0,
      leftSumY = 0,
      leftCount = 0;
    let rightSumX = 0,
      rightSumY = 0,
      rightCount = 0;

    for (let y = 2; y < H - 2; y++) {
      for (let x = 2; x < W - 2; x++) {
        const idx = y * W + x;
        const diff = Math.abs(curr[idx] - this.prevLuma[idx]);
        if (diff > 28) {
          const nx = mirror ? 1 - x / W : x / W;
          const ny = y / H;
          if (nx < 0.5) {
            leftSumX += nx * diff;
            leftSumY += ny * diff;
            leftCount += diff;
          } else {
            rightSumX += nx * diff;
            rightSumY += ny * diff;
            rightCount += diff;
          }
        }
      }
    }
    this.prevLuma = curr;

    const out: Array<{ x: number; y: number; intensity: number }> = [];
    if (leftCount > 1600) {
      out.push({
        x: leftSumX / leftCount,
        y: leftSumY / leftCount,
        intensity: Math.min(1, leftCount / 18000),
      });
    }
    if (rightCount > 1600) {
      out.push({
        x: rightSumX / rightCount,
        y: rightSumY / rightCount,
        intensity: Math.min(1, rightCount / 18000),
      });
    }
    return out;
  }

  dispose() {
    this.disposed = true;
    try {
      this.handLandmarker?.close();
    } catch {}
    try {
      this.faceLandmarker?.close();
    } catch {}
    this.handLandmarker = null;
    this.faceLandmarker = null;
    this.handSmoothers.clear();
  }
}
