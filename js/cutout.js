// Cuts the legs out of a frame, so what is drawn on the floor can run behind them, and the whole person, so everything around
// them can be dimmed.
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
// `source` has to show frame `i`. Gives a see-through picture and where it goes in the video, or nothing if it can't be made.
export async function cutout(A, source, i, foot) {
  const own = kept.get(A) ?? kept.set(A, new Map()).get(A), key = i + foot, p = A.frames[i].pts; if (own.has(key)) return own.get(key);
  const t = await open(); if (!t || !p) return null;
  const { canvas, g, seg } = t, a = A.legs[foot][i], b = A.legs[foot === 'L' ? 'R' : 'L'][i], [heel, toe] = foot === 'L' ? [p[29], p[31]] : [p[30], p[32]], c = mix(a.knee, a.ankle, 0.5), R = REACH * A.legs.size[i];
  g.fillStyle = '#777'; g.fillRect(0, 0, SIZE, SIZE); g.drawImage(source, 0, 0, source.videoWidth, source.videoHeight, (R - c.x) / (2 * R) * SIZE, (R - c.y) / (2 * R) * SIZE, A.W / (2 * R) * SIZE, A.H / (2 * R) * SIZE);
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

const BODY = 512, PART = 320, edge = Object.assign(document.createElement('canvas'), { width: PART, height: PART }), piece = Object.assign(document.createElement('canvas'), { width: PART, height: PART });
// The body and the lower legs are cut out one after the other, the legs from closer up, since that is where people look.
export async function person(A, source, i) {
  const own = kept.get(A) ?? kept.set(A, new Map()).get(A), key = `${i}all`, p = A.frames[i].pts; if (own.has(key)) return own.get(key);
  const t = await open(); if (!t || !p) return null;
  const { canvas, g, seg } = t, S = A.legs.size[i] ?? A.legs.shank, out = document.createElement('canvas'); out.width = out.height = BODY; const o = out.getContext('2d'), e = edge.getContext('2d', { willReadFrequently: true }), q = piece.getContext('2d'); let any = false;
  // A square around some of the points, as far as they are in the picture.
  const around = (list, room) => { const xs = list.map(n => Math.min(A.W, Math.max(0, p[n].x))), ys = list.map(n => Math.min(A.H, Math.max(0, p[n].y))), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), size = Math.max(x1 - x0, y1 - y0, S) + room * S; return { x: (x0 + x1 - size) / 2, y: (y0 + y1 - size) / 2, size }; };
  const whole = around(p.map((_, n) => n), 1), wide = Math.max(Math.abs(p[11].x - p[12].x), Math.abs(p[23].x - p[24].x), 0.5 * S), neck = mix(p[11], p[12], 0.5), hips = mix(p[23], p[24], 0.5), ends = (a, b, k) => [p[a], mix(p[a], p[b], k)];
  // `limbs` is how far the body reaches around its own points: an outline that goes far past it has grabbed the ground.
  const add = (box, limbs, points) => {
    g.fillStyle = '#777'; g.fillRect(0, 0, SIZE, SIZE); g.drawImage(source, 0, 0, source.videoWidth, source.videoHeight, -box.x / box.size * SIZE, -box.y / box.size * SIZE, A.W / box.size * SIZE, A.H / box.size * SIZE);
    const k = PART / box.size; e.clearRect(0, 0, PART, PART); e.lineCap = 'round'; for (const [a, b, w] of limbs) { e.lineWidth = w * k; e.beginPath(); e.moveTo((a.x - box.x) * k, (a.y - box.y) * k); e.lineTo((b.x - box.x) * k + 0.1, (b.y - box.y) * k); e.stroke(); }
    const near = e.getImageData(0, 0, PART, PART).data, all = q.createImageData(PART, PART);
    for (const c of points.filter(c => c.x > 0 && c.y > 0 && c.x < A.W && c.y < A.H)) {
      const res = seg.segment(canvas, { keypoint: { x: (c.x - box.x) / box.size, y: (c.y - box.y) / box.size } }), m = res.confidenceMasks.at(-1), d = m.getAsFloat32Array(), w = m.width, h = m.height, at = (x, y) => d[Math.floor((y + 0.5) * h / PART) * w + Math.floor((x + 0.5) * w / PART)];
      let inside = 0, past = 0; for (let y = 0; y < PART; y += 2) for (let x = 0; x < PART; x += 2) if (at(x, y) > 0.5) near[(y * PART + x) * 4 + 3] ? inside++ : past++;
      // The legs' own outline may go on up the body, which is no mistake.
      if (inside && past < (box === whole ? 0.6 : 1.5) * inside) { any = true; for (let y = 0; y < PART; y++) for (let x = 0; x < PART; x++) { const j = (y * PART + x) * 4 + 3, v = Math.min(near[j], (at(x, y) - 0.42) * 700); if (v > all.data[j]) all.data[j] = v; } }
      res.close?.();
    }
    q.putImageData(all, 0, 0); const z = BODY / whole.size; o.imageSmoothingQuality = 'high'; o.drawImage(piece, (box.x - whole.x) * z, (box.y - whole.y) * z, box.size * z, box.size * z);
  };
  try {
    add(whole, [[neck, hips, wide * 1.7 + 0.3 * S], [p[0], neck, 1.1 * S], [...ends(23, 25, 0.85), 0.95 * S], [...ends(24, 26, 0.85), 0.95 * S], ...[[11, 13], [12, 14], [13, 15], [14, 16], [15, 19], [16, 20]].map(([a, b]) => [p[a], p[b], 0.6 * S])],
      [mix(p[11], p[23], 0.4), hips, mix(p[23], p[25], 0.5), mix(p[24], p[26], 0.5)]);
    add(around([25, 26, 27, 28, 29, 30, 31, 32], 0.9), [[25, 27, 0.62], [26, 28, 0.62], [27, 31, 0.62], [28, 32, 0.62], [29, 31, 0.62], [30, 32, 0.62]].map(([a, b, w]) => [p[a], p[b], w * S]),
      [mix(p[25], p[27], 0.55), mix(p[26], p[28], 0.55), mix(p[29], p[31], 0.4), mix(p[30], p[32], 0.4)]);
  } catch (err) { console.warn(err); return null; }
  return keep(own, key, any ? { img: out, ...whole } : null);
}
