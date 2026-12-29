// Finds where each foot really points by outlining the leg and shoe, then fitting a shoe to what shows.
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
  const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });

  // Outlines whatever is under each point, and drops an outline that grabbed the ground: it covers
  // most of the picture or misses the ankle.
  const outlines = (source, own, shank, points) => {
    const R = shank * REACH, cx = (own.heel.x + own.ankle.x) / 2, cy = (own.heel.y + own.ankle.y) / 2 + shank * 0.05, masks = [];
    g.fillStyle = '#777'; g.fillRect(0, 0, SIZE, SIZE);
    g.drawImage(source, cx - R, cy - R, 2 * R, 2 * R, 0, 0, SIZE, SIZE);
    for (const p of points) {
      const kp = { x: Math.min(0.99, Math.max(0.01, (p.x - cx + R) / (2 * R))), y: Math.min(0.99, Math.max(0.01, (p.y - cy + R) / (2 * R))) };
      const res = seg.segment(canvas, { keypoint: kp }), m = res.confidenceMasks[res.confidenceMasks.length - 1];
      const d = m.getAsFloat32Array(), kx = m.width / GRID, ky = m.height / GRID;
      const add = new Uint8Array(GRID * GRID); let n = 0;
      for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++)
        if (d[Math.floor((y + 0.5) * ky) * m.width + Math.floor((x + 0.5) * kx)] > 0.45) { add[y * GRID + x] = 1; n++; }
      res.close?.();
      const ax = Math.round((own.ankle.x - cx + R) / (2 * R) * GRID), ay = Math.round((own.ankle.y - cy + R) / (2 * R) * GRID);
      let hit = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) hit += add[(ay + dy) * GRID + ax + dx] || 0;
      masks.push(hit > 20 && n < GRID * GRID * 0.6 ? add : null);
    }
    const unit = 2 * R / GRID; // video pixels per grid cell
    const to = p => ({ x: (p.x - cx + R) / unit, y: (p.y - cy + R) / unit }), from = p => ({ x: p.x * unit + cx - R, y: p.y * unit + cy - R });
    return { masks, S: shank / unit, to, from };
  };
  const vote = (masks, need) => masks[0].map((_, i) => masks.reduce((a, m) => a + m[i], 0) >= need ? 1 : 0);
  const spots = own => [mix(own.heel, own.ankle, 0.2), mix(own.heel, own.toe, 0.8)];
  return {
    // A foot in the air: the whole outline, to see how the sole tilts.
    lifted(source, own, other, shank) {
      const { masks, S, to, from } = outlines(source, own, shank, spots(own)), body = new Uint8Array(GRID * GRID);
      for (const m of masks) if (m) for (let i = 0; i < body.length; i++) body[i] |= m[i];
      const conv = l => ({ knee: to(l.knee), ankle: to(l.ankle), heel: to(l.heel) });
      return shoe(body, conv(own), conv(other), S, from);
    },
    // A foot on the ground: only what most of the outlines agree on, kept for the shoe fit below.
    planted(source, own, other, shank) {
      const { masks, S, to, from } = outlines(source, own, shank, [...spots(own), { x: own.heel.x, y: own.heel.y + 0.09 * shank }]), got = masks.filter(Boolean);
      if (!got.length) return null;
      let body = vote(got, got.length > 1 ? 2 : 1);
      // Hard sunlight glues the shadow to the shoe, and then the outlines disagree. Asking for the leg instead leaves the
      // shadow out, but that only counts when the shoe came along with it: a sock often splits the two.
      const heel = to(own.heel), low = m => { let n = 0; for (let y = Math.max(0, Math.round(to(own.ankle).y)); y < GRID; y++) for (let x = Math.max(0, Math.round(heel.x - 0.5 * S)); x < Math.min(GRID, heel.x + 0.5 * S); x++) n += m[y * GRID + x]; return n; };
      const sizes = got.map(low); if (Math.max(...sizes) > 1.25 * Math.min(...sizes)) {
        const leg = outlines(source, own, shank, [own.ankle, mix(own.ankle, own.knee, 0.4)]).masks, clean = [masks[0], ...leg].filter(Boolean);
        if (clean.length > 1) {
          const c = vote(clean, 2), side = Math.round(0.15 * S), end = m => { for (let y = GRID - 1; y >= 0; y--) for (let x = Math.max(0, Math.round(heel.x) - side); x <= Math.min(GRID - 1, Math.round(heel.x) + side); x++) if (m[y * GRID + x]) return y; return -1; };
          if (masks[0] && end(c) >= end(masks[0]) - 0.05 * S && low(body) > 1.12 * low(c)) body = c;
        }
      }
      const conv = l => Object.fromEntries(['knee', 'ankle', 'heel', 'toe'].map(k => [k, to(l[k])]));
      return { body, own: conv(own), other: conv(other), S, from, frame: { from: to({ x: 0, y: 0 }), to: to({ x: source.videoWidth, y: source.videoHeight }) } };
    },
    close: () => seg.close(),
  };
}

const lineX = (a, b, y) => a.x + (b.x - a.x) * ((y - a.y) / ((b.y - a.y) || 1));
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / ((dx * dx + dy * dy) || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};

// The two ends of a shoe in the air, once the leg is cut away.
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
  return { toe: from(toe), heel: from(back), len: Math.hypot(toe.x - back.x, toe.y - back.y) / S };
}

// --- Shoe fit ---------------------------------------------------------------
// A planted shoe is modelled as a rounded wedge lying on the ground, narrower at the heel, seen by a camera
// that looks down at it. `squash` is how flattened the ground looks from that height. The model is turned
// and moved until it covers the outline. Places where a leg or the other foot is in the way count for nothing,
// and neither do the sock and ankle: they always look straight, whatever the shoe does.
const rad = d => d * Math.PI / 180, middle = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : NaN; };
const DEG = Array.from({ length: 33 }, (_, i) => -64 + 4 * i), ND = DEG.length;
const CELL = 0.02, HALF = 65, ROW = 2 * HALF + 1; // the model is drawn once on this fine grid, then only looked up
const steps = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);
const SIDEWAYS = steps(-0.16, 0.16, 0.04), UPWARDS = steps(-0.36, 0.04, 0.04), COARSE = [steps(-0.16, 0.16, 0.08), steps(-0.36, 0.04, 0.08)];

// Half the width of the leg just above the ankle. Low in the range, because two legs side by side look like one wide leg.
function legWidth(views) {
  const all = [];
  for (const { body, own, S } of views) for (const h of [0.2, 0.26, 0.32]) {
    const y = Math.round(own.ankle.y - h * S), x = Math.round(lineX(own.knee, own.ankle, y));
    if (y < 0 || y >= GRID || x < 0 || x >= GRID || !body[y * GRID + x]) continue;
    let a = x, b = x;
    while (a > 0 && body[y * GRID + a - 1]) a--;
    while (b < GRID - 1 && body[y * GRID + b + 1]) b++;
    if (a > 0 && b < GRID - 1 && (b - a) / S < 0.42) all.push((b - a) / 2 / S);
  }
  all.sort((a, b) => a - b);
  return Math.min(0.14, Math.max(0.07, all.length ? all[Math.floor(all.length / 4)] : 0.1));
}

// What is known around one foot: shoe or not shoe, measured from the heel in shin lengths.
function known({ body, own, other, S, frame }, half) {
  const u = [], v = [], on = [], cut = (l, wide, y) => (half + wide + 0.12 * Math.max(0, (l.ankle.y - y) / S)) * S;
  for (let y = 0; y < GRID; y += 2) for (let x = 0; x < GRID; x += 2) {
    if (Math.abs(x - own.heel.x) >= 0.8 * S || y <= own.heel.y - 0.6 * S || y >= own.heel.y + 0.42 * S) continue;
    if (x < frame.from.x || y < frame.from.y || x > frame.to.x || y > frame.to.y) continue;
    const p = { x, y };
    if (y < own.heel.y - 0.06 * S && Math.abs(x - lineX(own.knee, own.ankle, Math.min(y, own.ankle.y))) < cut(own, 0.03, y)) continue;
    if (y < other.ankle.y && Math.abs(x - lineX(other.knee, other.ankle, y)) < cut(other, 0.05, y)) continue;
    const theirs = segDist(p, other.ankle, other.heel);
    if (theirs < 0.17 * S || segDist(p, other.heel, other.toe) < 0.17 * S || segDist(p, own.ankle, own.heel) > theirs) continue;
    u.push((x - own.heel.x) / S); v.push((own.heel.y - y) / S); on.push(body[y * GRID + x]);
  }
  return { u: Float32Array.from(u), v: Float32Array.from(v), on: Uint8Array.from(on), n: on.reduce((a, b) => a + b, 0), S, apart: Math.hypot(own.heel.x - other.heel.x, own.heel.y - other.heel.y) / S };
}

function draw({ L, heel, ball, squash, tall }) {
  const T = new Uint8Array(ROW * ROW * ND), dirs = DEG.map(d => [Math.sin(rad(d)), Math.cos(rad(d))]), body = L - heel - ball;
  for (let j = 0; j < ROW; j++) for (let i = 0; i < ROW; i++) {
    const u = (i - HALF) * CELL, v = (j - HALF) * CELL, o = (j * ROW + i) * ND;
    for (let d = 0; d < ND; d++) for (let k = 0; k < 3; k++) {
      const y = (v - tall * k / 2) / squash, [s, c] = dirs[d], along = u * s + y * c, across = u * c - y * s, t = Math.min(1, Math.max(0, (along - heel) / body)), r = heel + (ball - heel) * t, past = along - heel - body * t;
      if (past * past + across * across < r * r) { T[o + d] = 1; break; }
    }
  }
  return T;
}

// For every angle, how well the model can be made to cover the outline (1 is perfect), and where it then sits.
function match(cell, T, xs, ys, usual, pull = 0) {
  if (cell.n < 12) return null;
  const best = new Float32Array(ND).fill(-1), x = new Float32Array(ND), y = new Float32Array(ND), both = new Int32Array(ND), all = new Int32Array(ND), { u, v, on, n } = cell;
  for (const by of ys) for (const bx of xs) {
    both.fill(0); all.fill(0);
    for (let q = 0; q < u.length; q++) {
      const i = Math.round((u[q] - bx) / CELL) + HALF, j = Math.round((v[q] - by) / CELL) + HALF;
      if (i < 0 || j < 0 || i >= ROW || j >= ROW) continue;
      const o = (j * ROW + i) * ND, w = on[q];
      for (let d = 0; d < ND; d++) { const t = T[o + d]; all[d] += t; both[d] += t & w; }
    }
    const far = usual ? pull * (((bx - usual.x) / 0.1) ** 2 + ((by - usual.y) / 0.1) ** 2) : 0;
    for (let d = 0; d < ND; d++) { const s = both[d] / Math.max(1, all[d] + n - both[d]) - far; if (s > best[d]) { best[d] = s; x[d] = bx; y[d] = by; } }
  }
  let top = 0; for (let d = 1; d < ND; d++) if (best[d] > best[top]) top = d;
  return { best, x, y, top, score: best[top] };
}

// Learns this person's shoe and the camera height from a sample of frames. A phone held at chest height a few
// steps back sees the ground squashed to about half, and a shoe is about 2.7 times as long as it is wide,
// so anything far from that needs clearly better evidence. Several sizes usually fit about equally well, and
// betting on one makes the angle jump between browsers, so all the good ones are kept and share the vote.
async function learnShoes(cells, tick) {
  const tried = []; let k = 0;
  for (const L of [0.55, 0.65, 0.75, 0.85]) {
    await tick(k++ / 4);
    for (const ratio of [2.2, 2.7, 3.2]) for (const squash of [0.35, 0.45, 0.55, 0.65]) for (const tall of [0.05, 0.12]) {
      const ball = L / 2 / ratio, m = { L, heel: ball * 0.75, ball, squash, tall }, T = draw(m), got = cells.map(c => match(c, T, ...COARSE)?.score ?? 0);
      const score = got.reduce((a, b) => a + b, 0) / got.length - 0.5 * (squash - 0.5) ** 2 - 0.25 * Math.log(ratio / 2.7) ** 2;
      tried.push({ ...m, score });
    }
  }
  const top = tried.sort((a, b) => b.score - a.score).slice(0, 6).map(m => ({ ...m, share: Math.exp((m.score - tried[0].score) / 0.005) })).filter(m => m.share > 0.05), all = top.reduce((a, m) => a + m.share, 0);
  return top.map(m => ({ ...m, share: m.share / all }));
}

// `stances` lists the frames each foot spends flat on the ground: { foot, frames }. `views` holds planted() results by frame.
// Gives back the shoe, and a function that reads one stance once the walking direction is known.
export async function fitFeet(stances, views, tick) {
  const seen = stances.flatMap(s => s.frames.map(i => ({ i, foot: s.foot, view: views[i]?.[s.foot] }))).filter(q => q.view), half = legWidth(seen.filter((_, k) => k % 2 === 0).map(q => q.view));
  for (const q of seen) q.cell = known(q.view, half);
  const clear = seen.filter(q => q.cell.n >= 12 && q.cell.apart > 0.45), every = Math.max(1, clear.length / 24);
  // The feet have to be seen side by side now and then, or their shape can't be learned at all.
  if (clear.length < 4) return null;
  const some = Array.from({ length: Math.min(24, clear.length) }, (_, k) => clear[Math.floor(k * every)].cell), shoes = await learnShoes(some, tick), out = { L: -1, R: 1 };
  // The tracker's heel point sits a little off the real heel, always the same way, so that is learned too.
  const models = shoes.map(shoe => {
    const T = draw(shoe), free = seen.filter((_, k) => k % 2 === 0).map(q => ({ q, m: match(q.cell, T, ...COARSE) })).filter(({ m }) => m?.score > 0.7);
    const aside = Math.min(0.02, Math.max(-0.1, middle(free.map(({ q, m }) => m.x[m.top] * out[q.foot])) || 0)), up = middle(free.map(({ m }) => m.y[m.top]));
    return { shoe, T, usual: f => ({ x: aside * out[f], y: Number.isFinite(up) ? up : -0.1 }) };
  });

  const readWith = ({ shoe, T, usual }, { foot, frames }, heading) => {
    const o = out[foot], good = [];
    for (const q of seen) {
      if (q.foot !== foot || !frames.includes(q.i) || !heading.trust(q.i)) continue;
      const m = match(q.cell, T, SIDEWAYS, UPWARDS, usual(foot), 0.06); if (!(m?.score > 0.55)) continue;
      // The back of the shoe has to be in view, or the model can hang on to the toes the wrong way round.
      let heel = 0; for (let k = 0; k < q.cell.u.length; k++) if ((q.cell.u[k] - m.x[m.top]) ** 2 + (q.cell.v[k] - m.y[m.top] - shoe.heel * shoe.squash) ** 2 < shoe.heel ** 2) heel++;
      heel *= 4 / (q.cell.S ** 2 * Math.PI * shoe.heel ** 2);
      if (heel > 0.25) good.push({ ...q, m, heel, way: heading.at(q.i) });
    }
    if (good.length < 3 || middle(good.map(q => q.heel)) < 0.5) return null;
    // A planted foot keeps its angle, so all its frames vote on one answer together.
    const at = (m, deg) => { const k = Math.min(ND - 1, Math.max(0, (deg - DEG[0]) / 4)), a = Math.floor(k), b = Math.min(ND - 1, a + 1); return m.best[a] + (m.best[b] - m.best[a]) * (k - a); };
    const angles = steps(-44, 64, 1), total = angles.map(v => good.reduce((a, q) => a + at(q.m, v * o + q.way), 0) / good.length), top = Math.max(...total), near = angles.map((v, k) => ({ v, w: total[k] - top + 0.03 })).filter(q => q.w > 0);
    // Too blurry to tell one angle from another, or nothing fits: no answer is better than a wrong one.
    if (top < 0.6 || near.at(-1).v - near[0].v > 18) return null;
    const v = near.reduce((a, q) => a + q.v * q.w, 0) / near.reduce((a, q) => a + q.w, 0);
    return { shoe, good, v, score: top };
  };
  const read = (stance, heading) => {
    const got = models.map(m => readWith(m, stance, heading)).filter(Boolean), sure = got.reduce((a, g) => a + g.shoe.share, 0);
    if (sure < 0.5) return null;
    const v = got.reduce((a, g) => a + g.v * g.shoe.share, 0) / sure, { shoe, good, score } = got[0], o = out[stance.foot];
    const fits = good.map(q => {
      const deg = v * o + q.way, k = Math.min(ND - 1, Math.max(0, Math.round((deg - DEG[0]) / 4))), x = q.m.x[k], y = q.m.y[k] + shoe.tall / 2, put = (a, b) => q.view.from({ x: q.view.own.heel.x + a * q.view.S, y: q.view.own.heel.y - b * q.view.S });
      return { i: q.i, own: (DEG[q.m.top] - q.way) * o, score: q.m.best[k], fit: { deg, score: q.m.best[k], heel: put(x, y), toe: put(x + shoe.L * Math.sin(rad(deg)), y + shoe.L * Math.cos(rad(deg)) * shoe.squash) } };
    });
    return { v, n: good.length, score, spread: middle(fits.map(f => Math.abs(f.own - v))), fits };
  };
  return { shoe: shoes[0], shoes, read };
}
