// What to draw on the video for a reading: which line, where its arrow points, and how much of the body to show.
// Everything here is in video coordinates. Used by the player, the breakdown video and the saved picture.
import { LIMITS, lineAngle } from './score.js';
import { median } from './legs.js';

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
// The way the person is heading, as a line from the heel.
const way = (A, i, heel) => { const t = A.heading.at(i) * Math.PI / 180, L = A.legs.shank * 0.85; return [heel, { x: heel.x + Math.sin(t) * L, y: heel.y - Math.cos(t) * L * A.shoe.squash }]; };

export function shape(A, r, line = r.line) {
  const i = r.frame, l = A.legs[r.foot][i], hips = [A.legs.L[i].hip, A.legs.R[i].hip];
  switch (r.trait) {
    case 'foot': return { pts: [line.heel, line.toe], dash: way(A, i, line.heel), aim: mid(line.heel, line.toe), tall: 2.3 };
    case 'flick': return { pts: [line.heel, line.toe], aim: mid(line.heel, line.toe), tall: 2.3 };
    case 'knee': return { pts: [l.hip, l.knee, l.ankle], dash: [l.hip, l.ankle], aim: l.knee, tall: 3.5 };
    case 'track': { const a = A.legs.L[i].heel, b = A.legs.R[i].heel; return { pts: [a, b], aim: mid(a, b), tall: 2.5 }; }
    case 'hip': return { pts: hips, aim: mid(...hips), tall: 3.4 };
    default: { const p = A.frames[i].pts, chest = mid(p[11], p[12]); return { pts: [mid(...hips), chest], dash: [l.ankle, { x: l.ankle.x, y: chest.y }], aim: chest, tall: 5 }; }
  }
}

// The same lines on any frame while the clip plays, for one part of the walk.
export function live(A, trait, i) {
  const out = [], seg = f => A.segs.find(s => s.foot === f && i >= s.from && i <= s.to);
  const own = (f, s) => s && A.readings.find(r => r.trait === trait && r.foot === f && r.step === s.step && (trait !== 'foot' || r.phase === s.phase));
  if (trait === 'foot' || trait === 'flick') {
    for (const f of ['L', 'R']) {
      const s = seg(f), r = own(f, s); if (!r || (s.phase === 'flick') !== (trait === 'flick')) continue;
      const fit = A.feet[i]?.[f]?.fit;
      // On the measured frame draw the measured line. Elsewhere follow the shoe, as long as it agrees.
      const line = i === r.frame ? r.line : trait === 'foot' && !r.edited && fit && Math.abs(fit.score) > 0.68 && Math.abs(lineAngle('foot', f, fit, i, A) - r.v) < 14 ? fit : null;
      if (line) out.push({ pts: [line.heel, line.toe], score: r.score, dash: trait === 'foot' ? way(A, i, line.heel) : null });
    }
  } else if (trait === 'knee') {
    for (const f of ['L', 'R']) { const l = A.legs[f][i], s = seg(f), r = own(f, s); out.push({ pts: [l.hip, l.knee, l.ankle], score: s?.phase === 'load' && r ? r.score : NaN, faint: !l.sure }); }
  } else {
    const [L, R] = [A.legs.L[i], A.legs.R[i]], r = ['L', 'R'].map(f => own(f, seg(f))).find(Boolean), p = A.frames[i].pts;
    if (trait === 'hip') out.push({ pts: [L.hip, R.hip], score: r?.score });
    if (trait === 'track') out.push({ pts: [L.heel, R.heel], score: r?.score });
    if (trait === 'trunk' && p) out.push({ pts: [mid(L.hip, R.hip), mid(p[11], p[12])], score: r?.score });
  }
  return out;
}

// The clearest example of a side's result: close to its usual value, and early, while the person is still near the camera.
export function example(s) {
  const slack = LIMITS[s.trait].slack, near = s.readings.filter(r => Math.abs(r.v - s.v) <= slack && r.grade === s.grade).sort((a, b) => a.frame - b.frame);
  return near[0] ?? [...s.readings].sort((a, b) => Math.abs(a.v - s.v) - Math.abs(b.v - s.v))[0];
}
// For a whole trait, show the side that scored lower.
export const worst = (A, t) => (t.both ? ['B'] : ['L', 'R']).map(f => A.sides[t.id + f]).filter(s => s.readings.length).sort((a, b) => (Number.isFinite(a.score) ? a.score : 11) - (Number.isFinite(b.score) ? b.score : 11))[0];
// One reading for each step, so a foot measured three times in a step isn't listed three times.
export function perStep(A, t) {
  const own = A.readings.filter(r => r.trait === t.id), out = [];
  for (const key of new Set(own.map(r => r.foot + r.step))) { const all = own.filter(r => r.foot + r.step === key), m = median(all.map(r => r.v)); out.push(all.reduce((a, b) => Math.abs(b.v - m) < Math.abs(a.v - m) ? b : a)); }
  return out.sort((a, b) => a.frame - b.frame);
}
