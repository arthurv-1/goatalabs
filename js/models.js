// Downloads the tracking library and both models, reports real progress, and keeps the big
// files in the browser so later visits start straight away.
import { CantRead } from './errors.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS = 'https://storage.googleapis.com/mediapipe-models';
const FILES = {
  pose: { url: `${MODELS}/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task`, size: 30664242 },
  shoes: { url: `${MODELS}/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite`, size: 6227884 },
};
const WASM_SIZE = 9423986;
const STORE = 'walk-check-models-1';

// Private windows can refuse storage, so saving is a bonus and never a requirement.
const store = async () => { try { return await caches.open(STORE); } catch { return null; } };

async function download(url, onBytes, signal) {
  const kept = await store(), hit = await kept?.match(url).catch(() => null);
  if (hit) { const all = new Uint8Array(await hit.arrayBuffer()); onBytes(all.length, true); return all; }
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  const reader = res.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length; onBytes(n, false);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  await kept?.put(url, new Response(all)).catch(() => {});
  return all;
}

let ready = null;
// onProgress gets megabytes so far, megabytes in total, and whether it all came from this device.
export function loadModels(onProgress = () => {}, signal) {
  ready ??= (async () => {
    const lib = await import(`${CDN}/vision_bundle.mjs`);
    const files = await lib.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    const want = [FILES.pose, FILES.shoes, { url: files.wasmBinaryPath, size: WASM_SIZE }];
    const got = want.map(() => 0), kept = want.map(() => true), total = want.reduce((a, w) => a + w.size, 0);
    const [pose, shoes, wasm] = await Promise.all(want.map((w, k) => download(w.url, (n, saved) => {
      got[k] = Math.min(n, w.size); kept[k] = saved;
      onProgress(got.reduce((a, b) => a + b, 0) / 1e6, total / 1e6, kept.every(Boolean));
    }, signal)));
    return { lib, pose, shoes, files: { ...files, wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) } };
  })().catch(e => {
    ready = null;
    throw signal?.aborted ? new CantRead('cancelled') : new CantRead('model', e);
  });
  return ready;
}

// Try the graphics chip first, then fall back to the processor.
export async function build(Task, files, options) {
  const make = delegate => Task.createFromOptions(files, { ...options, baseOptions: { ...options.baseOptions, delegate } });
  try { return await make('GPU'); } catch { /* no usable graphics chip */ }
  try { return await make('CPU'); } catch (e) { throw new CantRead('tracker', e); }
}
