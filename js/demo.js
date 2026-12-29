// The example on the start page: the hologram man walking, freezing on one part at a time while its score fills in.
// Everything on screen is worked out from one clock, so it can pause, jump and hold still cleanly.
import { TERMS, scoreOf, verdict } from './score.js';
import { $, el, LABEL, TRAIT, ICONS, upper, brief, out, explain } from './words.js';
import { tint, bar, setBar, place } from './spectrum.js';
import { getMan, camera, drawFloor } from './man.js';
import { READINGS } from './pictures.js';
import { TEXT, mix, ease, glide, part, stroke, box } from './callout.js';

// Measured on the man himself at each freeze, and put through the same scoring as a real clip.
const VALUES = READINGS;
// Which foot, and how many walking cycles in, each freeze happens.
const STOPS = [{ trait: 'foot', foot: 'R', at: 0.84 }, { trait: 'flick', foot: 'R', at: 1.18 }, { trait: 'knee', foot: 'L', at: 2.22 }, { trait: 'trunk', foot: 'R', at: 2.78 }];
const HOLD = 2.6, ZOOM = { foot: 3.3, flick: 3.1, knee: 1.6, trunk: 1.25 };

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
  if (stop) { const [a, b] = ends(wide), aim = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; cam = wide.zoomed(aim, { x: mix(aim.x, W * 0.5, z), y: mix(aim.y, H * 0.56, z) }, mix(1, ZOOM[stop.trait], z)); }

  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const fade = seg.end ? 1 - glide((u - 0.92) / 0.08) : k === 0 ? glide(h / 0.5) : 1, dim = 1 - 0.22 * z;
  drawFloor(g, cam, cycles * man.info.step, fade * dim, { gap: man.info.step / 4 }); const him = man.draw(P, cam, W, H, dpr, fade * dim); if (him) g.drawImage(him, 0, 0, W, H);
  if (!stop) return;

  const r = READ[walk].rows[STOPS.indexOf(stop)], color = tint(r.score), lt = glide(part(h, 0.3, 0.75)); g.save(); g.globalAlpha = 1 - part(h, HOLD - 0.35, HOLD - 0.1);
  const pts = { foot: ends(cam), flick: ends(cam), knee: ['hip', 'knee', 'ankle'].map(n => at(cam, n)), trunk: ends(cam) }[stop.trait];
  if (stop.trait === 'foot') stroke(g, [at(cam, 'heel'), cam(P.pts['heel' + stop.foot].map((v, i) => v + (i === 2 ? 0.62 : 0)))], '#fff', 2.5, lt, [2.6, 3]); if (stop.trait === 'knee') stroke(g, [at(cam, 'hip'), at(cam, 'ankle')], '#fff', 2, lt, [2.6, 3]);
  if (stop.trait === 'trunk') { const a = P.pts['ankle' + stop.foot]; stroke(g, [cam([a[0], 0.05, a[2]]), cam([a[0], 1.5, a[2]])], '#fff', 2, lt, [2.6, 3]); }
  g.shadowColor = color; g.shadowBlur = 18; stroke(g, pts, color, 6, lt); g.shadowBlur = 0;
  // One line of explanation, always in the same place.
  const words = explain(stop.trait, r.v, r.grade ?? (r.score >= 6.5 ? 'goata' : 'woata')); g.globalAlpha *= part(h, 0.55, 0.9); g.font = `500 16px ${TEXT}`; g.textBaseline = 'middle';
  const w = Math.min(W - 24, g.measureText(words).width + 36), x = (W - w) / 2, y = H - 66; box(g, x, y, w, 44, 22, 'rgb(5 5 6 / .82)'); g.fillStyle = '#e6e6ea'; g.textAlign = 'center'; g.fillText(words, W / 2, y + 23, w - 28); g.restore();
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
