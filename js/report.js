// Everything beside and below the player: the overall score, a row for each part, the video and the method.
import { seek } from './pose.js';
import { TRAITS, METHOD, MARKED, summarise, traitScore, verdict } from './score.js';
import { $, el, SIDE, TRAIT, LABEL, ERRORS, ICONS, lower, upper, plural, say, brief, both, out, AIM } from './words.js';
import { tint, bar, place } from './spectrum.js';
import { stroke } from './callout.js';
import { shape, example, worst, perStep } from './guides.js';
import { S } from './state.js';
import { saveCard } from './card.js';
import { makeMovie } from './movie.js';

let player = null;
export function start(p) { player = p; }
export const result = () => verdict(S.A.sides, S.marks);

export function draw() {
  S.A.sides = summarise(S.A.readings, S.A.heading.known);
  drawOverall(); buildRows(); drawNotes(); drawMethod(); resetMovie();
}
// Called when the results are on screen: open the first part that has something to show.
export function open() { const t = TRAITS.find(q => S.A.sides && worst(S.A, q)); t ? pick(t.id) : player.clear(); }
// A line was moved: refresh only what depends on it, so nothing closes or jumps.
export function corrected(r) { S.A.sides = summarise(S.A.readings, S.A.heading.known); drawOverall(); fillRow(TRAIT[r.trait]); drawNotes(); staleMovie(); shown(S.pinned); }

// --- Overall ---------------------------------------------------------------------
export const PLAIN = { goata: 'Mostly the GOATA pattern: feet straight, inside ankles high, heels moving away.', woata: 'Mostly the reverse of GOATA, which wants feet straight, inside ankles high and heels moving away.', mixed: 'Part GOATA, part the reverse.' };
export const NOTE = "Our own score, made for fun. It isn't an official GOATA certification, isn't connected to GOATA and isn't medical advice.";

function drawOverall() {
  const { A } = S, v = result(), known = Number.isFinite(v.score), had = document.activeElement === $('verdict').querySelector('h1');
  const ranked = TRAITS.map(t => ({ t, s: traitScore(A.sides, t) })).filter(x => Number.isFinite(x.s)).sort((a, b) => a.s - b.s);
  const head = el('h1', { tabIndex: -1, textContent: LABEL[v.id] }), how = el('a', { href: '#method', textContent: 'How this is scored' });
  how.onclick = e => { e.preventDefault(); $('method').open = true; $('method').scrollIntoView(); $('method').querySelector('summary').focus({ preventScroll: true }); };
  const kids = [head];
  if (known) {
    const n = el('b', { textContent: out(v.score) }), b = bar([{ at: place(v.score) }], null); n.style.setProperty('--c', tint(v.score));
    const names = el('span', { className: 'names', aria: { hidden: true } }, ...[['woata', 'WOATA'], ['mixed', 'Mixed'], ['goata', 'GOATA']].map(([id, name]) => el('span', { textContent: name, className: id === v.id ? 'me' : '' })));
    kids.unshift(el('p', { className: 'big' }, n, 'out of 10')); kids.push(el('div', { className: 'zones' }, b, names));
    kids.push(el('p', { textContent: `${PLAIN[v.id]}${ranked.length > 1 ? ` Weakest: ${lower(ranked[0].t.name)}. Strongest: ${lower(ranked.at(-1).t.name)}.` : ''}` }));
  } else kids.push(el('p', { textContent: `${v.n < 3 ? `Only ${plural(v.n, 'reading')} came out clear enough, and a label needs at least 3.` : 'Neither foot direction nor heel flick came out clearly, and a label needs at least one of them.'} The usual causes are too few steps, feet hidden or blurred, or a camera that is too far away.` }));
  kids.push(el('p', { className: 'hint' }, 'Made for fun, not an official certification. ', how));
  $('verdict').replaceChildren(...kids); if (had) head.focus({ preventScroll: true });
}

// --- One row for each part -----------------------------------------------------------
const rows = {}, ANKLE = { id: 'ankle', name: 'Inside ankle' };
function buildRows() {
  $('traits').replaceChildren(...[...TRAITS.slice(0, 2), ANKLE, ...TRAITS.slice(2)].map(t => {
    const small = el('small'), n = el('b', { className: 'n' }), scale = el('span', { className: 'slot' }), more = el('div', { className: 'more-in' }), chev = el('span'); chev.innerHTML = ICONS.chevron;
    const b = el('button', { type: 'button', className: 'trait-row', aria: { expanded: false, controls: `more-${t.id}` } }, el('span', { className: 'nm' }, t.name, small), scale, n, chev.firstChild);
    const e = el('div', { className: 'trait' }, el('h3', {}, b), el('div', { className: 'more', id: `more-${t.id}` }, el('div', {}, more)));
    b.onclick = () => pick(S.open === t.id ? null : t.id); rows[t.id] = { e, b, small, n, scale, more, chips: [] };
    return e;
  }));
  S.open = null; $('traits').classList.remove('picked'); TRAITS.forEach(fillRow); buildAnkles();
}
const WHY = {
  way: () => "It wasn't clear which way the person was walking.",
  none: t => t.id === 'trunk' ? 'The head and shoulders are cut off too often.' : "It wasn't visible clearly enough.",
  thin: () => 'There was only 1 clear step, and it takes 2 to call it.',
  wobble: () => 'It changes too much from step to step to call.',
};
function setRow(id, score, marks, small) {
  const r = rows[id]; r.scale.replaceWith(r.scale = bar(marks)); r.small.textContent = small;
  r.n.textContent = Number.isFinite(score) ? out(score) : id === 'ankle' ? 'You decide' : "Can't tell"; r.n.classList.toggle('none', !Number.isFinite(score)); r.n.style.color = Number.isFinite(score) ? tint(score) : '';
}
function fillRow(t) {
  const { A } = S, all = (t.both ? ['B'] : ['L', 'R']).map(f => ({ f, s: A.sides[t.id + f] })), good = all.filter(x => !x.s.reason), r = rows[t.id];
  const marks = good.map(({ f, s }) => ({ at: place(s.score), name: f === 'B' ? '' : f }));
  const short = !good.length ? '' : t.id === 'hip' ? `Within ${Math.max(1, Math.round(Math.abs(good[0].s.v)))}°` : t.both ? upper(brief(t.id, good[0].s.v)) : both(t.id, good.map(x => x.s));
  setRow(t.id, traitScore(A.sides, t), marks, short);

  // What it means here, what to try, then every step.
  const says = good.map(({ f, s }) => t.both ? `${say(t.id, s.v)}.` : `${SIDE[f]}: ${lower(say(t.id, s.v))}.`).join(' '), bad = all.filter(x => x.s.reason), score = traitScore(A.sides, t);
  const miss = bad.length ? `${!t.both && good.length ? `${SIDE[bad[0].f]} foot: can't tell. ` : ''}${WHY[bad[0].s.reason](t)}` : '', close = good.some(x => x.s.near) ? ' This is close to a cutoff, so it could tip either way.' : '';
  const steps = perStep(A, t), group = f => steps.filter(q => t.both || q.foot === f);
  r.chips = [];
  const chips = f => el('div', {}, ...group(f).map(q => {
    const b = el('button', { type: 'button', className: 'chip', textContent: out(q.score), aria: { pressed: false, label: `${SIDE[q.foot]} step ${q.num}: ${say(t.id, q.v)}, ${out(q.score)} out of 10` } }); b.style.setProperty('--c', tint(q.score));
    b.onclick = () => player.show(q); r.chips.push({ b, q }); return b;
  }));
  const list = el('div', { className: 'steps' }); for (const f of t.both ? ['B'] : ['L', 'R']) if (group(f).length) list.append(el('span', { textContent: t.both ? 'Each step' : SIDE[f] }), chips(f));
  const fix = ['foot', 'flick'].includes(t.id) && steps.length ? el('button', { type: 'button', className: 'btn small', textContent: 'Line in the wrong place? Fix it' }) : null;
  if (fix) fix.onclick = () => player.fix(S.pinned?.trait === t.id ? S.pinned : example(worst(A, t)), fix);
  r.more.replaceChildren(...[
    el('p', {}, el('b', { textContent: `${says}${says ? ' ' : ''}` }), `${good.length ? AIM[t.id][score >= 6.5 ? 0 : 1] : ''}${close}${miss ? ` ${miss}` : ''}`),
    el('p', {}, el('b', { textContent: 'Try this: ' }), lower(t.cue)), steps.length ? list : null, fix ? el('div', {}, fix) : null].filter(Boolean));
}
// Opens a row and shows its clearest moment on the video.
function pick(id) {
  S.open = id; $('traits').classList.toggle('picked', !!id);
  for (const [k, r] of Object.entries(rows)) { r.e.classList.toggle('on', k === id); r.b.setAttribute('aria-expanded', k === id); r.e.querySelector('.more').inert = k !== id; }
  if (!id || id === 'ankle') { if (id && !rows.ankle.loaded) { rows.ankle.loaded = true; for (const c of rows.ankle.more.querySelectorAll('canvas')) c.fill(); } return player.clear(); }
  const s = worst(S.A, TRAIT[id]); return s ? player.show(example(s)) : player.clear(id);
}
// Marks the step that is on screen right now.
export function shown(r) { for (const row of Object.values(rows)) for (const c of row.chips) c.b.setAttribute('aria-pressed', !!r && c.q.trait === r.trait && c.q.foot === r.foot && c.q.step === r.step); }

// --- Inside ankle bone, which only a person can judge -------------------------------------
// One hidden copy of the video makes every still, one at a time, so the player is never disturbed.
let queue = Promise.resolve();
function snap(i, foot, size, reach, r) {
  const { A } = S;
  const job = queue.then(async () => {
    const c = el('canvas', { width: size, height: size }), q = c.getContext('2d'), l = A.legs[foot][i], shoe = A.feet[i]?.[foot];
    if (S.A !== A) return c;
    await seek(A.thumbs, A.frames[i].t);
    const mid = shoe ? { x: (shoe.toe.x + shoe.heel.x) / 2, y: (shoe.toe.y + shoe.heel.y) / 2 } : l.heel, w = A.legs.shank * reach, k = size / w, x = mid.x - w / 2, y = mid.y - w * 0.6;
    q.setTransform(k, 0, 0, k, -x * k, -y * k); q.drawImage(A.thumbs, 0, 0, A.W, A.H); q.setTransform(1, 0, 0, 1, 0, 0);
    if (r) stroke(q, shape(A, r).pts.map(p => ({ x: (p.x - x) * k, y: (p.y - y) * k })), tint(r.score), size / 46);
    return c;
  });
  queue = job.catch(() => {}); return job;
}
const shotFor = (r, size) => snap(r.frame, r.foot, size, 1.75, r);
function buildAnkles() {
  const { A } = S, figures = [];
  for (const f of ['L', 'R']) {
    // Show the loaded frame where this foot is least hidden by the other.
    const far = i => Math.hypot(A.legs.L[i].heel.x - A.legs.R[i].heel.x, A.legs.L[i].heel.y - A.legs.R[i].heel.y);
    const frames = A.segs.filter(s => s.foot === f && (s.phase === 'load' || s.phase === 'push')).flatMap(s => { const a = []; for (let i = s.from; i <= s.from + (s.to - s.from) * (s.phase === 'push' ? 0.5 : 1); i++) if (A.feet[i][f] && !A.legs[f][i].guessed) a.push(i); return a; });
    if (!frames.length) continue;
    const at = frames.reduce((a, b) => far(b) > far(a) ? b : a), side = SIDE[f].toLowerCase(), c = el('canvas', { width: 460, height: 460, aria: { role: 'img', label: `Close-up of the ${side} foot while it carries weight` } });
    c.fill = () => snap(at, f, 460, 1.15).then(p => c.getContext('2d').drawImage(p, 0, 0)).catch(() => {});
    const group = el('fieldset', { aria: { label: `Is the ${side} inside ankle bone high or dropped in?` } });
    for (const [val, name] of [['goata', 'High'], ['woata', 'Dropped in'], ['unknown', "Can't tell"]]) {
      const b = el('button', { type: 'button', textContent: name, aria: { pressed: false } });
      b.onclick = () => { S.marks[f] = val; for (const x of group.children) x.setAttribute('aria-pressed', x === b); fillAnkle(); drawOverall(); staleMovie(); const v = result(); $('status').textContent = `The overall score is now ${Number.isFinite(v.score) ? out(v.score) : 'not available'}, ${LABEL[v.id]}.`; };
      group.append(b);
    }
    figures.push(el('figure', {}, el('figcaption', { textContent: `${SIDE[f]} foot` }), c, group));
  }
  rows.ankle.e.hidden = !figures.length; rows.ankle.loaded = false;
  rows.ankle.more.replaceChildren(el('p', { textContent: "GOATA wants the inside ankle bone to stay high while the foot carries your weight. Tracking can't see that bone, so look and decide." }), el('p', {}, el('b', { textContent: 'High: ' }), 'the leg and heel make one straight line. ', el('b', { textContent: 'Dropped in: ' }), 'the bone sinks down and inward.'), el('div', { className: 'ankles' }, ...figures));
  fillAnkle();
}
function fillAnkle() {
  const said = ['L', 'R'].filter(f => MARKED[S.marks[f]]), score = said.length ? said.reduce((a, f) => a + MARKED[S.marks[f]], 0) / said.length : NaN;
  setRow('ankle', score, said.map(f => ({ at: place(MARKED[S.marks[f]]), name: f })), said.length ? said.map(f => `${SIDE[f]} ${S.marks[f] === 'goata' ? 'high' : 'dropped in'}`).join(', ').replace(', R', ', r') : 'Look and mark it');
}

// --- Breakdown video -----------------------------------------------------------------
let making = null, made = null;
const MOVIE = 'Your walk in slow motion. It stops at the moments that decided your score, with an arrow and a short explanation at each one.';
function movieState(state, text = '') {
  const busy = state === 'busy', ready = state === 'ready' || state === 'stale';
  $('movieBar').hidden = $('movieStop').hidden = !busy; $('movieView').hidden = $('movieSave').hidden = !ready; $('movieMake').hidden = busy || state === 'ready';
  $('movieMake').textContent = state === 'stale' ? 'Make it again' : 'Make the video'; $('movieMake').className = `btn${state === 'stale' ? '' : ' main'}`;
  $('movieShare').hidden = !ready || !made?.file || !navigator.canShare?.({ files: [made.file] }) || !matchMedia('(pointer: coarse)').matches;
  $('movieText').textContent = MOVIE; $('movieSaid').textContent = text;
}
export const stopMovie = () => making?.abort();
function resetMovie() { making?.abort(); if (made) { $('movieView').removeAttribute('src'); URL.revokeObjectURL(made.url); made = null; } movieState('idle'); }
function staleMovie() { if (making) making.abort(); if (made) movieState('stale', 'You changed something after making this video, so its scores are out of date.'); }
$('movieStop').addEventListener('click', () => making?.abort());
$('movieShare').addEventListener('click', () => navigator.share({ files: [made.file] }).catch(() => {}));
$('movieMake').addEventListener('click', async () => {
  const A = S.A, mine = making = new AbortController(), began = performance.now(); let told = -1;
  player.stop(); $('movieBar').value = 0; movieState('busy', 'Making the video. Keep this tab open.'); $('movieStop').focus({ preventScroll: true });
  try {
    const blob = await makeMovie(A, result(), { signal: mine.signal, onProgress: share => {
      $('movieBar').value = share; const left = Math.ceil((performance.now() - began) / 1000 * (1 - share) / Math.max(share, 0.01) / 5) * 5;
      if (share > 0.08 && left !== told) { told = left; $('movieText').textContent = left > 5 ? `About ${left} seconds left.` : 'A few seconds left.'; }
    } });
    if (S.A !== A) return;
    if (made) URL.revokeObjectURL(made.url);
    made = { url: URL.createObjectURL(blob), file: new File([blob], 'goatalabs-breakdown.mp4', { type: 'video/mp4' }) };
    $('movieView').src = $('movieSave').href = made.url; making = null;
    movieState('ready', `Ready. ${Math.max(1, Math.round(blob.size / 1e6))} MB, MP4.`); $('movieSave').focus({ preventScroll: true });
  } catch (err) {
    if (making === mine) making = null; if (S.A !== A) return;
    const stopped = err.code === 'cancelled'; if (!stopped) console.error(err);
    movieState(made ? 'stale' : 'idle', stopped ? 'Stopped.' : ERRORS[err.code] ?? ERRORS.movie); $('movieMake').focus({ preventScroll: true });
  }
});
$('card').addEventListener('click', async () => {
  const b = $('card'); b.disabled = true; b.textContent = 'Making the picture';
  try { await saveCard(shotFor); b.textContent = 'Saved'; } catch (err) { console.error(err); b.textContent = "Couldn't save it"; }
  setTimeout(() => { b.disabled = false; b.textContent = 'Save a picture'; }, 1800);
});

// --- The fine print ------------------------------------------------------------------------
function drawNotes() {
  const { A } = S, list = el('ul'), add = (...t) => list.append(el('li', {}, ...t)), L = A.sides.footL, R = A.sides.footR, deg = A.heading.deg;
  if (L.steps && R.steps) { const gap = Math.abs(L.v - R.v); add(gap < 8 ? `Both feet point about the same way: left ${brief('foot', L.v)}, right ${brief('foot', R.v)}.` : `The ${L.v > R.v ? 'left' : 'right'} foot turns out ${Math.round(gap)}° more than the other.`); }
  if (A.heading.known && Math.abs(deg) > 6) add(`The walk heads about ${Math.round(Math.abs(deg))}° to the ${deg > 0 ? 'right' : 'left'} of where the camera points. Foot angles are corrected for that, so one foot can look straighter on screen than it is.`);
  if (A.slowed) add('This clip plays in slow motion, so no walking pace is shown.'); else if (A.pace < 150) add(`Pace: about ${Math.round(A.pace)} steps a minute.`);
  if (A.srcFps <= 30 && !A.slowed) add(`This clip is ${A.srcFps} frames a second, so the heel flick is only caught for a few frames. Slow motion would sharpen it.`);
  if (A.legs.shank < 110) add('The person is small in this picture, so every reading is rougher. Film closer or in higher quality.');
  if (A.truncated) add(`Only the first ${Math.round(A.frames.length / A.fps)} seconds were checked.`);
  const fixed = A.readings.filter(r => r.edited).length; if (fixed) add(`Includes ${plural(fixed, 'line')} you corrected.`);
  $('notes').replaceChildren(list);
}
function drawMethod() {
  if ($('methodBody').childElementCount) return;
  const heads = ['Part', 'Counts as GOATA', 'Counts as WOATA', 'Counts', 'Where it comes from'], times = ['', 'once', 'twice', '3 times', '4 times'];
  $('methodBody').append(
    ...METHOD.intro.map(t => el('p', { textContent: t })), el('ul', {}, ...METHOD.rules.map(t => el('li', { textContent: t }))),
    el('table', {}, el('thead', {}, el('tr', {}, ...heads.map(x => el('th', { scope: 'col', textContent: x })))),
      el('tbody', {}, ...[...TRAITS, METHOD.ankleRow].map(t => el('tr', {}, el('td', { textContent: t.name }), ...['goata', 'woata', 'weight', 'from'].map((k, n) => el('td', { data: { is: heads[n + 1] }, textContent: k === 'weight' ? times[t.weight] : t[k] })))))),
    el('h3', { textContent: 'Why each part matters' }), el('ul', {}, ...TRAITS.map(t => el('li', {}, el('b', { textContent: `${t.name}. ` }), t.why))),
    el('h3', { textContent: 'Sources' }), el('ul', {}, ...METHOD.sources.map(([text, href, about]) => el('li', {}, el('a', { href, textContent: text, target: '_blank', rel: 'noopener' }), ` ${about}`))));
}
