#!/usr/bin/env node
/**
 * Automated unit & invariant audit test suite for KuroCat Local Edition
 * 100% Offline Camera Face & Eye Tracking (`src/faceExpressionClassifier.ts`).
 *
 * Uses `typescript` (already installed in devDependencies) to transpile the pure
 * zero-DOM TypeScript module on the fly so it runs identically on Windows and Linux CI.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const srcPath = path.join(repoRoot, 'src', 'faceExpressionClassifier.ts');
const sourceText = fs.readFileSync(srcPath, 'utf8');

const transpiled = ts.transpileModule(sourceText, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
    strict: true,
  },
});

const tmpFile = path.join(os.tmpdir(), `kurocat-face-classifier-test-${process.pid}.mjs`);
fs.writeFileSync(tmpFile, transpiled.outputText, 'utf8');

let passed = 0;
const failures = [];

function runTest(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  FAIL  ${name}\n        ${err?.message || err}`);
  }
}

function makeBs(entries) {
  return Object.entries(entries).map(([categoryName, score]) => ({ categoryName, score }));
}

function makeLandmarks(overrides = {}) {
  const arr = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  // Neutral canonical landmarks in normalized [0..1] camera space
  arr[33] = { x: 0.36, y: 0.42, z: 0 }; // left eye outer
  arr[133] = { x: 0.45, y: 0.42, z: 0 }; // left eye inner
  arr[468] = { x: 0.405, y: 0.42, z: 0 }; // left iris center
  arr[362] = { x: 0.55, y: 0.42, z: 0 }; // right eye inner
  arr[263] = { x: 0.64, y: 0.42, z: 0 }; // right eye outer
  arr[473] = { x: 0.595, y: 0.42, z: 0 }; // right iris center
  arr[1] = { x: 0.5, y: 0.56, z: -0.05 }; // nose tip
  arr[10] = { x: 0.5, y: 0.25, z: 0 }; // forehead
  arr[152] = { x: 0.5, y: 0.81, z: 0 }; // chin
  for (const [idx, pt] of Object.entries(overrides)) {
    arr[Number(idx)] = pt;
  }
  return arr;
}

function makeRotMatrix({ yaw = 0, pitch = 0, roll = 0 } = {}) {
  // Row-major Rz(roll) * Ry(yaw) * Rx(pitch)
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r00 = cr * cy;
  const r01 = cr * sy * sp - sr * cp;
  const r02 = cr * sy * cp + sr * sp;
  const r10 = sr * cy;
  const r11 = sr * sy * sp + cr * cp;
  const r12 = sr * sy * cp - cr * sp;
  const r20 = -sy;
  const r21 = cy * sp;
  const r22 = cy * cp;
  return [
    r00, r01, r02, 0,
    r10, r11, r12, 0,
    r20, r21, r22, -40,
    0, 0, 0, 1,
  ];
}

try {
  const mod = await import(pathToFileURL(tmpFile).href);
  const { classifyFaceSample, extractHeadPose, FaceExpressionSmoother } = mod;

  console.log('\n[KuroCat Face & Eye Tracking Audit Suite]');

  runTest('neutral face produces neutral emotion and near-zero gaze/pose', () => {
    const res = classifyFaceSample({
      blendshapes: makeBs({ mouthSmileLeft: 0.04, mouthSmileRight: 0.03 }),
      landmarks: makeLandmarks(),
      transformationMatrix: makeRotMatrix(),
      timestampMs: 1000,
    });
    assert.equal(res.emotion, 'neutral');
    assert.ok(Math.abs(res.gazeX) < 0.05);
    assert.ok(Math.abs(res.gazeY) < 0.05);
    assert.ok(Math.abs(res.headYaw) < 0.05);
    assert.ok(Math.abs(res.headPitch) < 0.05);
    assert.ok(Math.abs(res.headRoll) < 0.05);
  });

  runTest('smiling face classifies cleanly as happy (senyum)', () => {
    const res = classifyFaceSample({
      blendshapes: makeBs({
        mouthSmileLeft: 0.78,
        mouthSmileRight: 0.82,
        cheekSquintLeft: 0.55,
        cheekSquintRight: 0.52,
      }),
      landmarks: makeLandmarks(),
      timestampMs: 1000,
    });
    assert.equal(res.emotion, 'happy');
    assert.ok(res.scores.happy > 0.7, `expected happy > 0.7, got ${res.scores.happy}`);
    assert.ok(res.scores.angry < 0.1);
    assert.ok(res.scores.cry < 0.1);
  });

  runTest('furrowed brows + sneer classifies cleanly as angry (marah)', () => {
    const res = classifyFaceSample({
      blendshapes: makeBs({
        browDownLeft: 0.85,
        browDownRight: 0.82,
        noseSneerLeft: 0.65,
        noseSneerRight: 0.60,
        mouthPressLeft: 0.35,
        mouthPressRight: 0.35,
      }),
      landmarks: makeLandmarks(),
      timestampMs: 1000,
    });
    assert.equal(res.emotion, 'angry');
    assert.ok(res.scores.angry > 0.75, `expected angry > 0.75, got ${res.scores.angry}`);
    assert.ok(res.scores.angry > res.scores.pout + 0.25);
    assert.ok(res.scores.cry < 0.1);
  });

  runTest('frown + pucker + mild squint without sneer classifies cleanly as pout (cemberut/kesal)', () => {
    const res = classifyFaceSample({
      blendshapes: makeBs({
        mouthFrownLeft: 0.68,
        mouthFrownRight: 0.66,
        mouthPucker: 0.62,
        mouthShrugLower: 0.65,
        browDownLeft: 0.22,
        browDownRight: 0.20,
        eyeSquintLeft: 0.35,
        eyeSquintRight: 0.35,
      }),
      landmarks: makeLandmarks(),
      timestampMs: 1000,
    });
    assert.equal(res.emotion, 'pout');
    assert.ok(res.scores.pout > 0.6, `expected pout > 0.6, got ${res.scores.pout}`);
    assert.ok(res.scores.pout > res.scores.angry);
    assert.ok(res.scores.pout > res.scores.cry);
  });

  runTest('raised inner brows + downturned frown classifies cleanly as cry (nangis/sedih)', () => {
    const res = classifyFaceSample({
      blendshapes: makeBs({
        browInnerUp: 0.82,
        mouthFrownLeft: 0.72,
        mouthFrownRight: 0.70,
        mouthShrugLower: 0.40,
        eyeSquintLeft: 0.45,
        eyeSquintRight: 0.45,
      }),
      landmarks: makeLandmarks(),
      timestampMs: 1000,
    });
    assert.equal(res.emotion, 'cry');
    assert.ok(res.scores.cry > 0.75, `expected cry > 0.75, got ${res.scores.cry}`);
    assert.ok(res.scores.cry > res.scores.pout + 0.25);
    assert.ok(res.scores.angry < 0.1);
  });

  runTest('wide eyes + raised outer brows + jaw drop classifies cleanly as surprised (kaget)', () => {
    const res = classifyFaceSample({
      blendshapes: makeBs({
        eyeWideLeft: 0.80,
        eyeWideRight: 0.82,
        browOuterUpLeft: 0.72,
        browOuterUpRight: 0.70,
        jawOpen: 0.68,
      }),
      landmarks: makeLandmarks(),
      timestampMs: 1000,
    });
    assert.equal(res.emotion, 'surprised');
    assert.ok(res.scores.surprised > 0.75);
    assert.ok(res.mouthOpen > 0.65);
  });

  runTest('eye gaze follows user right/left/up/down accurately with iris refinement', () => {
    const lookRight = classifyFaceSample({
      blendshapes: makeBs({ eyeLookInLeft: 0.72, eyeLookOutRight: 0.74 }),
      landmarks: makeLandmarks({
        468: { x: 0.382, y: 0.42, z: 0 }, // iris shifted toward smaller X in camera frame -> user looking right
        473: { x: 0.572, y: 0.42, z: 0 },
      }),
      timestampMs: 1000,
    });
    const lookLeft = classifyFaceSample({
      blendshapes: makeBs({ eyeLookOutLeft: 0.72, eyeLookInRight: 0.74 }),
      landmarks: makeLandmarks({
        468: { x: 0.428, y: 0.42, z: 0 },
        473: { x: 0.618, y: 0.42, z: 0 },
      }),
      timestampMs: 1000,
    });
    const lookUp = classifyFaceSample({
      blendshapes: makeBs({ eyeLookUpLeft: 0.70, eyeLookUpRight: 0.72 }),
      landmarks: makeLandmarks(),
      timestampMs: 1000,
    });
    const lookDown = classifyFaceSample({
      blendshapes: makeBs({ eyeLookDownLeft: 0.70, eyeLookDownRight: 0.72 }),
      landmarks: makeLandmarks(),
      timestampMs: 1000,
    });
    assert.ok(lookRight.gazeX > 0.55, `expected gazeX > 0.55, got ${lookRight.gazeX}`);
    assert.ok(lookLeft.gazeX < -0.55, `expected gazeX < -0.55, got ${lookLeft.gazeX}`);
    assert.ok(lookUp.gazeY > 0.55, `expected gazeY > 0.55, got ${lookUp.gazeY}`);
    assert.ok(lookDown.gazeY < -0.55, `expected gazeY < -0.55, got ${lookDown.gazeY}`);
  });

  runTest('head pose extracts clamped yaw/pitch/roll from 4x4 matrix AND landmark fallback', () => {
    const poseMat = extractHeadPose(makeRotMatrix({ yaw: 0.35, pitch: -0.25, roll: 0.28 }));
    assert.ok(Math.abs(poseMat.yaw) > 0.15 && Math.abs(poseMat.yaw) <= 0.36);
    assert.ok(Math.abs(poseMat.pitch) > 0.1 && Math.abs(poseMat.pitch) <= 0.28);
    assert.ok(Math.abs(poseMat.roll) > 0.15 && Math.abs(poseMat.roll) <= 0.30);

    // Fallback when matrix missing or degenerate
    const lmTilted = makeLandmarks({
      33: { x: 0.36, y: 0.37, z: 0 },
      263: { x: 0.64, y: 0.47, z: 0 },
      1: { x: 0.45, y: 0.60, z: -0.05 },
    });
    const poseLm = extractHeadPose(undefined, lmTilted);
    assert.ok(poseLm.yaw > 0.08, `expected positive yaw from landmark fallback, got ${poseLm.yaw}`);
    assert.ok(poseLm.roll < -0.08, `expected negative roll from landmark fallback, got ${poseLm.roll}`);
  });

  runTest('normal 150ms blink does NOT trigger sleepy; sustained >=450ms close DOES trigger sleepy', () => {
    const smoother = new FaceExpressionSmoother();
    const blinkSample = {
      blendshapes: makeBs({ eyeBlinkLeft: 0.92, eyeBlinkRight: 0.90 }),
      landmarks: makeLandmarks(),
      timestampMs: 0,
    };
    // 0ms -> 160ms normal blink
    let f = smoother.update({ ...blinkSample, timestampMs: 1000 }, 1000);
    assert.notEqual(f.emotion, 'sleepy');
    f = smoother.update({ ...blinkSample, timestampMs: 1150 }, 1150);
    assert.notEqual(f.emotion, 'sleepy');
    assert.ok(f.blinkAmt > 0.7, `expected blinkAmt > 0.7 during blink, got ${f.blinkAmt}`);

    // Keep eyes closed past 450ms -> enters sleepy
    for (let t = 1250; t <= 1650; t += 80) {
      f = smoother.update({ ...blinkSample, timestampMs: t }, t);
    }
    assert.equal(f.emotion, 'sleepy');
    assert.ok(f.sleepyAmt > 0.45, `expected sleepyAmt > 0.45, got ${f.sleepyAmt}`);
  });

  runTest('smoother hysteresis prevents flicker and smoothly decays to neutral when face leaves frame', () => {
    const smoother = new FaceExpressionSmoother();
    const smileSample = {
      blendshapes: makeBs({ mouthSmileLeft: 0.85, mouthSmileRight: 0.85, cheekSquintLeft: 0.5, cheekSquintRight: 0.5 }),
      landmarks: makeLandmarks(),
      timestampMs: 0,
    };
    let f = smoother.update({ ...smileSample, timestampMs: 100 }, 100);
    assert.equal(f.emotion, 'happy');

    // Brief 1-frame neutral glitch within 260ms hold window must NOT drop happy immediately
    f = smoother.update({ blendshapes: makeBs({}), landmarks: makeLandmarks(), timestampMs: 220 }, 220);
    assert.equal(f.emotion, 'happy');

    // Face leaves frame -> intensities decay monotonically toward 0 and emotion returns to neutral
    const startHappy = f.happyAmt;
    for (let t = 500; t <= 2800; t += 150) {
      f = smoother.update(null, t);
    }
    assert.equal(f.detected, false);
    assert.equal(f.emotion, 'neutral');
    assert.ok(f.happyAmt < startHappy * 0.2, `expected decayed happyAmt, got ${f.happyAmt}`);
  });

  runTest('offline bundle integrity: local MediaPipe model & WASM exist and zero CDN/telemetry URLs in built bundle', () => {
    const modelPath = path.join(repoRoot, 'public', 'models', 'mediapipe', 'face_landmarker.task');
    assert.ok(fs.existsSync(modelPath), 'public/models/mediapipe/face_landmarker.task missing');
    assert.ok(fs.statSync(modelPath).size > 2_000_000, 'face_landmarker.task looks truncated');

    const trackerSrc = fs.readFileSync(path.join(repoRoot, 'src', 'faceTracker.ts'), 'utf8');
    assert.ok(!/https?:\/\//i.test(trackerSrc), 'faceTracker.ts must NOT contain any external HTTP(S) URLs');
    assert.ok(/audio:\s*false/.test(trackerSrc), 'faceTracker.ts must hard-lock audio: false');
    assert.ok(/delegate:\s*'CPU'/.test(trackerSrc), 'faceTracker.ts must use CPU delegate to avoid WebGL contention');

    // Verify built dist/assets/vision_bundle-*.js has zero ODML telemetry or gstatic CDN URLs
    const distAssetsDir = path.join(repoRoot, 'dist', 'assets');
    if (fs.existsSync(distAssetsDir)) {
      const visionFiles = fs.readdirSync(distAssetsDir).filter((f) => f.startsWith('vision_bundle-') && f.endsWith('.js'));
      assert.ok(visionFiles.length > 0, 'built dist/assets/vision_bundle-*.js missing');
      for (const vf of visionFiles) {
        const built = fs.readFileSync(path.join(distAssetsDir, vf), 'utf8');
        assert.ok(!built.includes('odml.pa.googleapis.com'), `${vf} still contains odml.pa.googleapis.com telemetry URL!`);
        assert.ok(!built.includes('gstatic.com/mediapipe'), `${vf} still contains gstatic.com CDN URL!`);
      }
    }
  });

  console.log(`\nResult: ${passed} passed, ${failures.length} failed.\n`);
  if (failures.length > 0) {
    process.exitCode = 1;
  }
} finally {
  try {
    fs.unlinkSync(tmpFile);
  } catch {
    // ignore cleanup errors
  }
}
