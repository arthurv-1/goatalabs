// Opens a video and shows any moment of it.
// iPhones and iPads need extra care: they only read a video's picture once it has been moved or played,
// and just after a jump they can still hand over the picture from before it.
import { CantRead, stopIf } from './errors.js';

const APPLE = /^Apple/.test(navigator.vendor); // Safari, and every browser on an iPhone or iPad
const COPY = 200e6; // bytes. A bigger file isn't copied into memory
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Apple can put a video to sleep when it isn't part of the page, so it gets a spot nobody sees.
let shelf = null;
function place(v) {
  if (!shelf) { shelf = document.createElement('div'); shelf.setAttribute('aria-hidden', 'true'); shelf.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:.01;pointer-events:none'; document.body.append(shelf); }
  v.style.cssText = 'width:1px;height:1px'; shelf.append(v);
}

// `tapped`: somebody pressed a button just now, which lets a video play even in Low Power Mode.
export function openVideo(url, { tapped = false, signal } = {}) {
  const v = document.createElement('video'), timers = [], EVENTS = ['loadeddata', 'canplay', 'seeked', 'timeupdate', 'playing'];
  v.muted = v.defaultMuted = v.playsInline = true; v.preload = 'auto';
  if (APPLE) place(v);
  return new Promise((resolve, reject) => {
    let head = false, refused = false;
    const after = (ms, fn) => timers.push(setTimeout(fn, ms));
    const end = err => {
      timers.forEach(clearTimeout); for (const e of EVENTS) v.removeEventListener(e, look);
      v.onloadedmetadata = v.onerror = null; signal?.removeEventListener('abort', stop); v.pause();
      if (err) { closeVideo(v); reject(err); } else resolve(v);
    };
    const stop = () => end(new CantRead('cancelled'));
    // A browser can play the sound of a clip whose picture it can't read.
    const look = () => { if (v.readyState >= 2) end(v.videoWidth ? null : new CantRead('nopicture')); };
    const play = () => { if (v.readyState < 2) v.play().then(() => { v.pause(); look(); }, e => { refused = e.name === 'NotAllowedError'; }); };
    for (const e of EVENTS) v.addEventListener(e, look);
    v.onerror = () => end(new CantRead('format'));
    v.onloadedmetadata = () => {
      if (head) return; head = true;
      // Most browsers show the first picture by themselves. If not, jump a tiny bit, and if that isn't enough, play for a moment.
      after(250, () => { if (v.readyState < 2) v.currentTime = 0.001; });
      after(900, play); after(2500, play);
      // Only a press helps when the device won't let it play, so don't keep anybody waiting.
      after(3200, () => { if (refused) end(new CantRead('asleep')); }); after(7000, () => end(new CantRead('asleep')));
    };
    after(8000, () => { if (!head) end(new CantRead('slow')); });
    signal?.addEventListener('abort', stop);
    v.src = url;
    if (tapped) play();
  });
}

export function closeVideo(v) { if (!v) return; v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }

// Opens the file somebody picked. If the browser can't get into the file itself, a copy in memory often does work.
export async function openClip(file, { tapped, signal } = {}) {
  let url = URL.createObjectURL(file);
  try { return { url, file, video: await openVideo(url, { tapped, signal }) }; }
  catch (err) {
    URL.revokeObjectURL(url);
    if (err.code !== 'slow' && err.code !== 'format') throw err;
    const copy = err.code === 'slow' && file.size <= COPY; let bytes;
    try { bytes = await (copy ? file : file.slice(0, 1024)).arrayBuffer(); } catch (e) { throw new CantRead('unread', e); }
    stopIf(signal); if (!copy) throw err;
    file = new Blob([bytes], { type: file.type || 'video/mp4' }); url = URL.createObjectURL(file);
    try { return { url, file, video: await openVideo(url, { signal }) }; } catch (e) { URL.revokeObjectURL(url); throw e; }
  }
}

// --- Jumping to a moment ---------------------------------------------------------
const TINY = 64; let small = null;
const seen = new WeakMap(); // the last picture of each video, very small
const delays = new WeakMap(); // how late the latest new pictures of each video were, in ms
function peek(video) {
  small ??= new OffscreenCanvas(TINY, TINY).getContext('2d', { willReadFrequently: true });
  small.clearRect(0, 0, TINY, TINY); small.drawImage(video, 0, 0, TINY, TINY);
  return small.getImageData(0, 0, TINY, TINY).data;
}
// The same picture can come back with slightly different colours, so only real movement counts as a difference.
const alike = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 8 && ++n > 6) return false; return true; };

export function seek(video, t) {
  return new Promise((resolve, reject) => {
    const far = Math.abs(video.currentTime - t), moved = far > 1e-4, late = delays.get(video) ?? [], long = far > 0.15 ? 2500 : late.length < 4 ? 1500 : Math.max(150, 3 * Math.max(...late)), last = seen.get(video), watch = APPLE && moved;
    const old = watch ? (last?.t === video.currentTime ? last.d : peek(video)) : null;
    let over = false;
    const done = err => { if (over) return; over = true; clearTimeout(timer); clearTimeout(nudge); video.removeEventListener('seeked', ok); err ? reject(err) : resolve(); };
    // Wait until the picture really is a new one, because an old one must never be measured. Two moments can look exactly the same
    // too, so wait no longer than this phone is usually late. After a big jump that can be seconds in a 4K clip.
    const ok = async () => {
      if (!watch) return done();
      clearTimeout(nudge); // it is awake, only the picture is late
      video.removeEventListener('seeked', ok);
      for (const from = performance.now(); !over; await sleep(6)) {
        const d = peek(video), empty = d[3] === 0, spent = performance.now() - from;
        const fresh = !empty && !alike(d, old); if (fresh) delays.set(video, [...late, spent].slice(-8));
        if (fresh || spent > (empty ? 1500 : long)) { seen.set(video, { t: video.currentTime, d }); return done(); }
      }
    };
    const timer = setTimeout(() => done(new CantRead('stalled')), 8000);
    // Playing for a moment wakes a video that fell asleep.
    const nudge = setTimeout(() => { const again = () => { if (over) return; video.pause(); video.currentTime = t; }; video.play().then(again, again); }, 3000);
    video.addEventListener('seeked', ok);
    video.currentTime = t;
  });
}
