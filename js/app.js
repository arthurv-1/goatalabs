// Loading a video, the waiting screen, and moving between the three screens.
import { $, ERRORS, LABEL } from './words.js';
import { S } from './state.js';
import { analyze } from './analyze.js';
import { openClip, openVideo, closeVideo } from './open.js';
import { CantRead } from './errors.js';
import { TERMS, verdict } from './score.js';
import * as player from './player.js';
import * as report from './report.js';

const TITLE = document.title;
let shown = 'start', lastFile = null, control = null;

$('meaning').textContent = TERMS;
const announce = text => { $('status').textContent = ''; setTimeout(() => { $('status').textContent = text; }, 60); };

function show(id) {
  shown = id;
  for (const s of ['start', 'working', 'results']) $(s).hidden = s !== id;
  $('again').hidden = id !== 'results';
  $('last').hidden = !S.A;
  document.body.dataset.at = id;
  document.title = id === 'results' ? 'Your result - goataLABS' : TITLE;
  scrollTo(0, 0);
}
function openStart() { player.stop(); show('start'); $('file').focus({ preventScroll: true }); }
function openResults() {
  show('results'); player.resize();
  $('verdict').querySelector('h1')?.focus({ preventScroll: true });
}

// --- Choosing a video --------------------------------------------------------
$('file').addEventListener('change', e => {
  const file = e.target.files[0];
  e.target.value = ''; // so picking the same file again still counts as a choice
  if (file) run(file);
});
$('retry').addEventListener('click', () => lastFile && run(lastFile, true));
$('pick').addEventListener('click', () => $('file').click());
$('again').addEventListener('click', () => { history.state?.walk ? history.back() : openStart(); });
$('last').addEventListener('click', () => { history.pushState({ walk: 1 }, ''); openResults(); });
addEventListener('popstate', e => { if (shown === 'working') return; e.state?.walk && S.A ? openResults() : openStart(); });
if (history.state?.walk) history.replaceState(null, ''); // a refresh starts clean

// A video can be dropped anywhere. Anything else would make the browser leave the page.
let depth = 0;
const over = on => document.body.classList.toggle('over', on);
addEventListener('dragenter', e => { e.preventDefault(); depth++; over(shown !== 'working'); });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; over(false); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault(); depth = 0; over(false);
  const file = e.dataTransfer?.files[0];
  if (file && shown !== 'working') run(file);
});

// --- Waiting -----------------------------------------------------------------
const PARTS = {
  open: ['Opening the video', 0, 0], load: ['Downloading the tracker', 0, 0], speed: ['Checking how fast the walk plays', 0, 0.02],
  track: ['Following the body', 0.02, 0.36], refill: ['Finding the legs again', 0.36, 0.4], shoes: ['Outlining each foot', 0.4, 0.95], measure: ['Measuring each step', 0.95, 1],
};
// How long is left, from how fast the last few pictures went. The first ones are far slower, because the phone or computer is
// still warming up, and now and then one hangs. The middle one of the recent times ignores both.
export function clock() {
  let last = null, pace = [], shown = NaN;
  return {
    next() { last = null; pace = []; },
    // `share` is how much of this part is done, `more` how long everything after it takes, in times this part.
    left(share, more, now = performance.now()) {
      if (last && share > last.share) pace.push((now - last.now) / 1000 / (share - last.share));
      last = { share, now }; if (pace.length > 24) pace.shift();
      if (pace.length < 8) return shown;
      const left = [...pace].sort((x, y) => x - y)[pace.length >> 1] * (1 - share + more);
      return shown = Number.isFinite(shown) ? shown + (left - shown) * 0.15 : left;
    },
  };
}
export const inWords = left => !Number.isFinite(left) ? 'Warming up' : left > 100 ? `About ${Math.round(left / 60)} minutes left` : left > 50 ? 'About a minute left' : left > 12 ? `About ${Math.ceil(left / 10) * 10} seconds left` : 'A few seconds left';
function waiting() {
  const time = clock(); let part = '', told = 0;
  $('bar').value = 0;
  const paint = (id, share, info) => {
    const [name, from, to] = PARTS[id];
    if (id !== part) { part = id; time.next(); $('stageName').textContent = name; $('stageNote').textContent = id === 'speed' ? 'This is a longer clip, so this takes a few extra seconds.' : ''; announce(name); }
    const loading = id === 'load', all = loading ? share : from + (to - from) * share;
    $('bar').value = all; $('percent').textContent = `${Math.round(all * 100)}%`;
    document.title = loading || !all ? `${name} - goataLABS` : `${Math.round(all * 100)}% - goataLABS`;
    if (loading) {
      $('stageNote').textContent = info.saved ? 'Already on this device.' : `${Math.round(info.mb)} of ${Math.round(info.total)} MB. This only happens on your first visit.`;
    } else if (id === 'track' || id === 'shoes') {
      // Outlining the feet takes a bit longer than following the body, so allow for it.
      const left = time.left(share, id === 'track' ? 1.4 : 0) + 4, now = performance.now();
      if (now - told > 1000) { told = now; $('stageNote').textContent = `${inWords(left)}. Keep this tab open.`; }
    }
  };
  paint('open', 0);
  return paint;
}
$('cancel').addEventListener('click', () => control?.abort());

const isVideo = f => f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm|mkv|avi|3gp|ogv)$/i.test(f.name);
const awake = async () => { try { return await navigator.wakeLock?.request('screen'); } catch { return null; } };

async function run(file, tapped = false) {
  player.stop(); report.stopMovie(); lastFile = file; $('error').hidden = true;
  if (!isVideo(file)) return fail('notvideo');
  control = new AbortController();
  show('working'); $('stageName').focus({ preventScroll: true });
  // Opening starts right away, because after a press a phone allows a video to play only for a moment.
  const { signal } = control, paint = waiting(), opening = openClip(file, { tapped, signal }), before = S.A; let clip = null, lock = null;
  try {
    [clip, lock] = await Promise.all([opening, awake()]);
    const { url, video } = clip, A = await analyze(url, paint, signal, video);
    A.thumbs = await openVideo(url).catch(() => video); // a second copy, so step pictures never move the player
    S.A = A; S.trait = S.pinned = S.edit = null; S.wide = false; S.frame = 0;
    report.draw();
    if (before) { closeVideo(before.video); closeVideo(before.thumbs); URL.revokeObjectURL(before.url); }
    history.state?.walk ? 0 : history.pushState({ walk: 1 }, '');
    openResults(); player.open(); report.open();
    announce(`Finished. ${LABEL[verdict(A.sides).id]}.`);
  } catch (err) {
    if (clip) { closeVideo(clip.video); URL.revokeObjectURL(clip.url); }
    const code = err instanceof CantRead ? err.code : 'other';
    if (code !== 'cancelled') console.error(err);
    if (history.state?.walk) history.replaceState(null, '');
    code === 'cancelled' ? (openStart(), announce('Cancelled.')) : fail(code);
  } finally { lock?.release().catch(() => {}); }
}

function fail(code) {
  show('start');
  $('errorText').textContent = ERRORS[code];
  // Trying again only helps when the clip itself wasn't the problem. Otherwise show what to pick instead.
  const clip = ['notvideo', 'format', 'nopicture', 'short', 'nobody', 'turning', 'cropped', 'steps', 'feet'].includes(code);
  $('retry').hidden = clip; $('pick').hidden = !clip; $('howto').hidden = !clip || ['notvideo', 'format', 'nopicture'].includes(code);
  $('error').hidden = false;
  $('file').focus({ preventScroll: true }); $('error').scrollIntoView({ block: 'nearest' });
}

player.start(report);
report.start(player);
