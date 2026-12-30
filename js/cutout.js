// Cuts the legs out of a frame, so what is drawn on the floor can run behind them.
import { loadModels, build } from './models.js';

const SIZE = 384, REACH = 1.7; // pixels per side, and how many shins it reaches to each side
let tool = null;
const open = () => tool ??= (async () => {
  const { lib, files, shoes } = await loadModels(), canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE;
  return { canvas, g: canvas.getContext('2d', { willReadFrequently: true }), seg: await build(lib.InteractiveSegmenter, files, { baseOptions: { modelAssetBuffer: shoes }, outputCategoryMask: false, outputConfidenceMasks: true }) };
})().catch(err => { console.warn(err); tool = null; return null; });
const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

const kept = new WeakMap(), MOST = 50; // the latest cutouts of every clip, so going back over a step doesn't make them again
const keep = (own, key, got) => { own.set(key, got); if (own.size > MOST) own.delete(own.keys().next().value); return got; };
// `source` is the video or a picture of it, of any size, and has to show frame `i`. Gives a see-through picture and where it goes in the video, or nothing if it can't be made.
export async function cutout(A, source, i, foot) {
  const own = kept.get(A) ?? kept.set(A, new Map()).get(A), key = i + foot, p = A.frames[i].pts; if (own.has(key)) return own.get(key);
  const t = await open(); if (!t || !p) return null;
  const { canvas, g, seg } = t, a = A.legs[foot][i], b = A.legs[foot === 'L' ? 'R' : 'L'][i], [heel, toe] = foot === 'L' ? [p[29], p[31]] : [p[30], p[32]], c = mix(a.knee, a.ankle, 0.5), R = REACH * A.legs.size[i];
  g.fillStyle = '#777'; g.fillRect(0, 0, SIZE, SIZE); g.drawImage(source, (R - c.x) / (2 * R) * SIZE, (R - c.y) / (2 * R) * SIZE, A.W / (2 * R) * SIZE, A.H / (2 * R) * SIZE);
  const out = document.createElement('canvas'); out.width = out.height = SIZE; const o = out.getContext('2d'), all = o.createImageData(SIZE, SIZE), within = v => Math.min(0.99, Math.max(0.01, v));
  try {
    for (const q of [mix(a.knee, a.ankle, 0.55), mix(b.knee, b.ankle, 0.55), mix(heel, toe, 0.4)]) {
      const res = seg.segment(canvas, { keypoint: { x: within((q.x - c.x + R) / (2 * R)), y: within((q.y - c.y + R) / (2 * R)) } }), m = res.confidenceMasks.at(-1), d = m.getAsFloat32Array(), w = m.width, h = m.height;
      let n = 0; for (const v of d) if (v > 0.5) n++;
      if (n < 0.6 * d.length) for (let y = 0; y < SIZE; y++) for (let x = 0, row = Math.floor((y + 0.5) * h / SIZE) * w; x < SIZE; x++) { const v = (d[row + Math.floor((x + 0.5) * w / SIZE)] - 0.3) * 637, k = (y * SIZE + x) * 4 + 3; if (v > all.data[k]) all.data[k] = v; } // one that covers most of the picture has grabbed the ground
      res.close?.();
    }
  } catch (err) { console.warn(err); return null; }
  o.putImageData(all, 0, 0);
  const got = { img: out, x: c.x - R, y: c.y - R, size: 2 * R }; return keep(own, key, got);
}
