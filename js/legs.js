// Cleans up raw tracking: drops glitches, fills gaps, smooths.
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

// The two legs in every frame, smoothed and with the gaps filled, for drawing and for the outlines. `P` holds the body
// points of every frame, left and right already sorted out.
export function cleanLegs(P) {
  const n = P.length, legs = { L: [], R: [] }, pick = (p, at) => Object.fromEntries(PARTS.map(k => [k, p[at[k]]]));
  const shank = median(P.flatMap(p => p ? [LEFT, RIGHT].map(at => dist(p[at.knee], p[at.ankle])) : []));
  for (const p of P) {
    if (!p) { legs.L.push(null); legs.R.push(null); continue; }
    const L = pick(p, LEFT), R = pick(p, RIGHT);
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
  return { ...out, shank };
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
