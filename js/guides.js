// What to draw on the video for a reading: the white line it should follow, the line it really takes, and the area between
// the two. Feet are drawn flat on the floor, in perspective. Everything here is in video coordinates. Used by the player, the
// breakdown video and the saved picture.
import { LIMITS, lineAngle } from './score.js';
import { median } from './legs.js';
import { heelUp } from './air.js';
import { dotsAlong } from './callout.js';

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), rad = d => d * Math.PI / 180;
const LENS = 0.8; // how far away a phone's picture seems to be, as a share of its long side

// The floor around a planted heel. `x` is shins to the right and `z` shins away from the camera. What is further away gets
// smaller by `k`, and so do the lines on it.
function floorAt(A, i, heel) {
  const L = A.legs.size[i], s = A.squash(i), deep = Math.sqrt(Math.max(0, 1 - s * s)) * L / (LENS * Math.max(A.W, A.H));
  return (x, z) => { const k = 1 / Math.max(0.35, 1 + z * deep); return { x: heel.x + x * L * k, y: heel.y - z * s * L * k, k }; };
}
// `v` is how many degrees the toes point outward from where the walk goes.
function onFloor(A, i, foot, heel, v) {
  const at = floorAt(A, i, heel), way = rad(A.heading.at(i)), out = rad(foot === 'R' ? v : -v), ray = (a, r) => at(Math.sin(a) * r, Math.cos(a) * r);
  // Reach further when the floor runs straight at the camera or away from it, because it looks short then.
  let far = 3.4; const long = () => Math.max(...[way, way + out].map(a => { const p = ray(a, far); return Math.hypot(p.x - heel.x, p.y - heel.y); })) / A.legs.size[i]; while (far > 0.9 && long() > 1.1) far -= 0.1;
  return { flat: true, ref: [ray(way, -0.5), ray(way, far * 1.1)], line: [at(0, 0), ray(way + out, far)], area: [at(0, 0), ...Array.from({ length: 13 }, (_, q) => ray(way + out * q / 12, far))], tag: ray(way + out / 2, far * 1.2) };
}
// How far the floor has moved in the picture since the first frame. Whichever foot is standing shows it, first with its heel
// and then with its toes.
const floors = new WeakMap();
function drift(A) {
  if (floors.has(A)) return floors.get(A);
  const n = A.frames.length, move = Array.from({ length: n }, () => null), out = [{ x: 0, y: 0 }];
  for (const s of A.segs) {
    const k = { land: s.foot === 'L' ? 29 : 30, load: s.foot === 'L' ? 31 : 32, push: s.foot === 'L' ? 31 : 32 }[s.phase]; if (!k) continue;
    for (let i = Math.max(1, s.from); i <= s.to; i++) { const a = A.frames[i - 1].pts?.[k], b = A.frames[i].pts?.[k]; if (a && b) (move[i] ??= []).push({ x: b.x - a.x, y: b.y - a.y }); }
  }
  const mean = i => { let x = 0, y = 0, c = 0; for (let j = Math.max(1, i - 1); j <= Math.min(n - 1, i + 1); j++) for (const m of move[j] ?? []) { x += m.x; y += m.y; c++; } return { x: x / (c || 1), y: y / (c || 1) }; };
  for (let i = 1; i < n; i++) { const m = mean(i); out.push({ x: out[i - 1].x + m.x, y: out[i - 1].y + m.y }); }
  floors.set(A, out); return out;
}
// How far a line on the floor has moved in the picture since its own frame. While its foot stands on it, it stays with that
// foot. Before and after that it goes along with the floor.
function slide(A, r, i) {
  let from = r.frame, to = r.frame; for (const s of A.segs) if (s.foot === r.foot && s.step === r.step && (s.phase === 'land' || s.phase === 'load')) { from = Math.min(from, s.from); to = Math.max(to, s.to); }
  const j = Math.min(to, Math.max(from, i)), d = drift(A), at = k => mid(A.legs[r.foot][k].heel, A.legs[r.foot][k].toe), a = at(r.frame), b = at(j);
  return { x: b.x - a.x + d[i].x - d[j].x, y: b.y - a.y + d[i].y - d[j].y };
}
const beyond = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

export function shape(A, r, line = r.line) {
  const i = r.frame, l = A.legs[r.foot][i], moved = line !== r.line;
  switch (r.trait) {
    case 'foot': return { ...onFloor(A, i, r.foot, line.heel, moved ? lineAngle(r, line, A) : r.v), aim: mid(line.heel, line.toe), tall: 2.3 };
    case 'flick': { const a = beyond(line.toe, line.heel, 1.5), b = beyond(line.toe, heelUp(line, A.heading.at(i), r), 1.5); return { ref: [line.toe, b], line: [line.toe, a], area: [line.toe, a, b], tag: beyond(line.toe, mid(a, b), 1.22), aim: mid(line.heel, line.toe), tall: 2.3 }; }
    case 'knee': return { ref: [l.hip, l.ankle], line: [l.hip, l.knee, l.ankle], area: [l.hip, l.knee, l.ankle], aim: l.knee, tall: 3.5 };
    default: return trunk(A, i, r.foot);
  }
}
function trunk(A, i, foot) {
  const p = A.frames[i].pts, chest = mid(p[11], p[12]), hip = mid(A.legs.L[i].hip, A.legs.R[i].hip), { ankle } = A.legs[foot][i], x = ankle.x;
  return { ref: [ankle, { x, y: chest.y }], line: [hip, chest], area: [hip, chest, { x, y: chest.y }, { x, y: hip.y }], aim: chest, tall: 5 };
}
// The drawing of one reading in a frame just before or after its own, for the rewind in the breakdown video. What is on the
// floor stays there, the rest moves with the body. `show` is how clearly it still belongs there, from 1 to 0.
export function follow(A, r, i) {
  const off = Math.abs(i - r.frame), own = shape(A, r), l = A.legs[r.foot][i], was = A.legs[r.foot][r.frame]; if (!off) return { ...own, show: 1 };
  const by = (d, m) => { const go = p => ({ ...p, x: p.x + d.x, y: p.y + d.y }); return { ...m, ref: m.ref.map(go), line: m.line.map(go), area: m.area.map(go), tag: m.tag && go(m.tag), aim: go(m.aim) }; }, late = off / A.fps;
  if (r.trait === 'foot') return { ...by(slide(A, r, i), own), show: 1 };
  if (r.trait === 'flick') return { ...by({ x: l.ankle.x - was.ankle.x, y: l.ankle.y - was.ankle.y }, own), show: Math.max(0, 1 - late / 0.07) };
  if (r.trait === 'knee') return { ...own, ref: [l.hip, l.ankle], line: [l.hip, l.knee, l.ankle], area: [l.hip, l.knee, l.ankle], aim: l.knee, show: 1 };
  return A.frames[i].pts ? { ...trunk(A, i, r.foot), show: Math.max(0, 1 - Math.max(0, late - 0.12) / 0.12) } : { ...own, show: 0 };
}

// Roughly where the legs are, to keep the drawing on the floor behind them while the clip plays. There is no time to cut
// them out of every frame then.
export const legsAt = (A, i) => ({ legs: ['L', 'R'].flatMap(f => { const l = A.legs[f][i], p = A.frames[i].pts, S = A.legs.size[i], [heel, toe] = f === 'L' ? [29, 31] : [30, 32]; return [{ line: [l.hip, l.knee], wide: 0.36 * S }, { line: [l.knee, l.ankle], wide: 0.26 * S }, ...p ? [{ line: [p[heel], p[toe]], wide: 0.2 * S }] : []]; }) });

// Where the person is in a frame, so words can be put next to them. The face matters most.
export const bodyAt = (A, i, much = 1) => {
  const p = A.frames[i].pts, S = A.legs.size[i] ?? A.legs.shank, dots = legsAt(A, i).legs.flatMap(({ line: [a, b], wide }) => dotsAlong(a, b, wide * 0.6, 0.35 * much)); if (!p) return dots;
  return [...dots, ...dotsAlong(mid(p[11], p[12]), mid(p[23], p[24]), Math.max(0.3 * S, Math.abs(p[11].x - p[12].x) * 0.5), 0.3 * much), ...[[13, 15], [14, 16]].flatMap(([a, b]) => dotsAlong(p[a], p[b], 0.12 * S, 0.1 * much)), { ...p[0], r: 0.45 * S, w: 4 * much }];
};

// The same drawing on any frame while the clip plays, for one part of the walk.
export function live(A, trait, i) {
  const out = [], seg = f => A.segs.find(s => s.foot === f && i >= s.from && i <= s.to);
  const own = (f, s) => s && A.readings.find(r => r.trait === trait && r.foot === f && r.step === s.step);
  if (trait === 'foot') {
    for (const f of ['L', 'R']) {
      const s = seg(f), r = own(f, s); if (!r || !['land', 'load'].includes(s.phase) && i !== r.frame) continue;
      out.push({ ...follow(A, r, i), score: r.score });
    }
  } else if (trait === 'flick') {
    for (const f of ['L', 'R']) { const r = own(f, seg(f)); if (r && i === r.frame) out.push({ ...shape(A, r), score: r.score }); }
  } else if (trait === 'knee') {
    for (const f of ['L', 'R']) { const l = A.legs[f][i], s = seg(f), r = own(f, s), on = r && (s.phase === 'load' || s.phase === 'push' && i <= r.frame + 2); out.push({ ref: [l.hip, l.ankle], line: [l.hip, l.knee, l.ankle], area: on ? [l.hip, l.knee, l.ankle] : null, score: on ? r.score : NaN, faint: !l.sure }); }
  } else {
    const [L, R] = [A.legs.L[i], A.legs.R[i]], r = ['L', 'R'].map(f => own(f, seg(f))).find(Boolean), p = A.frames[i].pts;
    if (trait === 'trunk' && p) out.push(r && seg(r.foot).phase === 'load' ? { ...trunk(A, i, r.foot), score: r.score } : { line: [mid(L.hip, R.hip), mid(p[11], p[12])], score: NaN });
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
