// Finds where each foot really points by outlining the leg and shoe, then keeping the shoe.
// The body tracker's own toe point is too rough to judge foot angle, so it is only a hint here.
import { loadModels, build } from './models.js';
const SIZE = 384;   // pixels per side of the zoomed picture of one foot
const GRID = 128;   // resolution used when measuring the outline
const REACH = 0.95; // half-width of that picture, in shin lengths

export async function createFootFinder() {
  const { lib, files, shoes } = await loadModels();
  const seg = await build(lib.InteractiveSegmenter, files, {
    baseOptions: { modelAssetBuffer: shoes }, outputCategoryMask: false, outputConfidenceMasks: true,
  });
  const canvas = new OffscreenCanvas(SIZE, SIZE), g = canvas.getContext('2d', { willReadFrequently: true });

  const outline = (source, own, other, shank) => {
    const R = shank * REACH, cx = (own.heel.x + own.ankle.x) / 2, cy = (own.heel.y + own.ankle.y) / 2 + shank * 0.05;
    g.fillStyle = '#777'; g.fillRect(0, 0, SIZE, SIZE);
    g.drawImage(source, cx - R, cy - R, 2 * R, 2 * R, 0, 0, SIZE, SIZE);
    const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    const body = new Uint8Array(GRID * GRID);
    for (const p of [mix(own.heel, own.ankle, 0.2), mix(own.heel, own.toe, 0.8)]) {
      const kp = { x: Math.min(0.99, Math.max(0.01, (p.x - cx + R) / (2 * R))), y: Math.min(0.99, Math.max(0.01, (p.y - cy + R) / (2 * R))) };
      const res = seg.segment(canvas, { keypoint: kp }), m = res.confidenceMasks[res.confidenceMasks.length - 1];
      const d = m.getAsFloat32Array(), kx = m.width / GRID, ky = m.height / GRID;
      const add = new Uint8Array(GRID * GRID); let n = 0;
      for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++)
        if (d[Math.floor((y + 0.5) * ky) * m.width + Math.floor((x + 0.5) * kx)] > 0.45) { add[y * GRID + x] = 1; n++; }
      res.close?.();
      // Skip a pass that grabbed the ground: it covers most of the picture or misses the ankle.
      const ax = Math.round((own.ankle.x - cx + R) / (2 * R) * GRID), ay = Math.round((own.ankle.y - cy + R) / (2 * R) * GRID);
      let hit = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) hit += add[(ay + dy) * GRID + ax + dx] || 0;
      if (hit > 20 && n < GRID * GRID * 0.6) for (let i = 0; i < add.length; i++) body[i] |= add[i];
    }
    const unit = 2 * R / GRID; // video pixels per grid cell
    const to = p => ({ x: (p.x - cx + R) / unit, y: (p.y - cy + R) / unit }), from = p => ({ x: p.x * unit + cx - R, y: p.y * unit + cy - R });
    const conv = l => ({ knee: to(l.knee), ankle: to(l.ankle), heel: to(l.heel) });
    return shoe(body, conv(own), conv(other), shank / unit, from);
  };
  return {
    find: (source, frame, shank) => ({ L: outline(source, frame.L, frame.R, shank), R: outline(source, frame.R, frame.L, shank) }),
    close: () => seg.close(),
  };
}

const lineX = (a, b, y) => a.x + (b.x - a.x) * ((y - a.y) / ((b.y - a.y) || 1));
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / ((dx * dx + dy * dy) || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};

function shoe(body, own, other, S, from) {
  // Legs get wider towards the calf, so the hidden zone widens with height.
  const inLeg = (p, l, half) => p.y < l.ankle.y + 0.02 * S && Math.abs(p.x - lineX(l.knee, l.ankle, p.y)) < (half + 0.3 * (l.ankle.y - p.y) / S) * S;
  const theirs = p => segDist(p, own.ankle, own.heel) > segDist(p, other.ankle, other.heel);
  const hidden = p => inLeg(p, own, 0.15) || inLeg(p, other, 0.2) || theirs(p);
  const inRange = p => p.y > own.ankle.y - 0.42 * S && segDist(p, own.ankle, own.heel) < 0.85 * S;
  const ok = (x, y) => x >= 0 && y >= 0 && x < GRID && y < GRID && body[y * GRID + x] && inRange({ x, y }) && !hidden({ x, y });
  const seen = new Uint8Array(GRID * GRID), stack = [], blob = [];
  const start = { x: Math.round(own.heel.x), y: Math.round(own.heel.y) };
  for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
    const x = start.x + dx, y = start.y + dy;
    if (ok(x, y)) { seen[y * GRID + x] = 1; stack.push(x, y); }
  }
  while (stack.length) {
    const y = stack.pop(), x = stack.pop(); blob.push({ x, y });
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy;
      if (ok(X, Y) && !seen[Y * GRID + X]) { seen[Y * GRID + X] = 1; stack.push(X, Y); }
    }
  }
  const area = blob.length / (S * S);
  if (area < 0.04 || area > 0.6) return null;
  // Average the furthest few percent of the outline so one stray pixel can't tilt the line.
  const far = p => {
    const top = blob.map(q => ({ q, d: Math.hypot(q.x - p.x, q.y - p.y) })).sort((a, b) => b.d - a.d).slice(0, Math.max(5, Math.round(blob.length * 0.06)));
    return { x: top.reduce((a, b) => a + b.q.x, 0) / top.length, y: top.reduce((a, b) => a + b.q.y, 0) / top.length };
  };
  const toe = far(own.heel), back = far(toe);
  const crowded = Math.hypot(own.heel.x - other.heel.x, own.heel.y - other.heel.y) < 0.5 * S;

  // Cells for the shape fit: shoe, ground, or hidden by a leg. Positions are in shin lengths from the heel.
  const cells = [];
  for (let y = 0; y < GRID; y += 2) for (let x = 0; x < GRID; x += 2) {
    const p = { x, y };
    if (Math.abs(x - own.heel.x) > 0.95 * S || y < own.heel.y - 0.8 * S || y > own.heel.y + 0.35 * S || hidden(p)) continue;
    cells.push((x - own.heel.x) / S, (own.heel.y - y) / S, seen[y * GRID + x]);
  }
  const at = own.heel;
  return {
    toe: from(toe), heel: from(back), len: Math.hypot(toe.x - back.x, toe.y - back.y) / S, area, crowded,
    blob: blob.map(from), cells: Float32Array.from(cells),
    place: (x, y) => from({ x: at.x + x * S, y: at.y - y * S }),
  };
}

// --- Shape fit -------------------------------------------------------------
// A planted shoe is modelled as a rounded bar lying on the ground, seen from a camera
// that looks down at it. `squash` is how flattened the ground looks from that height.
const rad = d => d * Math.PI / 180;
function overlap(cells, m, deg, bx, by, step) {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)), { L, w, squash, tall } = m;
  let both = 0, either = 0;
  for (let i = 0; i < cells.length; i += 3 * step) {
    const u = cells[i] - bx, v = cells[i + 1] - by, on = cells[i + 2];
    let inside = 0;
    for (let k = 0; k < 3 && !inside; k++) {
      const y = (v - tall * k / 2) / squash, along = u * s + y * c, across = u * c - y * s;
      const past = along < w ? w - along : along > L - w ? along - (L - w) : 0;
      if (past * past + across * across < w * w) inside = 1;
    }
    both += inside & on; either += inside | on;
  }
  return either ? both / either : 0;
}

function bestFit(cells, m, degs, offs, step) {
  let best = { score: -1 };
  for (const by of offs) for (const bx of offs) for (const deg of degs) {
    const score = overlap(cells, m, deg, bx, by - 0.12, step);
    if (score > best.score) best = { score, deg, bx, by: by - 0.12 };
  }
  return best;
}
const range = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);

// Learn this person's shoe size and the camera height from a sample of planted frames.
// A phone held at chest height a few steps back sees the ground squashed to roughly 0.55,
// so heights far from that need clearly better evidence.
export function learnShoe(samples) {
  const degs = range(-60, 60, 10), offs = [-0.12, 0, 0.12];
  let best = { score: -1 };
  for (const squash of [0.35, 0.45, 0.55, 0.65, 0.8]) for (const L of [0.6, 0.7, 0.8]) for (const w of [0.13, 0.17]) for (const tall of [0.08, 0.18, 0.28]) {
    const m = { squash, L, w, tall };
    const fit = samples.reduce((a, c) => a + bestFit(c, m, degs, offs, 3).score, 0) / samples.length;
    const score = fit - 0.8 * (squash - 0.55) ** 2;
    if (score > best.score) best = { ...m, score, fit };
  }
  return best;
}

export function fitShoe(foot, m) {
  const f = bestFit(foot.cells, m, range(-66, 66, 4), range(-0.16, 0.16, 0.08), 1);
  const fine = bestFit(foot.cells, m, range(f.deg - 4, f.deg + 4, 1), [f.bx - 0.03, f.bx, f.bx + 0.03], 1);
  const r = fine.score > f.score ? fine : f, y0 = r.by + m.tall / 2;
  return {
    deg: r.deg, score: r.score,
    heel: foot.place(r.bx, y0),
    toe: foot.place(r.bx + m.L * Math.sin(rad(r.deg)), y0 + m.L * Math.cos(rad(r.deg)) * m.squash),
  };
}
