// The video player: the picture, the line for whichever part is picked, moving through the clip, and fixing a line.
import { seek } from './open.js';
import { lineAngle, regrade, looksLikeFoot } from './score.js';
import { $, el, SIDE, TRAIT, ICONS, say, brief, out } from './words.js';
import { tint } from './spectrum.js';
import { TEXT, stroke, box, clamp, mix, ease, glide, fromAbove } from './callout.js';
import { shape, live, perStep } from './guides.js';
import { S } from './state.js';

const canvas = $('view'), g = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
let report = null, win = null, tween = null, drawn = 1, began = 0, raf = 0, playing = false, seeking = 0;

const last = () => S.A.frames.length - 1;
const frameAt = t => Math.min(last(), Math.max(0, Math.floor(t * S.A.fps + 1e-4)));

// --- Which part of the picture to show ------------------------------------------
// Always fills the frame, whatever shape the clip is. Only a foot at the very bottom may lift the clip up a little, by
// `room` of the frame, so the labels don't land on it.
function fit(cx, cy, h, room = 0) {
  const { W, H } = S.A, ar = canvas.width / canvas.height; let w = h * ar;
  if (w > W) { w = W; h = w / ar; } if (h > H) { h = H; w = h * ar; }
  // Stay clear of black bars where the picture is large enough.
  const { x, y, r, b } = S.A.inner, wide = w > r - x, tall = h > b - y;
  return { x: clamp(wide ? (x + r - w) / 2 : clamp(cx - w / 2, x, r - w), 0, W - w), y: tall ? clamp(cy - h / 2, 0, H - h + room * h) : clamp(cy - h / 2, y, b - h + room * h), w };
}
function target() {
  const { A } = S, unit = A.legs.size[S.frame] ?? A.legs.shank, line = S.edit && (S.edit.draft ?? S.edit.line);
  if (line) return fit((line.heel.x + line.toe.x) / 2, (line.heel.y + line.toe.y) / 2 + unit * 0.25, unit * 1.9, 0.6); // above the bar with the instructions
  if (S.pinned && !S.wide) { const m = shape(A, S.pinned); return fit(m.aim.x, m.aim.y, unit * m.tall, ['foot', 'flick'].includes(S.pinned.trait) ? 0.3 : 0); }
  // Average nearby frames so the picture glides after the person instead of shaking.
  let x = 0, y = 0, n = 0;
  for (let k = Math.max(0, S.frame - 5); k <= Math.min(last(), S.frame + 5); k++) for (const f of ['L', 'R']) { const l = A.legs[f][k]; x += (l.hip.x + l.ankle.x) / 2; y += (l.hip.y * 0.45 + l.ankle.y * 0.55); n++; }
  return S.wide || !S.trait ? fit(x / n, y / n - unit * 0.7, unit * 6.4) : fit(x / n, y / n - (S.trait === 'trunk' ? unit * 0.9 : 0), unit * (S.trait === 'trunk' ? 5 : 3.6));
}
const blend = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t) });

export function resize() {
  if (!S.A || $('results').hidden) return;
  const dpr = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
  win = null; tween = null; paint();
}
// Glides to the new view and draws the line in.
function settleView(redraw) {
  const to = target(); if (redraw) { drawn = still.matches ? 1 : 0; began = performance.now(); }
  if (!win || still.matches) { win = to; tween = null; } else tween = { a: win, b: to, at: performance.now() };
  cancelAnimationFrame(raf); const run = now => { step(now); if (tween || drawn < 1) raf = requestAnimationFrame(run); }; run(performance.now());
}
function step(now) {
  if (tween) { const t = (now - tween.at) / 620; win = blend(tween.a, tween.b, ease(t)); if (t >= 1) tween = null; }
  if (drawn < 1) drawn = clamp((now - began - 180) / 520);
  paint();
}

// --- Picture -----------------------------------------------------------------
export function paint() {
  const { A, frame, edit } = S; if (!A || !canvas.width) return;
  win ??= target();
  const k = canvas.width / win.w, px = canvas.width / canvas.clientWidth, on = p => ({ x: (p.x - win.x) * k, y: (p.y - win.y) * k });
  g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, canvas.width, canvas.height); g.setTransform(k, 0, 0, k, -win.x * k, -win.y * k); g.imageSmoothingQuality = 'high'; g.drawImage(A.video, 0, 0, A.W, A.H); g.setTransform(1, 0, 0, 1, 0, 0);
  const r = edit ?? S.pinned;
  if (r) {
    const m = shape(A, r, edit?.draft ?? r.line), aim = on(m.aim), t = glide(drawn), far = Math.hypot(canvas.width, canvas.height);
    if (!edit) { const dim = g.createRadialGradient(aim.x, aim.y, far * 0.14, aim.x, aim.y, far * 0.62); dim.addColorStop(0, 'rgb(5 5 6 / 0)'); dim.addColorStop(1, `rgb(5 5 6 / ${0.72 * t})`); g.fillStyle = dim; g.fillRect(0, 0, canvas.width, canvas.height); }
    if (m.dash) stroke(g, m.dash.map(on), '#fff', 2.5 * px, t, [2.6, 3]);
    stroke(g, m.pts.map(on), edit?.draft ? '#fff' : tint(r.score), 6 * px, t, edit?.draft ? [1, 2] : null);
    if (!edit) { if (r.trait === 'foot') note(on(m.dash[1]), 'Walking this way', px, t, 0, (Math.abs(m.dash[1].y - m.dash[0].y) < Math.abs(m.dash[1].x - m.dash[0].x) * 0.3 ? -50 : m.dash[1].y > m.dash[0].y ? 42 : -14) * px); note(r.trait === 'knee' ? aim : right(m.pts.map(on)), brief(r.trait, r.v), px, t, 18 * px, 0, tint(r.score)); }
    if (r.trait === 'foot') plate(r, px, t);
  } else if (S.trait) for (const l of live(A, S.trait, frame)) { if (l.dash) stroke(g, l.dash.map(on), 'rgb(255 255 255 / .8)', 2 * px, 1, [2.6, 3]); stroke(g, l.pts.map(on), Number.isFinite(l.score) ? tint(l.score) : 'rgb(255 255 255 / .75)', (l.faint ? 2 : 5) * px); }
  placeHandles(on, px);
  const s = $('scrub'); s.value = frame; s.style.setProperty('--p', last() ? frame / last() : 0); s.setAttribute('aria-valuetext', `${A.frames[frame].t.toFixed(1)} seconds`);
}
// The angle as it is on the ground: this step's foot, and the usual angle of the other one behind it.
const plateSize = px => clamp(canvas.width * 0.24, 104 * px, 168 * px);
function plate(r, px, t) {
  const size = plateSize(px), other = r.foot === 'L' ? 'R' : 'L', s = S.A.sides['foot' + other], feet = { [r.foot]: { v: r.v, color: tint(r.score), on: true } };
  if (s.steps) feet[other] = { v: s.v, color: '#fff' };
  fromAbove(g, feet, 14 * px, 14 * px, size, t);
}
const right = pts => pts.reduce((a, b) => b.x > a.x ? b : a);
// A few words right beside the line they explain, so nobody needs a legend. They stay off the foot circle in the corner.
function note(p, text, px, t, dx, dy, color = '#fff') {
  if (t < 0.5) return;
  g.save(); g.globalAlpha = (t - 0.5) * 2; g.font = `600 ${(dx ? 19 : 14) * px}px ${TEXT}`; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 22 * px, h = (dx ? 36 : 28) * px; let x = clamp(dx ? p.x + dx : p.x - w / 2, 10 * px, canvas.width - w - 10 * px), y = clamp(p.y + dy - (dx ? h / 2 : h), 10 * px, canvas.height - h - 10 * px);
  const edge = 20 * px + plateSize(px); if (S.pinned?.trait === 'foot' && x < edge && y < edge) { if (y > 70 * px) x = Math.min(edge, canvas.width - w - 10 * px); else y = edge; }
  box(g, x, y, w, h, h / 2, 'rgb(8 8 10 / .84)'); g.fillStyle = color; g.fillText(text, x + 11 * px, y + h / 2 + px); g.restore();
}

function caption() {
  const r = S.pinned;
  if (!r) { $('cap').replaceChildren(); return; }
  const n = el('b', { textContent: out(r.score) }); n.style.color = tint(r.score);
  $('cap').replaceChildren(n, el('span', { textContent: TRAIT[r.trait].both ? TRAIT[r.trait].name : `${SIDE[r.foot]} foot, step ${r.num}` }), el('small', { textContent: `${say(r.trait, r.v)}${r.edited ? ' (your line)' : ''}` }));
}
function zoomButton() { $('zoom').hidden = !S.trait; $('zoom').textContent = S.wide ? 'Zoom in' : 'Whole view'; }
// Where the picked part was measured, as dots over the scrubber.
export function drawDots() {
  const n = S.trait && TRAIT[S.trait] ? perStep(S.A, TRAIT[S.trait]) : [];
  // Darker stretches of the track are the parts that were left out.
  const cuts = [], all = S.A.used.runs; let from = 0; for (const r of [...all, { from: last() }]) { if (r.from > from) cuts.push([from, r.from]); from = r.to + 1; }
  $('dots').replaceChildren(...cuts.map(([a, b]) => { const i = el('i', { className: 'cut' }); i.style.cssText = `left:${a / last() * 100}%;width:${(b - a) / last() * 100}%`; return i; }), ...n.map(r => { const i = el('i'); i.style.cssText = `left:${r.frame / last() * 100}%;--c:${tint(r.score)}`; return i; }));
}

// --- Moving through the clip ---------------------------------------------------
async function go(i, { view = true, line = false } = {}) {
  S.frame = clamp(i, 0, last());
  if (S.edit && S.frame !== S.edit.frame) endEdit(); // never leave a hidden line open to dragging
  if (S.pinned && S.frame !== S.pinned.frame) S.pinned = null;
  const mine = ++seeking; await seek(S.A.video, S.A.frames[S.frame].t).catch(() => {});
  if (mine !== seeking) return;
  caption(); report.shown(S.pinned); view ? settleView(line) : paint();
}
// Show one reading: jump to its moment, zoom to the body part and draw its line.
export function show(r) { stop(); endEdit(); S.trait = r.trait; S.pinned = r; S.wide = false; zoomButton(); drawDots(); return go(r.frame, { line: true }); }
// Pick a part that has nothing to show, or nothing at all.
export function clear(trait = null) { stop(); endEdit(); S.trait = trait; S.pinned = null; S.wide = false; zoomButton(); drawDots(); return go(S.frame); }

export function stop() { cancelAnimationFrame(raf); S.A?.video.pause(); setPlaying(false); }
function setPlaying(on) { playing = on; $('play').innerHTML = ICONS[on ? 'pause' : 'play']; $('play').setAttribute('aria-label', on ? 'Pause' : 'Play'); }
const rate = () => +$('speed').querySelector('[aria-pressed=true]').dataset.speed;
async function play() {
  const { A } = S, v = A.video, end = A.frames[last()].t;
  endEdit(); cancelAnimationFrame(raf); S.pinned = null; tween = null; drawn = 1; caption(); report.shown(null); v.playbackRate = rate();
  if (v.currentTime >= end - 0.02) v.currentTime = A.frames[0].t;
  try { await v.play(); } catch { setPlaying(false); return; }
  setPlaying(true);
  const tick = () => {
    if (S.A !== A || !playing) return;
    if (v.currentTime >= end || v.ended) { v.currentTime = A.frames[0].t; if (v.paused || v.ended) v.play().catch(() => setPlaying(false)); }
    else if (v.paused) { setPlaying(false); return; }
    S.frame = frameAt(v.currentTime); win = win ? blend(win, target(), 0.14) : target(); paint(); raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

// --- Fixing a line ---------------------------------------------------------------
const HOW = 'Put Heel on the back of the heel and Toes on the tip of the shoe. Drag them, or use the arrow keys.';
const BAD = "That line doesn't look like a foot, so it won't be counted. Put Heel on the back of the heel and Toes on the tip.";
const handles = { heel: $('hHeel'), toe: $('hToe') };
let before = null, opener = null;

export async function fix(r, from) {
  await show(r); before = keep(r); opener = from; S.edit = r; r.draft = null; $('player').classList.add('editing'); editbar(); drawn = 1; settleView(false);
  if ($('player').getBoundingClientRect().top < 0) $('player').scrollIntoView({ block: 'start' });
  handles.heel.focus({ preventScroll: true });
}
const keep = r => ({ line: r.line, v: r.v, score: r.score, grade: r.grade, edited: r.edited });
function editbar(bad = false) {
  $('editbar').hidden = !S.edit; for (const h of Object.values(handles)) h.hidden = !S.edit;
  if (!S.edit) return;
  $('editbar').classList.toggle('bad', bad); const text = bad ? BAD : HOW; if ($('editText').textContent !== text) $('editText').textContent = text;
  $('undo').hidden = !S.edit.edited;
}
export function endEdit() { if (!S.edit) return; S.edit.draft = null; S.edit = null; $('player').classList.remove('editing'); editbar(); caption(); }
function commit(line) { const r = S.edit; r.orig ??= keep(r); Object.assign(r, { line, v: lineAngle(r, line, S.A), edited: true, draft: null }); regrade(r); }
function setBack(state) { Object.assign(S.edit, state, { draft: null }); report.corrected(S.edit); drawDots(); editbar(); paint(); }
// Try a new spot for one end. Lines that can't be a foot are shown faintly and never scored.
function tryEnd(end, p) {
  const r = S.edit, line = { ...(r.draft ?? r.line), [end]: p };
  if (looksLikeFoot(r, line, S.A)) { commit(line); editbar(); } else { r.draft = line; editbar(true); }
  paint();
}
function settle() { const r = S.edit; if (!r) return; r.draft = null; report.corrected(r); drawDots(); $('undo').hidden = !r.edited; paint(); } // a line that didn't count goes back to the last good one
const toVideo = (x, y) => ({ x: x / canvas.clientWidth * win.w + win.x, y: y / canvas.clientWidth * win.w + win.y });
const toScreen = p => ({ x: (p.x - win.x) / win.w * canvas.clientWidth, y: (p.y - win.y) / win.w * canvas.clientWidth });
function placeHandles() { if (!S.edit) return; const line = S.edit.draft ?? S.edit.line; for (const end of ['heel', 'toe']) { const p = toScreen(line[end]); handles[end].style.left = `${p.x}px`; handles[end].style.top = `${p.y}px`; } }
for (const [end, h] of Object.entries(handles)) {
  let grab = null, timer = 0;
  h.addEventListener('pointerdown', e => { const p = toScreen((S.edit.draft ?? S.edit.line)[end]), b = canvas.getBoundingClientRect(); grab = { x: e.clientX - b.left - p.x, y: e.clientY - b.top - p.y }; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', e => { if (!grab || !S.edit) return; const b = canvas.getBoundingClientRect(); tryEnd(end, toVideo(e.clientX - b.left - grab.x, e.clientY - b.top - grab.y)); });
  for (const t of ['pointerup', 'pointercancel']) h.addEventListener(t, () => { if (grab) { grab = null; settle(); } });
  h.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) {
      e.preventDefault(); const n = e.shiftKey ? 10 : 1, p = toScreen((S.edit.draft ?? S.edit.line)[end]);
      tryEnd(end, toVideo(p.x + d[0] * n, p.y + d[1] * n)); clearTimeout(timer); timer = setTimeout(() => { if (S.edit && !S.edit.draft) settle(); }, 350);
    } else if (e.key === 'Enter') { e.preventDefault(); finish(); }
  });
}
// Correcting a line redraws its row, so the button that opened this may have been replaced.
const refocus = () => (opener?.isConnected ? opener : document.querySelector('.trait.on .more .btn.small'))?.focus({ preventScroll: true });
function finish() { if (!S.edit) return; settle(); endEdit(); settleView(false); refocus(); }

// --- Buttons and keys --------------------------------------------------------------
$('play').addEventListener('click', () => { if (playing) { stop(); paint(); } else play(); });
for (const b of $('speed').children) b.addEventListener('click', () => { for (const x of $('speed').children) x.setAttribute('aria-pressed', x === b); if (S.A) S.A.video.playbackRate = rate(); });
$('zoom').addEventListener('click', () => { S.wide = !S.wide; zoomButton(); if (!playing) settleView(false); });
$('scrub').addEventListener('input', () => { const v = +$('scrub').value; stop(); go(v, { view: false }).then(() => settleView(false)); });
$('done').addEventListener('click', finish);
$('undo').addEventListener('click', () => { setBack(S.edit.orig); handles.heel.focus({ preventScroll: true }); });
addEventListener('keydown', e => {
  if ($('results').hidden || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && S.edit) { setBack(before); endEdit(); settleView(false); refocus(); return; }
  const t = e.target;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !t.closest?.('input, select, textarea, video, .handle')) { e.preventDefault(); stop(); go(S.frame + (e.key === 'ArrowLeft' ? -1 : 1)); }
  if (e.key === ' ' && !t.closest?.('button, a, summary, input, select, textarea, video')) { e.preventDefault(); $('play').click(); }
});
new ResizeObserver(resize).observe(canvas);

export function start(r) { report = r; }
export function open() {
  S.edit = null; win = null; editbar(); $('player').classList.remove('editing'); setPlaying(false); $('scrub').max = last();
  S.A.video.onpause = () => { if (playing && !S.A.video.ended) setPlaying(false); };
  canvas.setAttribute('aria-label', 'Your video. The part you pick in the list is measured on it with a coloured line.'); resize();
}
