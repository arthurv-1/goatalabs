// Splits the walk into steps and phases. A foot that is planted slides towards a camera
// following from behind, and a swinging foot moves away, so the gap between the heels
// peaks each time a new foot lands.
import { median } from './legs.js';

export const PHASES = [
  { id: 'land', name: 'Landing' },
  { id: 'load', name: 'Loaded' },
  { id: 'push', name: 'Push-off' },
  { id: 'flick', name: 'Heel flick' },
  { id: 'reach', name: 'Reach' },
];

export function findSteps(legs, fps) {
  const n = legs.L.length;
  const gap = legs.L.map((l, i) => (legs.R[i].heel.y - l.heel.y) / legs.shank);
  const half = Math.max(1, Math.round(fps * 0.06));
  const g = gap.map((_, i) => { let s = 0, c = 0; for (let d = -half; d <= half; d++) if (gap[i + d] !== undefined) { s += gap[i + d]; c++; } return s / c; });
  const sorted = [...g].sort((a, b) => a - b), span = sorted[Math.floor(n * 0.95)] - sorted[Math.floor(n * 0.05)];
  if (!(span > 0.15)) return { landings: [], g };
  // Walk along the curve, confirming a peak or dip once it reverses far enough.
  const need = span * 0.35, turns = [];
  let dir = 0, hi = 0, lo = 0;
  for (let i = 1; i < n; i++) {
    if (g[i] > g[hi]) hi = i;
    if (g[i] < g[lo]) lo = i;
    if (dir >= 0 && g[hi] - g[i] > need) { turns.push({ i: hi, foot: 'L' }); dir = -1; lo = i; }
    else if (dir <= 0 && g[i] - g[lo] > need) { turns.push({ i: lo, foot: 'R' }); dir = 1; hi = i; }
  }
  // Ends of the clip aren't real turning points.
  const landings = turns.filter(t => t.i > 1 && t.i < n - 2);
  // Two landings far closer together than the usual step are a wobble, not steps.
  for (let k = 1; k < landings.length;) {
    const usual = median(landings.slice(1).map((t, q) => t.i - landings[q].i));
    if (landings.length > 4 && landings[k].i - landings[k - 1].i < 0.5 * usual) { landings.splice(k - 1, 2); k = 1; } else k++;
  }
  const step = median(landings.slice(1).map((t, k) => t.i - landings[k].i));
  // Walking is steady, so a landing far off the rhythm is a tracking slip: use the midpoint.
  for (let k = 1; k < landings.length - 1; k++) {
    const mid = (landings[k - 1].i + landings[k + 1].i) / 2;
    if (Math.abs(landings[k].i - mid) > 0.15 * step && Math.abs(landings[k + 1].i - landings[k - 1].i - 2 * step) < 0.5 * step) landings[k].i = Math.round(mid);
  }
  return { landings, g, step: median(landings.slice(1).map((t, k) => t.i - landings[k].i)) };
}

export function findPhases({ landings, step }, n) {
  if (landings.length < 2) return [];
  // Extend one step beyond each end so partly filmed steps still count.
  const other = f => f === 'L' ? 'R' : 'L', all = [...landings];
  for (let k = 0; k < 2; k++) all.unshift({ i: all[0].i - step, foot: other(all[0].foot), guess: true });
  for (let k = 0; k < 2; k++) all.push({ i: all.at(-1).i + step, foot: other(all.at(-1).foot), guess: true });
  const out = [];
  all.forEach((a, k) => {
    const opp = all[k + 1] ?? { i: a.i + step }, next = all[k + 2] ?? { i: a.i + 2 * step };
    const stride = next.i - a.i, off = opp.i + 0.1 * stride;
    const cuts = [a.i, a.i + 0.12 * stride, a.i + 0.34 * stride, off, off + 0.2 * stride, next.i];
    PHASES.forEach((p, q) => {
      const from = Math.max(0, Math.round(cuts[q])), to = Math.min(n - 1, Math.round(cuts[q + 1]) - 1);
      const full = Math.round(cuts[q + 1]) - Math.round(cuts[q]);
      if (to - from + 1 >= Math.max(2, full * 0.5)) out.push({ foot: a.foot, phase: p.id, from, to, step: k });
    });
  });
  // Number each foot's steps from 1 in the order they appear.
  for (const f of ['L', 'R']) {
    const ids = [...new Set(out.filter(s => s.foot === f).map(s => s.step))].sort((a, b) => a - b);
    out.filter(s => s.foot === f).forEach(s => { s.num = ids.indexOf(s.step) + 1; });
  }
  return out.sort((a, b) => a.from - b.from);
}

// The frames in which a foot lies flat on the ground: from just after landing until the heel starts to lift.
export function findStances(segs, { step }, n) {
  return segs.filter(s => s.phase === 'load').map(({ foot, step: id, num, from, to }) => {
    const a = Math.max(0, from - Math.round(0.1 * step)), b = Math.min(n - 1, to + Math.round(0.12 * step));
    return { foot, step: id, num, frames: Array.from({ length: b - a + 1 }, (_, k) => a + k) };
  });
}
