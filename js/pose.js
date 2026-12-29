// Reads a video frame by frame and tracks one person's body points.
// Everything runs in the browser; the video is never uploaded.
import { loadModels, build } from './models.js';
import { CantRead, stopIf } from './errors.js';
import { dropGlitches } from './legs.js';
import { findFacing, followLegs } from './path.js';
import { refill } from './refill.js';

export const MAX_FRAMES = 480;
const FRAMES_PER_STEP = 40; // plenty to catch the heel flick; more only costs time

async function createLandmarker({ lib, files, pose }) {
  return build(lib.PoseLandmarker, files, {
    baseOptions: { modelAssetBuffer: pose }, runningMode: 'VIDEO', numPoses: 3,
    minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3, minTrackingConfidence: 0.3,
  });
}

export function openVideo(url) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    const done = (fn, x) => { clearTimeout(timer); v.onloadeddata = v.onerror = null; fn(x); };
    const timer = setTimeout(() => done(reject, new CantRead('slow')), 15000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    // A browser can play the sound of a clip whose picture it can't read.
    v.onloadeddata = () => v.videoWidth ? done(resolve, v) : done(reject, new CantRead('nopicture'));
    v.onerror = () => done(reject, new CantRead('format'));
    v.src = url;
  });
}

export function seek(video, t) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new CantRead('stalled')), 8000);
    const done = err => { clearTimeout(timer); video.removeEventListener('seeked', ok); err ? reject(err) : resolve(); };
    const ok = () => done();
    video.addEventListener('seeked', ok);
    video.currentTime = t;
  });
}

// Browsers don't report frame rate, so time the gaps between shown frames.
export async function measureFps(video) {
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return 30;
  const times = [];
  const collected = new Promise(resolve => {
    const stop = setTimeout(resolve, 2500);
    const step = (_, meta) => {
      times.push(meta.mediaTime);
      if (times.length > 24) { clearTimeout(stop); resolve(); } else video.requestVideoFrameCallback(step);
    };
    video.requestVideoFrameCallback(step);
  });
  video.playbackRate = 0.5;
  try { await video.play(); await collected; } catch { /* fall through to default */ }
  video.pause(); video.playbackRate = 1;
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter(g => g > 0.002).sort((a, b) => a - b);
  if (gaps.length < 6) return 30;
  const fps = 1 / gaps[Math.floor(gaps.length * 0.3)];
  const known = [24, 25, 30, 50, 60, 120, 240];
  return known.reduce((a, b) => Math.abs(b - fps) < Math.abs(a - fps) ? b : a);
}

// Follow the hips and legs only: shoulders are often cropped and their guessed spots jump around.
const boxOf = pts => {
  const use = [23, 24, 25, 26, 27, 28].map(i => pts[i]);
  const xs = use.map(p => p.x), ys = use.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, h: y1 - y0 };
};

// Several people can be in view. Pick the one path through the clip that moves most smoothly,
// leaning towards the biggest person. Looking at the whole clip at once means a single bad
// frame can't pull the choice onto someone else.
function followOne(seen) {
  const big = Math.max(...seen.flatMap(s => s.people.map(p => p.box.h)), 1);
  const size = p => 0.15 * (1 - p.box.h / big);
  const jump = (a, b) => Math.min(1.5, (Math.hypot(a.box.cx - b.box.cx, a.box.cy - b.box.cy) + Math.abs(a.box.h - b.box.h)) / big);
  const used = seen.map((s, i) => s.people.length ? i : -1).filter(i => i >= 0), from = [];
  let cost = used.length ? seen[used[0]].people.map(size) : [];
  for (let j = 1; j < used.length; j++) {
    const prev = seen[used[j - 1]].people, best = [];
    cost = seen[used[j]].people.map((p, n) => {
      const c = prev.map((q, k) => cost[k] + jump(q, p));
      best[n] = c.indexOf(Math.min(...c));
      return c[best[n]] + size(p);
    });
    from.push(best);
  }
  const frames = seen.map(s => ({ t: s.t, pts: null, w: null }));
  let k = cost.indexOf(Math.min(...cost));
  for (let j = used.length - 1; j >= 0; j--) { const { pts, w } = seen[used[j]].people[k]; Object.assign(frames[used[j]], { pts, w }); if (j) k = from[j - 1][k]; }
  return frames;
}

// Reads body points at a list of times. The tracker needs its clock to always move forward.
function createReader(video, landmarker, signal) {
  const W = video.videoWidth, H = video.videoHeight, canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { willReadFrequently: true });
  let clock = 0;
  // Everyone in one picture: `pts` are the points in the video, `w` the tracker's rough guess of them in 3D, in metres.
  const detect = (source, gapMs, h) => { const got = landmarker.detectForVideo(source, clock += Math.max(1, Math.round(gapMs))); return got.landmarks.map((l, k) => ({ pts: l.map(p => ({ x: p.x * W, y: p.y * h, v: p.visibility })), w: got.worldLandmarks[k].map(({ x, y, z }) => ({ x, y, z })) })); };
  const read = async (times, gapMs, onEach = () => {}) => {
    const seen = [];
    for (const t of times) {
      stopIf(signal);
      await seek(video, t);
      g.drawImage(video, 0, 0, W, H);
      seen.push({ t, people: detect(canvas, gapMs, H).map(p => ({ ...p, box: boxOf(p.pts) })) });
      onEach(seen.length / times.length);
    }
    return followOne(seen);
  };
  let tall = null;
  // The same for a picture that `draw` paints itself, `h` pixels high.
  const look = gapMs => (draw, h) => { if (tall?.height !== h) tall = new OffscreenCanvas(W, h); draw(tall.getContext('2d', { willReadFrequently: true })); return detect(tall, gapMs, h); };
  return { read, look };
}

// How long one step lasts on screen, in seconds. Slowed-down footage gives a long step.
async function stepLength(read, duration) {
  const quick = async (from, len, n) => {
    const frames = await read(Array.from({ length: n }, (_, i) => from + (i + 0.5) * len / n), 1000 * len / n);
    dropGlitches(frames);
    if (frames.filter(f => f.pts).length < n * 0.5) return NaN;
    const { landings, step } = followLegs(frames, findFacing(frames, n / len), n / len);
    return landings.length >= 3 ? step * len / n : NaN;
  };
  const len = Math.min(10, duration), near = await quick((duration - len) * 0.3, len, Math.round(len * 10));
  return Number.isFinite(near) || duration <= 10 ? near : quick(0, Math.min(60, duration), 100);
}

// `onFrame` is called while the video shows a frame, with its number, how many there are, and how many go by in a second.
export async function trackVideo(video, onProgress = () => {}, signal, onFrame = () => {}) {
  const models = await loadModels((mb, total, saved) => onProgress(mb / total, 'load', { mb, total, saved }), signal);
  stopIf(signal);
  const landmarker = await createLandmarker(models);
  try {
    const srcFps = await measureFps(video), { read, look } = createReader(video, landmarker, signal);
    let fps = srcFps;
    while (fps > 60) fps /= 2;
    // Too many frames to read them all: find out how fast the walk plays, then spread the frames
    // so slowed-down clips are covered end to end instead of being cut off.
    if (video.duration * fps > MAX_FRAMES) {
      onProgress(0, 'speed');
      const step = await stepLength(read, video.duration);
      if (Number.isFinite(step)) fps = Math.min(fps, FRAMES_PER_STEP / step);
    }
    const total = Math.max(1, Math.floor(video.duration * fps)), count = Math.min(total, MAX_FRAMES);
    const times = Array.from({ length: count }, (_, i) => Math.min((i + 0.5) / fps, video.duration - 0.001));
    const frames = await read(times, 1000 / fps, p => { onFrame(Math.round(p * count) - 1, count, fps); onProgress(p, 'track'); });
    await refill(video, frames, seek, look(1000 / fps), p => onProgress(p, 'refill'), () => stopIf(signal));
    return { frames, fps, srcFps, W: video.videoWidth, H: video.videoHeight, truncated: total > count };
  } finally { landmarker.close(); }
}
