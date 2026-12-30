/**
 * Pure, zero-DOM ML facial expression & iris eye-gaze classifier for KuroCat Local Edition.
 *
 * Converts MediaPipe FaceLandmarker outputs (52 ARKit blendshapes + 478 3D landmarks with iris
 * points 468..477 + 4x4 facial transformation matrix) into smooth, jitter-free, cat-safe animation
 * targets for both CatEngine3D and 2D CatEngine.
 *
 * Supported expressions:
 * - neutral: natural eye gaze + head pose + live blinking
 * - happy: smiling / cheerful (upturned happy eye arcs, rosy blush, lifted ears)
 * - angry: furrowed brows + sneer / open yowl (angry eyes, airplane ears, comic 💢 mark, hiss mouth)
 * - pout: cemberut / kesal / annoyed (pouty mouth frown/pucker + grumpy furrowed squint + head tilt)
 * - cry: sedih / nangis (raised inner brows + mouth frown + shimmering animated teardrops + droopy ears)
 * - surprised: kaget / penasaran (wide dilated eyes + raised brows + surprised O mouth)
 * - sleepy: ngantuk (sustained closed/heavy eyelids or yawn)
 */

export type FaceEmotionLabel =
  | 'neutral'
  | 'happy'
  | 'angry'
  | 'pout'
  | 'cry'
  | 'surprised'
  | 'sleepy';

export interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface FaceLandmarkerSample {
  blendshapes: readonly BlendshapeCategory[];
  landmarks?: readonly NormalizedLandmark[];
  /** Column-major or row-major 4x4 facial transformation matrix (length 16) from MediaPipe */
  transformationMatrix?: readonly number[] | Float32Array;
  timestampMs: number;
}

export interface FaceTrackingVisualFrame {
  detected: boolean;
  timestampMs: number;
  emotion: FaceEmotionLabel;
  confidence: number;
  /** -1 (look left on screen) .. +1 (look right on screen) */
  gazeX: number;
  /** -1 (look down) .. +1 (look up) */
  gazeY: number;
  /** Cute clamped head pose in radians for cat head rig */
  headYaw: number;
  headPitch: number;
  headRoll: number;
  /** 0..1 live eyelid closure */
  blinkL: number;
  blinkR: number;
  blinkAmt: number;
  /** 0..1 jaw/mouth opening */
  mouthOpen: number;
  /** Smoothed continuous expression intensities (0..1) */
  happyAmt: number;
  angryAmt: number;
  poutAmt: number;
  cryAmt: number;
  surprisedAmt: number;
  sleepyAmt: number;
}

export interface RawFaceClassification {
  emotion: FaceEmotionLabel;
  confidence: number;
  gazeX: number;
  gazeY: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  blinkL: number;
  blinkR: number;
  mouthOpen: number;
  scores: Record<Exclude<FaceEmotionLabel, 'neutral'>, number>;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function deadzone(v: number, dz: number): number {
  const a = Math.abs(v);
  if (a <= dz) return 0;
  return Math.sign(v) * ((a - dz) / (1 - dz));
}

function toBlendshapeMap(categories: readonly BlendshapeCategory[]): Record<string, number> {
  const map: Record<string, number> = Object.create(null);
  for (let i = 0; i < categories.length; i++) {
    const c = categories[i];
    if (c && typeof c.categoryName === 'string' && Number.isFinite(c.score)) {
      map[c.categoryName] = clamp(c.score, 0, 1);
    }
  }
  return map;
}

function bs(map: Record<string, number>, name: string): number {
  return map[name] ?? 0;
}

/**
 * Extracts yaw, pitch, roll (in radians) from MediaPipe's 4x4 facial transformation matrix
 * (stored row-major by MediaPipe Tasks Vision JS API). Falls back to 3D landmarks if absent.
 */
export function extractHeadPose(
  matrix?: readonly number[] | Float32Array,
  landmarks?: readonly NormalizedLandmark[],
): { yaw: number; pitch: number; roll: number } {
  if (matrix && matrix.length >= 16) {
    // MediaPipe Tasks Vision returns row-major 4x4 matrix:
    // [ r00 r01 r02 tx ]
    // [ r10 r11 r12 ty ]
    // [ r20 r21 r22 tz ]
    const r00 = matrix[0];
    const r01 = matrix[1];
    const r02 = matrix[2];
    const r10 = matrix[4];
    const r11 = matrix[5];
    const r12 = matrix[6];
    const r20 = matrix[8];
    const r21 = matrix[9];
    const r22 = matrix[10];

    if (
      Number.isFinite(r00) &&
      Number.isFinite(r11) &&
      Number.isFinite(r22) &&
      Math.hypot(r00, r10, r20) > 0.2
    ) {
      // Standard Tait-Bryan extraction from camera-facing head pose:
      // Mirror horizontally so turning user's head right makes the pet mirror naturally like looking in a mirror.
      const sy = Math.hypot(r00, r10);
      const pitchRaw = Math.atan2(-r12, r22);
      const yawRaw = Math.atan2(r02, sy > 1e-5 ? sy : 1e-5);
      const rollRaw = Math.atan2(r10, r00);
      return {
        yaw: clamp(-yawRaw * 0.72, -0.36, 0.36),
        pitch: clamp(-pitchRaw * 0.65, -0.26, 0.28),
        roll: clamp(-rollRaw * 0.78, -0.30, 0.30),
      };
    }
  }

  // Fallback geometry from eye outer corners (33, 263), nose tip (1), forehead (10), chin (152)
  if (landmarks && landmarks.length > 263) {
    const leftEye = landmarks[33];
    const rightEye = landmarks[263];
    const nose = landmarks[1];
    const top = landmarks[10];
    const chin = landmarks[152];
    if (leftEye && rightEye && nose && top && chin) {
      const dx = rightEye.x - leftEye.x;
      const dy = rightEye.y - leftEye.y;
      const roll = clamp(-Math.atan2(dy, Math.max(1e-4, Math.abs(dx))) * 0.85, -0.30, 0.30);
      const eyeMidX = (leftEye.x + rightEye.x) * 0.5;
      const eyeSpan = Math.max(0.05, Math.hypot(dx, dy));
      // Mirrored selfie camera: nose shifting left in image (smaller x) = user looking right
      const yaw = clamp(-((nose.x - eyeMidX) / eyeSpan) * 0.95, -0.36, 0.36);
      const faceH = Math.max(0.05, chin.y - top.y);
      const noseRelY = (nose.y - top.y) / faceH; // neutral ~0.55
      const pitch = clamp((noseRelY - 0.55) * 1.4, -0.26, 0.28);
      return { yaw, pitch, roll };
    }
  }

  return { yaw: 0, pitch: 0, roll: 0 };
}

/**
 * Extracts normalized eye gaze (-1..1 X, -1..1 Y where +Y is up) from MediaPipe eyeLook blendshapes
 * fused with iris landmark offsets (468..477) when available.
 */
export function extractEyeGaze(
  map: Record<string, number>,
  landmarks?: readonly NormalizedLandmark[],
  headYaw = 0,
  headPitch = 0,
): { gazeX: number; gazeY: number } {
  // MediaPipe ARKit blendshapes use anatomical Left/Right (from subject's perspective):
  // - Looking to subject's RIGHT (viewer's LEFT in non-mirrored video, viewer's RIGHT in mirror mode):
  //   eyeLookInLeft + eyeLookOutRight increase.
  // - Looking to subject's LEFT:
  //   eyeLookOutLeft + eyeLookInRight increase.
  // We output mirrored desktop-pet coordinates so when user looks to the right side of their monitor,
  // the cat's eyes also track to the right (+gazeX)!
  const lookSubjectRight = (bs(map, 'eyeLookInLeft') + bs(map, 'eyeLookOutRight')) * 0.5;
  const lookSubjectLeft = (bs(map, 'eyeLookOutLeft') + bs(map, 'eyeLookInRight')) * 0.5;
  const lookUp = (bs(map, 'eyeLookUpLeft') + bs(map, 'eyeLookUpRight')) * 0.5;
  const lookDown = (bs(map, 'eyeLookDownLeft') + bs(map, 'eyeLookDownRight')) * 0.5;

  let bsGazeX = (lookSubjectRight - lookSubjectLeft) * 1.85;
  let bsGazeY = (lookUp - lookDown) * 1.85;

  // Optional iris landmark refinement (left iris center 468, right iris center 473)
  if (landmarks && landmarks.length >= 474) {
    const lInner = landmarks[133];
    const lOuter = landmarks[33];
    const lIris = landmarks[468];
    const rInner = landmarks[362];
    const rOuter = landmarks[263];
    const rIris = landmarks[473];
    if (lInner && lOuter && lIris && rInner && rOuter && rIris) {
      const lSpan = Math.max(1e-4, Math.abs(lInner.x - lOuter.x));
      const rSpan = Math.max(1e-4, Math.abs(rOuter.x - rInner.x));
      const lMidX = (lInner.x + lOuter.x) * 0.5;
      const rMidX = (rInner.x + rOuter.x) * 0.5;
      // In camera image space, iris moving toward smaller X = user looking to their RIGHT (+gazeX)
      const irisX = -(((lIris.x - lMidX) / lSpan + (rIris.x - rMidX) / rSpan) * 0.5) * 3.1;
      bsGazeX = bsGazeX * 0.68 + clamp(irisX, -1, 1) * 0.32;
    }
  }

  // Blend subtle head-turn cue (users naturally move both eyes and head together when looking across a monitor)
  const combinedX = clamp(bsGazeX + headYaw * 1.15, -1, 1);
  const combinedY = clamp(bsGazeY - headPitch * 1.1, -1, 1);

  return {
    gazeX: deadzone(combinedX, 0.05),
    gazeY: deadzone(combinedY, 0.05),
  };
}

/**
 * Classifies a single frame of MediaPipe FaceLandmarker output into expression intensities and gaze.
 */
export function classifyFaceSample(sample: FaceLandmarkerSample): RawFaceClassification {
  const map = toBlendshapeMap(sample.blendshapes);
  const head = extractHeadPose(sample.transformationMatrix, sample.landmarks);
  const gaze = extractEyeGaze(map, sample.landmarks, head.yaw, head.pitch);

  const smile = (bs(map, 'mouthSmileLeft') + bs(map, 'mouthSmileRight')) * 0.5;
  const cheekSquint = (bs(map, 'cheekSquintLeft') + bs(map, 'cheekSquintRight')) * 0.5;
  const browDown = (bs(map, 'browDownLeft') + bs(map, 'browDownRight')) * 0.5;
  const browInnerUp = bs(map, 'browInnerUp');
  const browOuterUp = (bs(map, 'browOuterUpLeft') + bs(map, 'browOuterUpRight')) * 0.5;
  const noseSneer = (bs(map, 'noseSneerLeft') + bs(map, 'noseSneerRight')) * 0.5;
  const frown = (bs(map, 'mouthFrownLeft') + bs(map, 'mouthFrownRight')) * 0.5;
  const mouthPucker = bs(map, 'mouthPucker');
  const mouthPress = (bs(map, 'mouthPressLeft') + bs(map, 'mouthPressRight')) * 0.5;
  const mouthShrugLower = bs(map, 'mouthShrugLower');
  const mouthLowerDown = (bs(map, 'mouthLowerDownLeft') + bs(map, 'mouthLowerDownRight')) * 0.5;
  const jawOpen = bs(map, 'jawOpen');
  const eyeWide = (bs(map, 'eyeWideLeft') + bs(map, 'eyeWideRight')) * 0.5;
  const eyeSquint = (bs(map, 'eyeSquintLeft') + bs(map, 'eyeSquintRight')) * 0.5;
  const blinkL = bs(map, 'eyeBlinkLeft');
  const blinkR = bs(map, 'eyeBlinkRight');
  const blinkAvg = (blinkL + blinkR) * 0.5;

  // 1) Happy / Senyum: smile + cheek squint, suppressed when brows strongly furrowed
  const happyScore = clamp(
    (smile * 0.85 + cheekSquint * 0.40 - browDown * 0.45 - frown * 0.35) * 1.35,
    0,
    1,
  );

  // 2) Angry / Marah: strong furrowed brows + nose sneer + tense/open yelling mouth
  const angryScore = clamp(
    (browDown * 0.90 +
      noseSneer * 0.65 +
      mouthPress * 0.25 +
      (browDown > 0.32 ? jawOpen * 0.30 + mouthLowerDown * 0.20 : 0) -
      browInnerUp * 0.45 -
      smile * 0.50) *
      1.25,
    0,
    1,
  );

  // 3) Pout / Cemberut / Kesal: mouth frown/pucker/lower-lip-push + grumpy squint/mild browDown,
  //    distinguished from full rage (lower noseSneer) and crying (lower browInnerUp)
  const poutMouth = Math.max(frown, mouthPucker * 0.85, mouthShrugLower * 0.90, mouthPress * 0.72);
  const poutScore = clamp(
    (poutMouth * 0.78 +
      browDown * 0.32 +
      eyeSquint * 0.24 -
      smile * 0.65 -
      browInnerUp * 0.42 -
      noseSneer * 0.35) *
      1.28,
    0,
    1,
  );

  // 4) Cry / Sedih / Nangis: classic inner-brow raise (sad puppy brows) + downturned mouth frown
  const cryScore = clamp(
    (browInnerUp * 0.92 +
      frown * 0.72 +
      mouthShrugLower * 0.22 +
      (browInnerUp > 0.28 ? eyeSquint * 0.25 : 0) -
      smile * 0.70 -
      browDown * 0.35) *
      1.30,
    0,
    1,
  );

  // 5) Surprised / Kaget / Penasaran: wide eyes + raised brows + jaw drop
  const surprisedScore = clamp(
    (eyeWide * 0.75 + browOuterUp * 0.55 + jawOpen * 0.55 - browDown * 0.50 - blinkAvg * 0.60) * 1.25,
    0,
    1,
  );

  // 6) Sleepy / Ngantuk: heavy eyelids / closed eyes (without big smile) or sleepy yawn
  const sleepyYawn = jawOpen > 0.45 && blinkAvg > 0.35 ? 0.65 : 0;
  const sleepyScore = clamp(
    Math.max(
      (blinkAvg - 0.50) * 2.0 - smile * 0.55 - browDown * 0.40,
      sleepyYawn - smile * 0.4,
    ),
    0,
    1,
  );

  const scores: Record<Exclude<FaceEmotionLabel, 'neutral'>, number> = {
    happy: happyScore,
    angry: angryScore,
    pout: poutScore,
    cry: cryScore,
    surprised: surprisedScore,
    sleepy: sleepyScore,
  };

  // Pick dominant emotion above threshold
  const order: Array<Exclude<FaceEmotionLabel, 'neutral'>> = [
    'angry',
    'cry',
    'happy',
    'surprised',
    'pout',
    'sleepy',
  ];
  let bestEmotion: FaceEmotionLabel = 'neutral';
  let bestScore = 0;
  for (const label of order) {
    const sc = scores[label];
    if (sc > bestScore) {
      bestScore = sc;
      bestEmotion = label;
    }
  }
  if (bestScore < 0.34) {
    bestEmotion = 'neutral';
  }

  return {
    emotion: bestEmotion,
    confidence: bestEmotion === 'neutral' ? 1 - bestScore : bestScore,
    gazeX: gaze.gazeX,
    gazeY: gaze.gazeY,
    headYaw: head.yaw,
    headPitch: head.pitch,
    headRoll: head.roll,
    blinkL,
    blinkR,
    mouthOpen: clamp(jawOpen, 0, 1),
    scores,
  };
}

/**
 * Stateful temporal smoother with hysteresis and minimum hold window so facial expressions
 * animate smoothly like a living desktop pet without flickering.
 */
export class FaceExpressionSmoother {
  private activeEmotion: FaceEmotionLabel = 'neutral';
  private emotionChangedAt = 0;
  private lastSampleAt = 0;
  private eyesClosedSince = -1;

  private gazeX = 0;
  private gazeY = 0;
  private headYaw = 0;
  private headPitch = 0;
  private headRoll = 0;
  private blinkL = 0;
  private blinkR = 0;
  private mouthOpen = 0;

  private happyAmt = 0;
  private angryAmt = 0;
  private poutAmt = 0;
  private cryAmt = 0;
  private surprisedAmt = 0;
  private sleepyAmt = 0;

  public reset(): void {
    this.activeEmotion = 'neutral';
    this.emotionChangedAt = 0;
    this.lastSampleAt = 0;
    this.eyesClosedSince = -1;
    this.gazeX = 0;
    this.gazeY = 0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.headRoll = 0;
    this.blinkL = 0;
    this.blinkR = 0;
    this.mouthOpen = 0;
    this.happyAmt = 0;
    this.angryAmt = 0;
    this.poutAmt = 0;
    this.cryAmt = 0;
    this.surprisedAmt = 0;
    this.sleepyAmt = 0;
  }

  public update(sample: FaceLandmarkerSample | null, nowMs: number): FaceTrackingVisualFrame {
    const dtSec = this.lastSampleAt > 0 ? clamp((nowMs - this.lastSampleAt) / 1000, 0.016, 0.25) : 0.08;
    const poseAlpha = 1 - Math.exp(-11 * dtSec);
    const exprAlpha = 1 - Math.exp(-7.5 * dtSec);
    const blinkAlpha = 1 - Math.exp(-24 * dtSec);

    if (!sample) {
      // Smoothly decay toward neutral when face leaves the frame
      this.eyesClosedSince = -1;
      const decay = 1 - Math.exp(-4.5 * dtSec);
      this.gazeX += (0 - this.gazeX) * decay;
      this.gazeY += (0 - this.gazeY) * decay;
      this.headYaw += (0 - this.headYaw) * decay;
      this.headPitch += (0 - this.headPitch) * decay;
      this.headRoll += (0 - this.headRoll) * decay;
      this.blinkL += (0 - this.blinkL) * decay;
      this.blinkR += (0 - this.blinkR) * decay;
      this.mouthOpen += (0 - this.mouthOpen) * decay;
      this.happyAmt += (0 - this.happyAmt) * decay;
      this.angryAmt += (0 - this.angryAmt) * decay;
      this.poutAmt += (0 - this.poutAmt) * decay;
      this.cryAmt += (0 - this.cryAmt) * decay;
      this.surprisedAmt += (0 - this.surprisedAmt) * decay;
      this.sleepyAmt += (0 - this.sleepyAmt) * decay;
      if (nowMs - this.lastSampleAt > 1800) {
        this.activeEmotion = 'neutral';
      }
      return this.snapshot(false, nowMs, 0);
    }

    this.lastSampleAt = nowMs;
    const raw = classifyFaceSample(sample);

    // Require eyes to stay closed >= 450ms before entering sleepy (normal 150ms blinks stay neutral!)
    const avgBlink = (raw.blinkL + raw.blinkR) * 0.5;
    if (avgBlink > 0.62 && raw.scores.happy < 0.35) {
      if (this.eyesClosedSince < 0) this.eyesClosedSince = nowMs;
    } else {
      this.eyesClosedSince = -1;
    }
    const sustainedEyesClosed = this.eyesClosedSince >= 0 && nowMs - this.eyesClosedSince >= 450;
    const gatedSleepy = sustainedEyesClosed ? Math.max(raw.scores.sleepy, 0.72) : raw.scores.sleepy * 0.25;

    const scores: Record<Exclude<FaceEmotionLabel, 'neutral'>, number> = {
      ...raw.scores,
      sleepy: gatedSleepy,
    };

    // Hysteresis + minimum hold time (260ms) to prevent rapid expression strobing
    const minHoldMs = 260;
    const holdElapsed = nowMs - this.emotionChangedAt >= minHoldMs;
    const currentScore =
      this.activeEmotion === 'neutral' ? 0 : scores[this.activeEmotion];

    let candidate: FaceEmotionLabel = 'neutral';
    let candidateScore = 0;
    for (const k of ['angry', 'cry', 'happy', 'surprised', 'pout', 'sleepy'] as const) {
      if (scores[k] > candidateScore) {
        candidateScore = scores[k];
        candidate = k;
      }
    }

    if (this.activeEmotion === 'neutral') {
      if (candidate !== 'neutral' && candidateScore >= 0.38) {
        this.activeEmotion = candidate;
        this.emotionChangedAt = nowMs;
      }
    } else {
      if (candidate !== this.activeEmotion && candidateScore >= Math.max(0.46, currentScore + 0.14) && holdElapsed) {
        this.activeEmotion = candidate;
        this.emotionChangedAt = nowMs;
      } else if (currentScore < 0.22 && holdElapsed) {
        this.activeEmotion = candidateScore >= 0.38 ? candidate : 'neutral';
        this.emotionChangedAt = nowMs;
      }
    }

    // Smooth continuous pose & blink
    this.gazeX += (raw.gazeX - this.gazeX) * poseAlpha;
    this.gazeY += (raw.gazeY - this.gazeY) * poseAlpha;
    this.headYaw += (raw.headYaw - this.headYaw) * poseAlpha;
    this.headPitch += (raw.headPitch - this.headPitch) * poseAlpha;
    this.headRoll += (raw.headRoll - this.headRoll) * poseAlpha;
    this.blinkL += (raw.blinkL - this.blinkL) * blinkAlpha;
    this.blinkR += (raw.blinkR - this.blinkR) * blinkAlpha;
    this.mouthOpen += (raw.mouthOpen - this.mouthOpen) * poseAlpha;

    // Smooth continuous expression channels (boost active winner slightly for crisp readability)
    const targetHappy = this.activeEmotion === 'happy' ? Math.max(scores.happy, 0.55) : scores.happy * 0.35;
    const targetAngry = this.activeEmotion === 'angry' ? Math.max(scores.angry, 0.58) : scores.angry * 0.20;
    const targetPout = this.activeEmotion === 'pout' ? Math.max(scores.pout, 0.58) : scores.pout * 0.20;
    const targetCry = this.activeEmotion === 'cry' ? Math.max(scores.cry, 0.62) : scores.cry * 0.15;
    const targetSurprised =
      this.activeEmotion === 'surprised' ? Math.max(scores.surprised, 0.58) : scores.surprised * 0.20;
    const targetSleepy = this.activeEmotion === 'sleepy' ? Math.max(scores.sleepy, 0.55) : 0;

    this.happyAmt += (targetHappy - this.happyAmt) * exprAlpha;
    this.angryAmt += (targetAngry - this.angryAmt) * exprAlpha;
    this.poutAmt += (targetPout - this.poutAmt) * exprAlpha;
    this.cryAmt += (targetCry - this.cryAmt) * exprAlpha;
    this.surprisedAmt += (targetSurprised - this.surprisedAmt) * exprAlpha;
    this.sleepyAmt += (targetSleepy - this.sleepyAmt) * exprAlpha;

    const conf = this.activeEmotion === 'neutral' ? 1 - candidateScore : scores[this.activeEmotion];
    return this.snapshot(true, nowMs, clamp(conf, 0, 1));
  }

  private snapshot(detected: boolean, timestampMs: number, confidence: number): FaceTrackingVisualFrame {
    return {
      detected,
      timestampMs,
      emotion: this.activeEmotion,
      confidence,
      gazeX: clamp(this.gazeX, -1, 1),
      gazeY: clamp(this.gazeY, -1, 1),
      headYaw: clamp(this.headYaw, -0.36, 0.36),
      headPitch: clamp(this.headPitch, -0.26, 0.28),
      headRoll: clamp(this.headRoll, -0.30, 0.30),
      blinkL: clamp(this.blinkL, 0, 1),
      blinkR: clamp(this.blinkR, 0, 1),
      blinkAmt: clamp((this.blinkL + this.blinkR) * 0.5, 0, 1),
      mouthOpen: clamp(this.mouthOpen, 0, 1),
      happyAmt: clamp(this.happyAmt, 0, 1),
      angryAmt: clamp(this.angryAmt, 0, 1),
      poutAmt: clamp(this.poutAmt, 0, 1),
      cryAmt: clamp(this.cryAmt, 0, 1),
      surprisedAmt: clamp(this.surprisedAmt, 0, 1),
      sleepyAmt: clamp(this.sleepyAmt, 0, 1),
    };
  }
}
