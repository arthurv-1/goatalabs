// Everything beside and below the player: the overall score, a row for each part, the video and the method.
import { seek } from './open.js';
import { TRAITS, METHOD, SEEN, summarise, traitScore, labelOf, verdict } from './score.js';
import { $, el, SIDE, TRAIT, LABEL, ERRORS, ICONS, lower, upper, plural, say, brief, both, heads, out, AIM } from './words.js';
import { tint, verdictColor, bar, place } from './spectrum.js';
import { marks } from './callout.js';
import { cutout } from './cutout.js';
import { shape, example, worst, perStep } from './guides.js';
import { S } from './state.js';
import { saveCard, saveFile, hasSheet } from './card.js';
import { makeMovie } from './movie.js';

let player = null;
export function start(p) { player = p; }
export const result = () => verdict(S.A.sides);

export function draw() {
  S.A.sides = summarise(S.A.readings);
  drawOverall(); buildRows(); drawNotes(); drawMethod(); resetMovie();
}
// Called when the results are on screen: open the first part that has something to show.
export function open() { const t = TRAITS.find(q => S.A.sides && worst(S.A, q)); t ? pick(t.id) : player.clear(); }
// A line was moved: refresh only what depends on it, so nothing closes or jumps.
export function corrected(r) { S.A.sides = summarise(S.A.readings); drawOverall(); fillRow(TRAIT[r.trait]); drawNotes(); staleMovie(); shown(S.pinned); }

// --- Overall ---------------------------------------------------------------------
export const PLAIN = { goata: 'Mostly the GOATA pattern: feet straight, heels moving away.', woata: 'Mostly the reverse of GOATA, which wants feet straight and heels moving away.', nearGoata: 'More GOATA than WOATA, but not all the way.', nearWoata: 'More WOATA than GOATA, but not all the way.' };
// From the side the feet are all there is to go by.
const FEET = { goata: 'The feet point where the walk goes.', woata: "The feet don't point where the walk goes.", nearGoata: 'The feet point close to where the walk goes.', nearWoata: 'The feet point partly off the line of the walk.' };
const aside = id => S.A.heading.views.every(v => Math.abs(Math.cos(v.deg * Math.PI / 180)) < (SEEN[id] ?? 0));
export const NOTE = "Our own score, made for fun. It isn't an official GOATA certification, isn't connected to GOATA and isn't medical advice.";

const NO_LABEL = 'Neither the direction of the feet nor the heel flick could be read clearly, and a score needs at least one of them. The usual causes are a foot hidden behind the other one, cut off or blurred, too few steps, or a camera that is too far away.';
const MAIN = ['foot', 'flick'];
const list = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0];
// What makes this score less sure than it looks, in one or two sentences.
function doubts(v, only) {
  const { A } = S, gone = v.hidden.map(id => lower(TRAIT[id].name)), one = gone.length === 1;
  if (only && aside('knee')) return `This was filmed from the side, so only the feet could be scored, and from there an angle can be off by about 10°. The other parts count as the exact middle, at half weight${v.held ? ', and a certified GOATA needs the heel flick too' : ''}. A clip from the front or from behind shows everything.`;
  const blank = gone.length ? `${upper(list(gone))} couldn't be read, so ${one ? 'it counts as the exact middle, at half weight' : 'they count as the exact middle, at half weight'}.` : '';
  if (v.held) return `${blank}${blank ? ' ' : ''}A certified GOATA needs a clear look at both foot direction and heel flick, so this stops just short of it.`;
  if (v.hidden.some(id => MAIN.includes(id))) return `${blank} That makes this a rough score.`;
  if (v.missing.length === 1) return `${blank}${blank ? ' ' : ''}This is a rough score, because the direction of the ${lower(SIDE[v.missing[0]])} foot couldn't be read.`;
  if (v.rough) return `${blank}${blank ? ' ' : ''}This is a rough score, because ${['L', 'R'].some(f => MAIN.some(t => A.sides[t + f].steps < 3)) ? 'a foot could only be read on a few steps' : 'the steps differ a lot'}. A longer, steadier clip makes it surer.`;
  return blank;
}
function drawOverall() {
  const { A } = S, v = result(), known = Number.isFinite(v.score), had = document.activeElement === $('verdict').querySelector('h1');
  const ranked = TRAITS.map(t => ({ t, s: traitScore(A.sides, t) })).filter(x => Number.isFinite(x.s)).sort((a, b) => a.s - b.s);
  const only = ranked.length === 1 && ranked[0].t.id === 'foot'; // the feet are all there is to go by
  const head = el('h1', { tabIndex: -1, textContent: LABEL[v.id] }), how = el('a', { href: '#method', textContent: 'How this is scored' });
  how.onclick = e => { e.preventDefault(); $('method').open = true; $('method').scrollIntoView(); $('method').querySelector('summary').focus({ preventScroll: true }); };
  const kids = [head];
  if (known) {
    const n = el('b', { textContent: out(v.score) }), b = bar([{ at: place(v.score) }], null); n.style.setProperty('--c', tint(v.score));
    const names = el('span', { className: 'names', aria: { hidden: true } }, ...['WOATA', 'GOATA'].map(name => el('span', { textContent: name, className: LABEL[v.id].endsWith(name) ? 'me' : '' })));
    kids.unshift(el('p', { className: 'big' }, n, 'out of 10')); kids.push(el('div', { className: 'zones' }, b, names));
    kids.push(el('p', { textContent: `${only ? FEET[labelOf(ranked[0].s)] : PLAIN[v.id]}${ranked.length > 1 ? ` Weakest: ${lower(ranked[0].t.name)}. Strongest: ${lower(ranked.at(-1).t.name)}.` : ''}` }));
  } else kids.push(el('p', { textContent: NO_LABEL }));
  if (!A.used.whole) kids.push(el('p', { textContent: `Scored ${plural(A.used.steps, 'step')}, from ${A.used.seconds.toFixed(1)} of the ${(A.frames.length / A.fps).toFixed(1)} seconds. The rest was left out, because ${A.used.why === 'cropped' ? "the legs couldn't be followed there" : 'the person was turning there'}.` }));
  const doubt = known && doubts(v, only); if (doubt) kids.push(el('p', { textContent: doubt }));
  kids.push(el('p', { className: 'hint' }, 'Made for fun, not an official certification. ', how));
  $('verdict').replaceChildren(...kids); if (had) head.focus({ preventScroll: true });
}

// --- One row for each part -----------------------------------------------------------
const rows = {};
function buildRows() {
  $('traits').replaceChildren(...TRAITS.map(t => {
    const small = el('small'), n = el('b', { className: 'n' }), scale = el('span', { className: 'slot' }), more = el('div', { className: 'more-in' }), chev = el('span'); chev.innerHTML = ICONS.chevron;
    const b = el('button', { type: 'button', className: 'trait-row', aria: { expanded: false, controls: `more-${t.id}` } }, el('span', { className: 'nm' }, t.name, small), scale, n, chev.firstChild);
    const e = el('div', { className: 'trait' }, el('h3', {}, b), el('div', { className: 'more', id: `more-${t.id}` }, el('div', {}, more)));
    b.onclick = () => pick(S.open === t.id ? null : t.id); rows[t.id] = { e, b, small, n, scale, more, chips: [] };
    return e;
  }));
  S.open = null; $('traits').classList.remove('picked'); TRAITS.forEach(fillRow);
}
const WHY = {
  side: () => 'The camera is too far to the side to see this. It shows from the front, from behind or at a small slant.',
  none: t => ({ trunk: 'The head and shoulders are cut off too often.', foot: 'The shoe was hidden, cut off or blurred in every step.' })[t.id] ?? "It wasn't visible clearly enough.",
  thin: () => 'The head and shoulders have to be in the picture for at least 2 steps.',
  wobble: () => 'The steps are too far apart to say anything.',
};
function setRow(id, score, marks, small) {
  const r = rows[id]; r.scale.replaceWith(r.scale = bar(marks)); r.small.textContent = small;
  r.n.textContent = Number.isFinite(score) ? out(score) : "Can't tell"; r.n.classList.toggle('none', !Number.isFinite(score)); r.n.style.color = Number.isFinite(score) ? tint(score) : '';
}
function fillRow(t) {
  const { A } = S, all = (t.both ? ['B'] : ['L', 'R']).map(f => ({ f, s: A.sides[t.id + f] })), good = all.filter(x => !x.s.reason), r = rows[t.id];
  const marks = good.map(({ f, s }) => ({ at: place(s.score), name: f === 'B' ? '' : f }));
  const short = !good.length ? '' : t.both ? upper(brief(t.id, good[0].s.v)) : both(t.id, good.map(x => x.s));
  setRow(t.id, traitScore(A.sides, t), marks, short);

  // What it means here, what to try, then every step.
  const says = good.map(({ f, s }) => t.both ? `${say(t.id, s.v)}.` : `${SIDE[f]}: ${lower(say(t.id, s.v))}.`).join(' '), bad = all.filter(x => x.s.reason), score = traitScore(A.sides, t);
  const miss = bad.length ? `${!t.both && good.length ? `${SIDE[bad[0].f]} foot: can't tell. ` : ''}${WHY[bad[0].s.reason === 'none' && aside(t.id) ? 'side' : bad[0].s.reason](t)}` : '', close = !t.both && good.some(x => x.s.steps === 1) ? ' That was only clear on 1 step of a foot, so it counts half.' : good.some(x => x.s.rough) ? ' The steps differ a lot, so the score stays closer to the middle.' : good.some(x => x.s.near) ? ' This is close to a cutoff, so it could tip either way.' : '';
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
  if (!id) return player.clear();
  const s = worst(S.A, TRAIT[id]); return s ? player.show(example(s)) : player.clear(id);
}
// Marks the step that is on screen right now.
export function shown(r) { for (const row of Object.values(rows)) for (const c of row.chips) c.b.setAttribute('aria-pressed', !!r && c.q.trait === r.trait && c.q.foot === r.foot && c.q.step === r.step); }

// --- Stills for the saved picture ----------------------------------------------------------
// One hidden copy of the video makes every still, one at a time, so the player is never disturbed.
let queue = Promise.resolve();
function snap(i, foot, size, reach, r) {
  const { A } = S;
  const job = queue.then(async () => {
    const c = el('canvas', { width: size, height: size }), q = c.getContext('2d'), l = A.legs[foot][i], seen = A.feet[i]?.[foot], shoe = seen?.fit ?? (seen?.toe && seen);
    if (S.A !== A) return c;
    const picture = await A.stills.at(i) ?? (await seek(A.thumbs, A.frames[i].t), A.thumbs);
    const mid = r?.trait === 'knee' ? shape(A, r).aim : shoe ? { x: (shoe.toe.x + shoe.heel.x) / 2, y: (shoe.toe.y + shoe.heel.y) / 2 } : l.heel, w = A.legs.size[i] * reach, k = size / w, { inner } = A, keep = (v, lo, hi) => hi > lo ? Math.min(hi, Math.max(lo, v)) : v, x = keep(mid.x - w / 2, inner.x, inner.r - w), y = keep(mid.y - w * 0.6, inner.y, inner.b - w); // no black edge where the clip ends
    q.setTransform(k, 0, 0, k, -x * k, -y * k); q.drawImage(picture, 0, 0, A.W, A.H); q.setTransform(1, 0, 0, 1, 0, 0);
    if (r) marks(q, shape(A, r), p => ({ x: (p.x - x) * k, y: (p.y - y) * k }), verdictColor(r.score), size / 110, 1, r.trait === 'foot' ? await cutout(A, picture, i, foot) : null);
    return c;
  });
  queue = job.catch(() => {}); return job;
}
const shotFor = (r, size) => snap(r.frame, r.foot, size, r.trait === 'knee' ? 3 : 1.75, r);
// --- Breakdown video -----------------------------------------------------------------
let making = null, made = null;
const MOVIE = 'Your walk in slow motion. It stops at the moments that decided your score, explains each one, then rewinds and plays it again.';
function movieState(state, text = '') {
  const busy = state === 'busy', ready = state === 'ready' || state === 'stale';
  $('movieBar').hidden = $('movieStop').hidden = !busy; $('movieView').hidden = $('movieSave').hidden = !ready; $('movieMake').hidden = busy || state === 'ready';
  $('movieMake').textContent = state === 'stale' ? 'Make it again' : 'Make the video'; $('movieMake').className = `btn${state === 'stale' ? '' : ' main'}`;
  const sheet = ready && !!made?.file && hasSheet(made.file); $('movieSave').textContent = sheet ? 'Save or share' : 'Download';
  $('movieShare').hidden = sheet || !ready || !made?.file || !navigator.canShare?.({ files: [made.file] }) || !matchMedia('(pointer: coarse)').matches;
  $('movieText').textContent = MOVIE; $('movieSaid').textContent = text;
}
export const stopMovie = () => making?.abort();
function resetMovie() { making?.abort(); if (made) { $('movieView').removeAttribute('src'); URL.revokeObjectURL(made.url); made = null; } movieState('idle'); }
function staleMovie() { if (making) making.abort(); if (made) movieState('stale', 'You changed something after making this video, so its scores are out of date.'); }
$('movieStop').addEventListener('click', () => making?.abort());
// On an iPhone the button opens the share sheet, because a download would end up in Files.
$('movieSave').addEventListener('click', e => { if (made?.file && hasSheet(made.file)) { e.preventDefault(); saveFile(made.file).catch(console.error); } });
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
    const size = `Ready. ${Math.max(1, Math.round(blob.size / 1e6))} MB`;
    movieState('ready', hasSheet(made.file) ? `${size}. In the menu that opens, tap Save Video to put it in your camera roll.` : `${size}, MP4.`); $('movieSave').focus({ preventScroll: true });
  } catch (err) {
    if (making === mine) making = null; if (S.A !== A) return;
    const stopped = err.code === 'cancelled'; if (!stopped) console.error(err);
    movieState(made ? 'stale' : 'idle', stopped ? 'Stopped.' : ERRORS[err.code] ?? ERRORS.movie); $('movieMake').focus({ preventScroll: true });
  }
});
$('card').addEventListener('click', async () => {
  const b = $('card'); b.disabled = true; b.textContent = 'Making the picture';
  try { b.textContent = await saveCard(shotFor) ? 'Saved' : 'Save a picture'; } catch (err) { console.error(err); b.textContent = "Couldn't save it"; }
  setTimeout(() => { b.disabled = false; b.textContent = 'Save a picture'; }, 1800);
});

// --- The fine print ------------------------------------------------------------------------
function drawNotes() {
  const { A } = S, list = el('ul'), add = (...t) => list.append(el('li', {}, ...t)), L = A.sides.footL, R = A.sides.footR;
  if (L.steps && R.steps) { const gap = Math.abs(L.v - R.v); add(gap < 8 ? `Both feet point about the same way: left ${brief('foot', L.v)}, right ${brief('foot', R.v)}.` : `The ${L.v > R.v ? 'left' : 'right'} foot turns out ${Math.round(gap)}° more than the other.`); }
  add(`The walk goes ${[...new Set(A.heading.views.map(v => heads(v.deg)))].join(', then ')}. Every foot angle is measured against that direction, not against the picture.`);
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
      el('tbody', {}, ...TRAITS.map(t => el('tr', {}, el('td', { textContent: t.name }), ...['goata', 'woata', 'weight', 'from'].map((k, n) => el('td', { data: { is: heads[n + 1] }, textContent: k === 'weight' ? times[t.weight] : t[k] })))))),
    el('h3', { textContent: 'Why each part matters' }), el('ul', {}, ...TRAITS.map(t => el('li', {}, el('b', { textContent: `${t.name}. ` }), t.why))),
    el('h3', { textContent: 'Sources' }), el('ul', {}, ...METHOD.sources.map(([text, href, about]) => el('li', {}, el('a', { href, textContent: text, target: '_blank', rel: 'noopener' }), ` ${about}`))));
}
