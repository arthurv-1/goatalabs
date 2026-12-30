// Outlines the leg and shoe in a zoomed picture of one foot. A foot on the ground is then measured in shoe.js, and one in the
// air in air.js.
import { loadModels, build } from './models.js';
import { GRID, lookAt } from './shoe.js';
const SIZE = 384;   // pixels per side of the zoomed picture of one foot

// `source` is always { picture, k }: a picture, and its size compared to the video.
export const SHARP = SIZE; // pixels that two shins should have in it
export async function createFootFinder() {
  const { lib, files, shoes } = await loadModels();
  const seg = await build(lib.InteractiveSegmenter, files, {
    baseOptions: { modelAssetBuffer: shoes }, outputCategoryMask: false, outputConfidenceMasks: true,
  });
  const canvas = new OffscreenCanvas(SIZE, SIZE), g = canvas.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });

  // Outlines whatever is under each point, in a picture around `at` that reaches `reach` shins to each side. `leg` says whether
  // it holds the ankle. One that doesn't, or covers most of the picture, may have grabbed the ground. `fine` adds a sharper edge.
  const outlines = ({ picture, k }, own, shank, points, { x: cx, y: cy }, reach, fine) => {
    const R = shank * reach, masks = [];
    g.fillStyle = '#777'; g.fillRect(0, 0, SIZE, SIZE);
    g.drawImage(picture, (cx - R) * k, (cy - R) * k, 2 * R * k, 2 * R * k, 0, 0, SIZE, SIZE);
    for (const p of points) {
      const kp = { x: Math.min(0.99, Math.max(0.01, (p.x - cx + R) / (2 * R))), y: Math.min(0.99, Math.max(0.01, (p.y - cy + R) / (2 * R))) };
      const res = seg.segment(canvas, { keypoint: kp }), m = res.confidenceMasks[res.confidenceMasks.length - 1];
      const d = m.getAsFloat32Array(), kx = m.width / GRID, ky = m.height / GRID;
      const add = new Uint8Array(GRID * GRID); let n = 0;
      for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++)
        if (d[Math.floor((y + 0.5) * ky) * m.width + Math.floor((x + 0.5) * kx)] > 0.45) { add[y * GRID + x] = 1; n++; }
      if (fine) add.part = shares(d, m.width, m.height);
      res.close?.();
      const ax = Math.round((own.ankle.x - cx + R) / (2 * R) * GRID), ay = Math.round((own.ankle.y - cy + R) / (2 * R) * GRID);
      let hit = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) hit += add[(ay + dy) * GRID + ax + dx] || 0;
      add.leg = hit > 20 && n < GRID * GRID * 0.6; masks.push(add);
    }
    const unit = 2 * R / GRID; // video pixels per grid cell
    return { masks, box: { cx, cy, R }, to: p => ({ x: (p.x - cx + R) / unit, y: (p.y - cy + R) / unit }) };
  };
  return {
    // A foot in the air: the whole outline, to see how the sole tilts.
    lifted(source, own, other, shank) {
      const { masks, to, box } = outlines(source, own, shank, [mix(own.heel, own.ankle, 0.2), mix(own.heel, own.toe, 0.8), mix(own.heel, own.toe, 0.4)], { x: (own.heel.x + own.ankle.x) / 2, y: (own.heel.y + own.ankle.y) / 2 + shank * 0.05 }, 0.95), join = ms => { const all = new Uint8Array(GRID * GRID); for (const m of ms) for (let i = 0; i < all.length; i++) all[i] |= m[i]; return all; };
      // Some outlines hold the shoe or just its sole, without the leg. That shows how it tilts far better than trousers do.
      const unit = 2 * box.R / GRID, high = to({ x: 0, y: own.ankle.y - 0.2 * shank }).y, alone = masks.filter(m => { let n = 0, up = 0; m.forEach((v, i) => { if (v) { n++; if (Math.floor(i / GRID) + 0.5 < high) up++; } }); const area = n * (unit / shank) ** 2; return area > 0.035 && area < 0.32 && up < 0.06 * n; });
      return { on: join(masks.slice(0, 2).filter(m => m.leg)), sole: alone.length ? join(alone) : null, X: x => Math.round(to({ x, y: 0 }).x), Y: y => Math.round(to({ x: 0, y }).y), own, other, S: shank };
    },
    // A foot on the ground: every outline as it is, because what to believe depends on the whole clip.
    planted(source, own, other, shank) {
      const { masks, box } = outlines(source, own, shank, [mix(own.heel, own.ankle, 0.2), mix(own.heel, own.toe, 0.8), mix(own.heel, own.toe, 0.4)], { x: (own.heel.x + own.ankle.x + own.toe.x) / 3, y: (own.heel.y + own.ankle.y + own.toe.y) / 3 }, 1, true);
      return lookAt({ masks, box, own, other, S: shank });
    },
    close: () => seg.close(),
  };
}

// How much of each grid cell the outline covers, from 0 to 1. That keeps the edge finer than the grid. It takes a surer
// pixel than above, because a soft edge makes a shoe look bigger than it is.
function shares(d, w, h) {
  const out = new Float32Array(GRID * GRID), kx = Math.max(1, Math.round(w / GRID)), ky = Math.max(1, Math.round(h / GRID));
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const X = Math.floor(x * w / GRID), Y = Math.floor(y * h / GRID); let n = 0;
    for (let b = 0; b < ky; b++) for (let a = 0; a < kx; a++) if (d[Math.min(h - 1, Y + b) * w + Math.min(w - 1, X + a)] > 0.6) n++;
    out[y * GRID + x] = n / (kx * ky);
  }
  return out;
}
