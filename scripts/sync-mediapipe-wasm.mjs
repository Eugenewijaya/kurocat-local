import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dstDir = path.join(rootDir, 'public', 'models', 'mediapipe');

const FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

fs.mkdirSync(dstDir, { recursive: true });
for (const file of FILES) {
  const src = path.join(srcDir, file);
  const dst = path.join(dstDir, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing MediaPipe WASM asset: ${src}. Run npm ci first.`);
  }
  const srcStat = fs.statSync(src);
  const needsCopy =
    !fs.existsSync(dst) ||
    fs.statSync(dst).size !== srcStat.size ||
    fs.statSync(dst).mtimeMs < srcStat.mtimeMs;
  if (needsCopy) {
    fs.copyFileSync(src, dst);
  }
}

const modelPath = path.join(dstDir, 'face_landmarker.task');
if (!fs.existsSync(modelPath)) {
  throw new Error(`Missing bundled offline model: ${modelPath}`);
}
