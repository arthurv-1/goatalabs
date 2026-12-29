// Cleans up raw tracking: keeps left and right consistent, fills gaps, smooths.
const LEFT = { hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 };
const RIGHT = { hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 };
const PARTS = ['hip', 'knee', 'ankle', 'heel', 'toe'];
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Blank out single frames where the whole body jumps or changes size.
export function dropGlitches(frames) {
  const info = frames.map(f => f.pts && {
    x: (f.pts[23].x + f.pts[24].x) / 2, y: (f.pts[23].y + f.pts[24].y) / 2,
    leg: (dist(f.pts[23], f.pts[27]) + dist(f.pts[24], f.pts[28])) / 2,
  });
  const size = median(info.filter(Boolean).map(i => i.leg));
  const bad = info.map((q, i) => {
    if (!q) return false;
    const near = info.slice(Math.max(0, i - 4), i + 5).filter(Boolean), m = k => median(near.map(n => n[k]));
    return Math.hypot(q.x - m('x'), q.y - m('y')) > 0.2 * size || Math.abs(q.leg - m('leg')) > 0.25 * size;
  });
  bad.forEach((b, i) => { if (b) frames[i].pts = null; });
  return bad.filter(Boolean).length;
}

export function cleanLegs(frames) {
  const n = frames.length;
  const raw = frames.map(f => f.pts && {
    a: Object.fromEntries(PARTS.map(k => [k, f.pts[LEFT[k]]])),
    b: Object.fromEntries(PARTS.map(k => [k, f.pts[RIGHT[k]]])),
  });
  const shanks = raw.filter(Boolean).flatMap(r => [dist(r.a.knee, r.a.ankle), dist(r.b.knee, r.b.ankle)]);
  const shank = median(shanks);
  // From behind, the left leg is on the left of the picture. From the front it is flipped.
  const order = Math.sign(median(raw.filter(Boolean).map(r => r.b.hip.x - r.a.hip.x))) || 1;

  // Pick the left/right labelling that moves most smoothly over the whole clip.
  const mid = r => ({ x: (r.a.hip.x + r.b.hip.x) / 2, y: (r.a.hip.y + r.b.hip.y) / 2 });
  const rel = (leg, m, k) => ({ x: leg[k].x - m.x, y: leg[k].y - m.y });
  const unary = (r, s) => {
    const [l, q] = s ? [r.b, r.a] : [r.a, r.b];
    const bad = k => Math.max(0, -(q[k].x - l[k].x) * order / shank);
    return 1.2 * bad('knee') + 0.8 * bad('ankle') + (s ? 0.03 : 0);
  };
  const move = (r0, s0, r1, s1) => {
    const m0 = mid(r0), m1 = mid(r1);
    const [l0, q0] = s0 ? [r0.b, r0.a] : [r0.a, r0.b], [l1, q1] = s1 ? [r1.b, r1.a] : [r1.a, r1.b];
    let c = 0;
    for (const k of ['knee', 'ankle', 'heel']) c += dist(rel(l0, m0, k), rel(l1, m1, k)) + dist(rel(q0, m0, k), rel(q1, m1, k));
    return c / shank;
  };
  const idx = raw.map((r, i) => r ? i : -1).filter(i => i >= 0);
  let cost = [0, 1].map(s => unary(raw[idx[0]], s));
  const back = [];
  for (let j = 1; j < idx.length; j++) {
    const r0 = raw[idx[j - 1]], r1 = raw[idx[j]], next = [], from = [];
    for (const s of [0, 1]) {
      const c0 = cost[0] + move(r0, 0, r1, s), c1 = cost[1] + move(r0, 1, r1, s);
      from[s] = c0 <= c1 ? 0 : 1; next[s] = Math.min(c0, c1) + unary(r1, s);
    }
    back.push(from); cost = next;
  }
  const swap = new Array(n).fill(0);
  let s = cost[0] <= cost[1] ? 0 : 1;
  for (let j = idx.length - 1; j >= 0; j--) { swap[idx[j]] = s; if (j) s = back[j - 1][s]; }

  const legs = { L: [], R: [] };
  for (let i = 0; i < n; i++) {
    const r = raw[i];
    if (!r) { legs.L.push(null); legs.R.push(null); continue; }
    // Hips are never swapped: only the lower leg gets confused when legs cross.
    const pick = (own, other) => ({ hip: own.hip, ...Object.fromEntries(PARTS.slice(1).map(k => [k, (swap[i] ? other : own)[k]])) });
    const L = pick(r.a, r.b), R = pick(r.b, r.a);
    // Both legs collapsed onto one: trust the one the tracker is surer of.
    if (dist(L.ankle, R.ankle) < 0.1 * shank && dist(L.heel, R.heel) < 0.12 * shank) {
      const vis = q => q.ankle.v + q.heel.v + q.knee.v;
      if (vis(L) < vis(R)) L.lost = true; else R.lost = true;
    }
    legs.L.push(L); legs.R.push(R);
  }
  const out = {};
  for (const side of ['L', 'R']) out[side] = smoothLeg(legs[side], shank);
  // Tracking is least sure when one leg passes in front of the other, so say so frame by frame.
  for (let i = 0; i < n; i++) {
    const crossing = dist(out.L[i].ankle, out.R[i].ankle) < 0.35 * shank || dist(out.L[i].knee, out.R[i].knee) < 0.16 * shank;
    for (const side of ['L', 'R']) {
      const q = legs[side][i];
      out[side][i].sure = !!q && !out[side][i].guessed && !crossing && Math.min(q.knee.v ?? 1, q.ankle.v ?? 1) > 0.5;
    }
  }
  return { ...out, shank, order, swapped: swap.reduce((a, b) => a + b, 0) };
}

function smoothLeg(leg, shank) {
  const n = leg.length, res = Array.from({ length: n }, () => ({}));
  for (const k of PARTS) {
    const xs = leg.map(l => l && !l.lost ? { x: l[k].x, y: l[k].y } : null);
    // Drop single-frame jumps that a real leg can't make.
    for (let i = 1; i < n - 1; i++) {
      const a = xs[i - 1], b = xs[i], c = xs[i + 1];
      if (a && b && c && dist(b, { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }) > 0.35 * shank && dist(a, c) < 0.45 * shank) xs[i] = null;
    }
    const filled = fill(xs);
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, w = 0;
      for (let d = -1; d <= 1; d++) {
        const p = filled[Math.min(n - 1, Math.max(0, i + d))], q = d ? 1 : 2;
        x += p.x * q; y += p.y * q; w += q;
      }
      res[i][k] = { x: x / w, y: y / w };
      if (!xs[i]) res[i].guessed = true;
    }
  }
  return res;
}

function fill(a) {
  const known = a.map((p, i) => p ? i : -1).filter(i => i >= 0);
  return a.map((p, i) => {
    if (p) return p;
    const next = known.find(k => k > i), prev = known.findLast(k => k < i);
    if (prev === undefined) return a[next];
    if (next === undefined) return a[prev];
    const f = (i - prev) / (next - prev);
    return { x: a[prev].x + (a[next].x - a[prev].x) * f, y: a[prev].y + (a[next].y - a[prev].y) * f };
  });
}
