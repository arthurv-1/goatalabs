// Works out which way the person faces in every frame, so only the parts where they walk away
// from the camera get scored. Turning, side views and walking towards the camera are left out.
const STEP = 15, N = 360 / STEP;                 // the body can face any of these directions, 0 is straight away
const COS = Array.from({ length: N }, (_, k) => Math.cos(k * STEP * Math.PI / 180));
const AWAY = 45;                                 // up to this far off still counts as walking away
const TURN = 450;                                // nobody spins faster than this many degrees a second
const share = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];

// From behind, the right shoulder and hip sit on the right of the picture. Side on, both sides line up.
// From the front they swap. The tracker sometimes swaps them for a moment all by itself, so this looks
// for the smoothest story over the whole clip: a real turn passes through a side view, a slip doesn't.
export function findFacing(frames, fps) {
  const wide = frames.map(({ pts: p, refilled }) => {
    if (!p || refilled) return null; // a pasted upper body says nothing new, so the frames around it decide
    const leg = (Math.hypot(p[23].x - p[27].x, p[23].y - p[27].y) + Math.hypot(p[24].x - p[28].x, p[24].y - p[28].y)) / 2;
    return [(p[12].x - p[11].x) / leg, (p[24].x - p[23].x) / leg];
  });
  const full = [[0.45, 0.8], [0.2, 0.4]].map(([lo, hi], k) => Math.min(hi, Math.max(lo, share(wide.filter(Boolean).map(w => Math.abs(w[k])).sort((a, b) => a - b), 0.85) ?? lo)));
  const cost = (w, s) => w ? w.reduce((a, v, k) => a + Math.min(4, ((v / full[k] - COS[s]) / 0.3) ** 2), 0) : 0;
  const reach = Math.max(1, Math.round(TURN / fps / STEP)), back = [];
  let sum = COS.map((_, s) => cost(wide[0], s));
  for (let i = 1; i < wide.length; i++) {
    const from = [];
    sum = COS.map((_, s) => {
      let best = Infinity;
      for (let d = -reach; d <= reach; d++) { const q = (s + d + N) % N, c = sum[q] + 2 * Math.abs(d); if (c < best) { best = c; from[s] = q; } }
      return best + cost(wide[i], s);
    });
    back.push(from);
  }
  const off = new Array(wide.length);
  for (let i = wide.length - 1, s = sum.indexOf(Math.min(...sum)); i >= 0; i--) { off[i] = Math.min(s, N - s) * STEP; if (i) s = back[i - 1][s]; }
  return off;
}

// Moments where the person couldn't be followed for so long that a step may have gone missing.
export function findBlanks(frames, fps) {
  const blank = frames.map(() => false);
  for (let i = 0; i < frames.length;) { let j = i; while (j < frames.length && !frames[j].pts) j++; if (j - i > 0.35 * fps) blank.fill(true, i, j); i = Math.max(j, i + 1); }
  return blank;
}

// The stretches worth scoring. A clip filmed from behind the whole way stays in one piece.
export function findRuns(off, blank, fps) {
  const runs = [];
  off.forEach((d, i) => { if (d > AWAY || blank[i]) return; const r = runs.at(-1); if (r && r.to === i - 1) r.to = i; else runs.push({ from: i, to: i }); });
  const used = runs.reduce((a, r) => a + r.to - r.from + 1, 0);
  return off.length - used < 0.4 * fps ? [{ from: 0, to: off.length - 1 }] : runs.filter(r => r.to - r.from + 1 >= 0.8 * fps);
}
