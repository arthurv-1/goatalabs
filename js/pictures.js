// The pictures on the start page: a WOATA and a GOATA man side by side for every part that gets scored, and how to film a walk.
import { TRAITS, scoreOf } from './score.js';
import { $, el, say } from './words.js';
import { verdictColor } from './spectrum.js';
import { getMan, camera, drawFloor } from './man.js';
import { mix, glide, marks } from './callout.js';

// Measured on each man at the moment shown.
export const READINGS = { woata: { foot: 26, flick: 38, knee: -3.3, trunk: -1.9 }, goata: { foot: 2, flick: -10, knee: 2, trunk: 4.4 } };
const calm = matchMedia('(prefers-reduced-motion: reduce)'), mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);

// The lines and the area for one part, on the man himself. A foot is drawn flat on the floor he walks on. He always walks
// along the third number of a point.
export function linesOf(trait, p, f, v) {
  const at = n => p[n + f], hips = mid(p.hipL, p.hipR), { ankle, heel } = { ankle: at('ankle'), heel: at('heel') };
  if (trait === 'foot') { const a = v * Math.PI / 180 * (f === 'R' ? 1 : -1), ray = (q, r) => [heel[0] + Math.sin(q) * r, 0.004, heel[2] + Math.cos(q) * r]; return { ref: [ray(0, -0.16), ray(0, 0.66)], line: [ray(0, 0), ray(a, 0.6)], area: [ray(0, 0), ...Array.from({ length: 13 }, (_, i) => ray(a * i / 12, 0.6))], tag: ray(a / 2, 0.72) }; }
  if (trait === 'flick') { const toe = at('toeSole'), end = at('heelSole'), reach = b => toe.map((c, i) => c + (b[i] - c) * 1.4), a = reach(end), b = reach([toe[0], end[1], end[2]]); return { ref: [toe, b], line: [toe, a], area: [toe, a, b], tag: toe.map((c, i) => c + ((a[i] + b[i]) / 2 - c) * 1.25) }; }
  if (trait === 'knee') return { ref: [at('hip'), ankle], line: [at('hip'), at('knee'), ankle], area: [at('hip'), at('knee'), ankle] };
  const x = ankle[0], z = ankle[2]; return { ref: [[x, 0.05, z], [x, p.chest[1], z]], line: [hips, p.chest], area: [hips, p.chest, [x, p.chest[1], z], [x, hips[1], z]] };
}
// For each part: the moment in the walk, which foot, how many metres tall the picture is, and where it looks.
const on = (p, z) => [p[0], p[1], p[2] + z];
const SHOTS = {
  foot: { foot: 'R', at: 0.84, tall: 0.54, eye: { y: 1.7, back: 2.3, down: 0.6 }, look: p => mid(p.heelR, on(p.toeR, 0.12)) },
  flick: { foot: 'R', at: 1.18, tall: 0.78, eye: { y: 0.9, back: 3, down: 0.12 }, look: p => mid(p.ankleR, p.heelSoleR).map((v, i) => v + (i === 1 ? 0.06 : 0)) },
  knee: { foot: 'L', at: 0.22, tall: 1.2, eye: { y: 1, back: 3.6, down: 0.1 }, look: p => mid(p.hipL, p.ankleL) },
  trunk: { foot: 'L', at: 0.28, tall: 1.95, eye: { y: 1.3, back: 4.4, down: 0.08 }, look: p => [0, 0.92, 0] },
};

const parts = TRAITS.map(t => {
  const canvas = el('canvas', { aria: { role: 'img', label: `${t.name}. WOATA: ${say(t.id, READINGS.woata[t.id])}. GOATA: ${say(t.id, READINGS.goata[t.id])}.` } });
  const side = w => el('div', {}, el('dt', { textContent: w.toUpperCase() }), el('dd', { textContent: say(t.id, READINGS[w][t.id]) }));
  $('parts').append(el('li', { className: 'rv' }, canvas, el('h3', { textContent: t.name }), el('dl', {}, side('woata'), side('goata')))); return { t, canvas, shot: SHOTS[t.id], run: 0 };
});
const fit = canvas => { const dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight; if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); } const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); return { g, W, H, dpr }; };

// `moved` runs from 0 to 1 while the two of them take one more stride. The line is only drawn when they stand still.
function paint(man, { t, canvas, shot }, moved = 1) {
  const { g, W, H, dpr } = fit(canvas); if (!W) return;
  ['woata', 'goata'].forEach((walk, i) => {
    const w = W / 2, held = man.pose(walk, shot.at).pts, target = shot.look(held), one = camera(1, 0, 0, shot.eye)(target), f = H / shot.tall * one.deep, cam = camera(f, w / 2 - one.x * f, H * 0.5 - one.y * f, shot.eye), p = man.pose(walk, shot.at + moved);
    g.save(); g.beginPath(); g.rect(i * w, 0, w, H); g.clip(); g.translate(i * w, 0); drawFloor(g, cam, (shot.at + moved) * man.info.step, 0.8, { gap: man.info.step / 4 });
    const shine = glide((moved - 0.86) / 0.14), him = man.draw(p, cam, w, H, dpr, 1 - 0.38 * shine); if (him) g.drawImage(him, 0, 0, w, H);
    if (shine > 0) { const v = READINGS[walk][t.id]; marks(g, linesOf(t.id, p.pts, shot.foot, v), cam, verdictColor(scoreOf(t.id, v)), 3, shine); }
    // Each half fades out at its sides, so the two men never touch.
    g.globalCompositeOperation = 'destination-out'; g.shadowBlur = 0; for (const [a, b] of [[0, w * 0.14], [w, w * 0.86]]) { const f = g.createLinearGradient(a, 0, b, 0); f.addColorStop(0, '#000'); f.addColorStop(1, 'transparent'); g.fillStyle = f; g.fillRect(Math.min(a, b), 0, w * 0.14, H); }
    g.restore();
  });
}

// --- How to film --------------------------------------------------------------------
// The phone stands behind him at chest height, and the picture it takes is drawn around his whole body.
const film = $('filmView'), PHONE = { y: 1.15, z: -3.1 }, SHOT = { x: 0.7, low: -0.1, high: 2 };
function scene(man, phase) {
  const { g, W, H, dpr } = fit(film); if (!W) return;
  const narrow = W / H < 1.6; PHONE.z = narrow ? -2.1 : -3.1; const ahead = narrow ? 1.2 : 1.9; // stand closer when there is less room
  const eye = { y: 1.75, back: 7.5, down: 0.1, turn: -50 }, one = camera(1, 0, 0, eye), f = Math.min(W / (one([0, 1, ahead]).x - one([0, 1, PHONE.z - 0.35]).x), H / (one([0, -0.25, PHONE.z]).y - one([0, 2.15, 0]).y)), l = one([0, 1, PHONE.z - 0.35]).x, r = one([0, 1, ahead]).x, cam = camera(f, W / 2 - (l + r) / 2 * f, H * 0.5 - (one([0, -0.25, PHONE.z]).y + one([0, 2.15, 0]).y) / 2 * f, eye);
  const path = (pts, a, w = 1.2, dash = []) => { g.strokeStyle = `rgb(235 238 245 / ${a})`; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); pts.map(cam).forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke(); g.setLineDash([]); };
  const lens = [0, PHONE.y, PHONE.z], corner = [[-1, SHOT.low], [1, SHOT.low], [1, SHOT.high], [-1, SHOT.high]].map(([s, y]) => [s * SHOT.x, y, 0]);
  g.lineCap = g.lineJoin = 'round'; drawFloor(g, cam, phase * man.info.step, 0.9, { gap: man.info.step / 4, from: PHONE.z - 0.3, to: ahead + 0.7 }); path([[0, 0, PHONE.z], [0, 0, ahead + 0.3]], 0.5, 1.6, [2, 8]);
  // What the phone sees: four faint edges out to the frame, and bright corners around him.
  for (const c of corner) path([lens, c], 0.2); g.fillStyle = 'rgb(235 238 245 / .035)'; g.beginPath(); corner.map(cam).forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.fill();
  const him = man.draw(man.pose('goata', phase), cam, W, H, dpr); if (him) g.drawImage(him, 0, 0, W, H);
  corner.forEach((c, i) => { const to = k => c.map((v, a) => mix(v, corner[(i + k + 4) % 4][a], Math.abs(corner[(i + k + 4) % 4][1] - c[1]) > 1 ? 0.13 : 0.24)); path([to(1), c, to(-1)], 0.95, 2.6); });
  // The phone, drawn larger than life, on a thin stand.
  const half = 0.105, tall = 0.21, body = [], round = 0.035; for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let a = 0; a <= 90; a += 18) { const t = (a0 + a) * Math.PI / 180; body.push([sx * (half - round) + Math.cos(t) * round, PHONE.y + sy * (tall - round) + Math.sin(t) * round, PHONE.z]); } body.push(body[0]);
  path([[0, PHONE.y - tall, PHONE.z], [0, 0, PHONE.z]], 0.5, 2); for (const [x, z] of [[0.24, -0.12], [-0.24, -0.12], [0, 0.26]]) path([[0, 0.32, PHONE.z], [x, 0, PHONE.z + z]], 0.5, 2);
  g.fillStyle = '#0c0c0e'; g.beginPath(); body.map(cam).forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.fill(); path(body, 1, 2.6);
}

getMan().then(man => {
  const near = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { const p = parts.find(p => p.canvas === e.target); if (!p.done) { p.done = true; paint(man, p); } } }, { rootMargin: '500px' });
  for (const p of parts) {
    near.observe(p.canvas); new ResizeObserver(() => { if (p.done && !p.run) paint(man, p); }).observe(p.canvas);
    p.canvas.addEventListener('pointerenter', () => { if (calm.matches || p.run) return; const from = performance.now(), go = now => { const k = Math.min(1, (now - from) / 2100); paint(man, p, k < 1 ? 1 - (1 - k) ** 1.6 : 1); p.run = k < 1 ? requestAnimationFrame(go) : 0; }; p.run = requestAnimationFrame(go); });
  }
  let seen = false, raf = 0, last = 0, phase = 0.1; const tick = now => { raf = 0; if (!seen || document.hidden) return; phase += Math.min(0.05, (now - last) / 1000) / 1.15; last = now; scene(man, phase); if (!calm.matches) raf = requestAnimationFrame(tick); };
  const wake = () => { if (!raf && seen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; wake(); }, { rootMargin: '80px' }).observe(film); document.addEventListener('visibilitychange', wake); new ResizeObserver(() => scene(man, phase)).observe(film);
}, () => { for (const e of [film, ...parts.map(p => p.canvas)]) e.hidden = true; });
