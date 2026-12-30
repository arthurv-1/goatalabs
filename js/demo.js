// The example on the start page: the hologram man walking, freezing on one part at a time while its score fills in.
// Everything on screen is worked out from one clock, so it can pause, jump and hold still cleanly.
import { TERMS, scoreOf, verdict } from './score.js';
import { $, el, LABEL, TRAIT, ICONS, partName, upper, brief, out, angle, explain } from './words.js';
import { tint, verdictColor, bar, setBar, place } from './spectrum.js';
import { getMan, camera, drawFloor } from './man.js';
import { READINGS, linesOf } from './pictures.js';
import { mix, ease, glide, part, clamp, marks, degrees, degreeSpot, dotsAlong, placeWords, caption, measureCaption } from './callout.js';

// Measured on the man himself at each freeze, and put through the same scoring as a real clip.
const VALUES = READINGS;
// Which foot, and how many walking cycles in, each freeze happens.
const STOPS = [{ trait: 'foot', foot: 'R', at: 0.84 }, { trait: 'flick', foot: 'R', at: 1.18 }, { trait: 'knee', foot: 'L', at: 2.22 }, { trait: 'trunk', foot: 'R', at: 2.78 }];
const HOLD = 2.6, ZOOM = { foot: 3.3, flick: 3.1, knee: 1.45, trunk: 0.92 }, HIGH = { foot: 0.6, flick: 0.6, knee: 0.52, trunk: 0.4 }; // how far down the picture the part sits

const LINE = []; let total = 0;
{ let from = 0; for (const s of STOPS) { const take = 0.55 + (s.at - from) * 0.95; LINE.push({ walk: [from, s.at], take }, { stop: s, take: HOLD }); from = s.at; } LINE.push({ walk: [from, from + 2.4], take: 3.6, end: true }); }
for (const l of LINE) { l.from = total; total += l.take; }
const holdOf = i => LINE.find(l => l.stop === STOPS[i]).from;

const READ = Object.fromEntries(Object.entries(VALUES).map(([walk, v]) => {
  const rows = STOPS.map(s => ({ ...s, v: v[s.trait], score: scoreOf(s.trait, v[s.trait]) }));
  return [walk, { rows, total: verdict(Object.fromEntries(rows.flatMap(r => (TRAIT[r.trait].both ? ['B'] : ['L', 'R']).map(f => [r.trait + f, { trait: r.trait, foot: f, score: r.score, reason: '' }])))) }];
}));

const canvas = $('demoView'), g = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
let man = null, walk = 'woata', clock = 0, playing = !still.matches, seen = false, last = 0, raf = 0, W = 0, H = 0, shown = '';
$('meaning').textContent = TERMS;

// --- Score rows, the same ones the results use ------------------------------------
let picked = -1;
const rows = STOPS.map((s, i) => {
  const t = TRAIT[s.trait], small = el('small', { textContent: ' ' }), n = el('b', { className: 'n', textContent: '–' }), scale = bar(), chev = el('span'); chev.innerHTML = ICONS.chevron;
  const b = el('button', { type: 'button', className: 'trait-row', aria: { pressed: false } }, el('span', { className: 'nm' }, t.name, small), scale, n, chev.firstChild), e = el('div', { className: 'trait' }, b);
  b.onclick = () => {
    setPlay(false); const from = performance.now(), run = now => { if (playing) return; const t = still.matches ? 1.4 : Math.min(1.4, Math.max(0.01, (now - from) / 1000)); clock = holdOf(i) + t; draw(); if (t < 1.4 && picked === i) requestAnimationFrame(run); };
    picked = i; run(from);
  };
  return { e, b, small, n, scale };
});
const sum = el('b'), stamp = el('span'), foot = el('p', { className: 'demo-total' }, sum, stamp); $('board').append(...rows.map(r => r.e), foot);

function board(count, active, done) {
  const key = [walk, count, active, done].join(); if (key === shown) return; shown = key;
  const R = READ[walk]; $('board').classList.toggle('picked', active >= 0);
  rows.forEach((r, i) => {
    const q = R.rows[i], on = i < count; setBar(r.scale, on ? [{ at: place(q.score) }] : []);
    r.n.textContent = on ? out(q.score) : '–'; r.n.style.color = on ? tint(q.score) : ''; r.small.textContent = on ? upper(brief(q.trait, q.v)) : ' ';
    r.e.classList.toggle('on', i === active); r.b.setAttribute('aria-pressed', i === active);
  });
  sum.hidden = !done; sum.textContent = done ? out(R.total.score) : ''; sum.style.color = done ? tint(R.total.score) : ''; stamp.textContent = done ? LABEL[R.total.id] : 'Overall';
  for (const b of $('demoPick').children) b.setAttribute('aria-pressed', b.dataset.walk === walk);
}

// --- Picture ------------------------------------------------------------------
// The view and the place for the words at one stop, worked out once: next to the lines and off the man where there is room.
const known = new Map();
function arrange(stop, P, r, camAt) {
  const key = [walk, stop.trait, W, H].join(), old = known.get(key); if (old) return old;
  const u = clamp(W / 21, 16, 22), info = { title: partName(stop.trait, stop.foot), text: explain(stop.trait, r.v, r.score >= 6.5 ? 'goata' : 'woata'), score: r.score }, num = angle(stop.trait, r.v), room = { x: 14, y: 14, r: W - 14, b: H - 14 }; let best = null;
  for (const wide of [0.44, 0.35]) for (const dx of [0, -0.14, 0.14]) {
    const size = measureCaption(g, info, u, W * wide), cam = camAt(1, dx), on = p => ({ ...cam(p) }), at = n => on(P.pts[n]), own = linesOf(stop.trait, P.pts, stop.foot, r.v), S = Math.hypot(at('kneeR').x - at('ankleR').x, at('kneeR').y - at('ankleR').y), boxes = [];
    const m = { ...own, aim: own.line[own.line.length >> 1] }, hips = { x: (at('hipL').x + at('hipR').x) / 2, y: (at('hipL').y + at('hipR').y) / 2 }, chest = at('chest');
    const dots = ['L', 'R'].flatMap(f => [['hip', 'knee', 0.24], ['knee', 'ankle', 0.18], ['heel', 'toe', 0.16]].flatMap(([a, b, w]) => dotsAlong(at(a + f), at(b + f), w * S, 0.35))).concat(dotsAlong(hips, { x: chest.x, y: chest.y - 0.5 * S }, 0.5 * S, 0.3));
    if (m.tag && num) { const p = degreeSpot(m, on, 26, room); boxes.push({ x: p.x - 46, y: p.y - 30, w: 92, h: 60 }); }
    const spot = placeWords(size.w, size.h, room, m, on, dots, boxes, 18); spot.cost += Math.abs(dx) * 1.5; if (!best || spot.cost < best.spot.cost) best = { spot, dx, size, info, u, room };
  }
  known.set(key, best); return best;
}
function resize() { const dpr = Math.min(2, devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight; if (!W) return; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); draw(); }
function draw() {
  if (!W) return;
  let t = clock, k = LINE.findIndex(l => t < l.from + l.take); if (k < 0) { k = LINE.length - 1; t = total; }
  const seg = LINE[k], h = t - seg.from, u = h / seg.take, stop = seg.stop, count = playing || !stop ? STOPS.filter(s => LINE.find(l => l.stop === s).from + 0.6 <= t).length : STOPS.length;
  const cycles = stop ? stop.at : mix(...seg.walk, k === 0 ? 1 - (1 - u) ** 1.7 : seg.end ? u ** 1.25 : glide(u)); // arrive already walking, ease into every freeze
  board(count, stop ? STOPS.indexOf(stop) : -1, (seg.end && h > 0.25) || (!playing && !!stop));

  if (!man) return;

  const dpr = canvas.width / W, wide = camera(H * 1.62, W * 0.5, H * 0.56), P = man.pose(walk, cycles), at = (cam, name, foot = stop.foot) => cam(P.pts[name + foot]);
  // Which two points each part is measured between. The camera moves in on the middle of them.
  const ends = cam => ({ foot: () => [at(cam, 'heel'), at(cam, 'toe')], flick: () => [at(cam, 'heelSole'), at(cam, 'toeSole')], knee: () => [at(cam, 'knee'), at(cam, 'knee')], trunk: () => { const a = at(cam, 'hip', 'L'), b = at(cam, 'hip', 'R'); return [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, cam(P.pts.chest)]; } })[stop.trait]();
  const z = stop ? ease(h / 0.6) * (1 - glide((h - HOLD + 0.4) / 0.4)) : 0; let cam = wide;
  const r = stop && READ[walk].rows[STOPS.indexOf(stop)]; let plan = null;
  if (stop) { const [a, b] = ends(wide), aim = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, camAt = (z, dx) => wide.zoomed(aim, { x: mix(aim.x, W * (0.5 - dx), z), y: mix(aim.y, H * HIGH[stop.trait], z) }, mix(1, ZOOM[stop.trait], z)); plan = arrange(stop, P, r, camAt); cam = camAt(z, plan.dx); }

  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const fade = seg.end ? 1 - glide((u - 0.92) / 0.08) : k === 0 ? glide(h / 0.5) : 1, dim = 1 - 0.22 * z;
  drawFloor(g, cam, cycles * man.info.step, fade * dim, { gap: man.info.step / 4 }); const him = man.draw(P, cam, W, H, dpr, fade * dim); if (him) g.drawImage(him, 0, 0, W, H);
  if (!stop) return;

  const t0 = part(h, 0.3, 1.1), m = linesOf(stop.trait, P.pts, stop.foot, r.v), on = p => ({ ...cam(p) }); g.save(); g.globalAlpha = 1 - part(h, HOLD - 0.35, HOLD - 0.1);
  marks(g, m, on, verdictColor(r.score), 3, t0); degrees(g, m, on, angle(stop.trait, r.v), 26, t0, plan.room);
  caption(g, plan.info, plan.size, plan.spot, plan.u, verdictColor(r.score), part(h, 0.55, 0.9)); g.restore();
}

// --- Clock ----------------------------------------------------------------------
function tick(now) {
  raf = 0; if (!playing || !seen || !man || document.hidden) return;
  clock += Math.min(0.05, (now - last) / 1000); last = now;
  if (clock >= total) { clock = 0; walk = walk === 'woata' ? 'goata' : 'woata'; }
  draw(); raf = requestAnimationFrame(tick);
}
const wake = () => { if (!raf && playing && seen && man && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
function setPlay(on) { playing = on; $('demoPlay').innerHTML = ICONS[on ? 'pause' : 'play']; $('demoPlay').setAttribute('aria-label', on ? 'Pause the example' : 'Play the example'); wake(); }

$('demoPlay').addEventListener('click', () => { setPlay(!playing); draw(); });
for (const b of $('demoPick').children) b.addEventListener('click', () => { walk = b.dataset.walk; if (playing) clock = 0; draw(); });
new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; wake(); }, { threshold: 0.15 }).observe(canvas);
document.addEventListener('visibilitychange', wake); new ResizeObserver(resize).observe(canvas);
if (!playing) clock = holdOf(1) + 1.4;
setPlay(playing); resize();
getMan().then(m => { man = m; draw(); wake(); }, () => { setPlay(false); canvas.before(el('p', { className: 'demo-off', textContent: "The walking man couldn't be drawn in this browser. The scores still work." })); });
