// Makes the breakdown video: the clip in slow motion. At each telling moment it stops, explains it, rewinds a little and plays
// it once more before it goes on. The lines and the dimmed surroundings belong to the stop: the replay is plain footage.
// Every frame is drawn and encoded on this device, then handed over as an MP4.
import { closeVideo, openVideo } from './open.js';
import { openFrames } from './frames.js';
import { CantRead, stopIf } from './errors.js';
import { TRAITS, traitScore } from './score.js';
import { LABEL, partName, out, angle, explain } from './words.js';
import { tint, verdictColor, drawBar, place } from './spectrum.js';
import { shape, follow, bodyAt, example } from './guides.js';
import { FONT, clamp, mix, ease, glide, part, wrap, marks, dim, DIM, degrees, degreeSpot, placeWords, caption, measureCaption } from './callout.js';
import { cutout, person } from './cutout.js';

const MUXER = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/+esm';
const W = 1080, H = 1920, FPS = 30, OUTRO = 5, MOST = 6;
const HOLD = 2.4, BACK = 0.8, AGAIN = 1.3, LEAVE = 0.45, REWIND = 0.5; // seconds: stopped, rewinding, playing it again, moving on, and how much of the walk is rewound
const FADE = 0.3; // seconds the lines and the dimming take to go, just before the rewind
const TITLE = 58; // size of the name of the body part, next to its score and reason
// Where the angle and the words may go: clear of the buttons that apps lay over the top, right and bottom edges.
const ROOM = { x: 60, y: 200, r: W - 60, b: 1560 }, WORDS = { x: 64, y: 220, r: W - 84, b: 1500 };

// The moments worth stopping for: both feet for the two traits that count most, then the strongest of the rest.
function choose(A) {
  const all = TRAITS.flatMap(t => (t.both ? ['B'] : ['L', 'R']).map(f => ({ t, f, s: A.sides[t.id + f] }))).filter(x => Number.isFinite(x.s.score)).map(x => { const r = example(x.s); return { ...x, r, pull: Math.abs(r.score - 5.5) }; });
  const main = all.filter(x => x.t.weight >= 4), rest = all.filter(x => x.t.weight < 4).sort((a, b) => b.pull - a.pull), picked = [...main];
  for (const x of rest) if (picked.length < MOST && !picked.some(p => p.t === x.t)) picked.push(x);
  return picked.sort((a, b) => a.r.frame - b.r.frame);
}

async function encoder(onChunk, onError) {
  if (typeof VideoEncoder === 'undefined') throw new CantRead('encoder');
  for (const [codec, name] of [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42E028', 'avc'], ['vp09.00.40.08', 'vp9']]) {
    const config = { codec, width: W, height: H, bitrate: 5e6, framerate: FPS };
    if (!(await VideoEncoder.isConfigSupported(config).catch(() => ({}))).supported) continue;
    const e = new VideoEncoder({ output: onChunk, error: onError }); e.configure(config);
    return { e, name };
  }
  throw new CantRead('encoder');
}

export async function makeMovie(A, result, { onProgress, signal }) {
  let lib; try { lib = await import(MUXER); } catch (err) { throw new CantRead('muxer', err); }
  await Promise.all([500, 700, 800].map(w => document.fonts?.load(`${w} 40px "TikTok Sans"`))).catch(() => {});
  let muxer = null, broke = null;
  const { e: enc, name } = await encoder((chunk, meta) => muxer.addVideoChunk(chunk, meta), err => { broke = err; });
  muxer = new lib.Muxer({ target: new lib.ArrayBufferTarget(), video: { codec: name, width: W, height: H }, fastStart: 'in-memory' });
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { alpha: false });
  const video = await openVideo(A.url), pics = await openFrames(video, A.file), times = A.frames.map(f => f.t);

  try {
    // --- Plan every frame first, so progress is honest ---
    const moments = choose(A).map(m => ({ ...m, tall: shape(A, m.r).tall * (m.t.weight >= 4 ? 0.8 : 1), at: A.frames[m.r.frame].t })), end = A.frames.at(-1).t;
    // A clip that was already slowed needs less slowing here.
    const real = A.slowed ? clamp(A.pace / 110, 0.05, 1) : 1, slow = (A.srcFps > 45 ? 1 / 4 : 1 / 3) / real, long = end * real > 7, plan = [];
    for (let t = A.frames[0].t, k = 0; t <= end;) {
      if (moments[k] && t >= moments[k].at - 1e-6) {
        const m = moments[k++], back = m.back = Math.min(REWIND / real, m.at - A.frames[0].t), next = moments[k]?.at ?? end, add = (secs, at, lit, leave = () => 0) => { for (let n = 1, all = Math.round(secs * FPS); n <= all; n++) plan.push({ m, h: ++m.said / FPS, t: at(n / all), lit: lit(n / all * secs), leave: leave(n / all) }); };
        const again = back > 0.15 / real, on = () => 1, off = () => 0; m.said = -1; add(HOLD, () => m.at, again ? s => 1 - part(s, HOLD - FADE, HOLD - 0.05) : on);
        if (again) { add(BACK, u => m.at - back * glide(u), off); add(Math.min(AGAIN, back / slow), u => m.at - back * (1 - u), off); } else add(1.3, () => m.at, on);
        t = Math.min(m.at + LEAVE * slow, next); add(LEAVE, u => mix(m.at, t, u), again ? off : on, u => u); t += 1e-4; continue;
      }
      // Long walks pass at normal speed between the parts being explained.
      const fast = long && !moments.some(m => Math.abs(m.at - t) * real < 0.55);
      plan.push({ t, fast }); t = Math.min(t + (fast ? 1 / real : slow) / FPS, moments[k]?.at ?? Infinity);
    }
    for (let n = 0; n < OUTRO * FPS; n++) plan.push({ end: n / FPS });

    // --- Camera window ---
    // It stays inside the picture, away from black bars.
    const N = A.inner, w0 = Math.min(N.r - N.x, (N.b - N.y) * W / H), h0 = w0 * H / W, count = A.frames.length;
    const base = i => { let x = 0, n = 0; for (let j = Math.max(0, i - 8); j <= Math.min(count - 1, i + 8); j++) { x += (A.legs.L[j].hip.x + A.legs.R[j].hip.x) / 2; n++; } return { x: clamp(x / n - w0 / 2, N.x, N.r - w0), y: (N.y + N.b - h0) / 2, w: w0 }; };
    const focus = (m, aim) => { const w = clamp((A.legs.size[m.r.frame] ?? A.legs.shank) * m.tall * 1.06, w0 * 0.42, w0), h = w * H / W; return { x: clamp(aim.x - w / 2 + (m.dx ?? 0) * w, N.x, N.r - w), y: clamp(aim.y - h * 0.6, N.y, Math.max(N.y, N.b - h)), w }; };
    const index = t => { let i = Math.round(t * A.fps); i = clamp(i, 0, count - 1); while (i > 0 && A.frames[i].t > t + 1e-6) i--; while (i < count - 1 && A.frames[i + 1].t <= t + 1e-6) i++; return i; };
    // What to look at around a moment, without the small shakes.
    const steady = (m, i) => { let x = 0, y = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(count - 1, i + 2); j++) { const { aim } = follow(A, m.r, j); x += aim.x; y += aim.y; n++; } return { x: x / n, y: y / n }; };
    pics.sharpen(w0 * 0.42, W, 0.6); let at = -1, shown = null;
    const picture = async (i, win) => {
      if (i !== at) { shown = await pics.at(times, i, i < at ? -1 : 1); at = i; }
      const k = W / win.w; g.setTransform(k, 0, 0, k, -win.x * k, -win.y * k); g.imageSmoothingQuality = 'high'; g.drawImage(shown, 0, 0, A.W, A.H); return k;
    };

    // Picks the camera's place for a moment together with the place for its words: next to the drawing, where they cover as
    // little of the person as possible, also while the step is played again.
    const arrange = m => {
      const info = { title: partName(m.t.id, m.r.foot), text: explain(m.t.id, m.r.v, m.r.grade), score: m.r.score }, back = [0, 0.33, 0.66, 1].map(u => index(m.at - u * m.back)), num = angle(m.t.id, m.r.v); let best = null;
      for (const wide of [450, 350]) for (const dx of [0, -0.15, 0.15]) {
        const size = measureCaption(g, info, TITLE, wide), see = i => { const win = focus({ ...m, dx }, steady(m, i)), k = W / win.w; return { k, on: p => ({ x: (p.x - win.x) * k, y: (p.y - win.y) * k }) }; }, { k, on } = see(back[0]), mark = shape(A, m.r), boxes = [];
        const dots = back.flatMap((i, n) => { const v = see(i); return bodyAt(A, i, n ? 0.25 : 1).map(d => ({ ...v.on(d), r: d.r * v.k, w: d.w })); });
        if (mark.tag && num) { const p = degreeSpot(mark, on, 58, ROOM); boxes.push({ x: p.x - 110, y: p.y - 70, w: 220, h: 140 }); }
        const spot = placeWords(size.w, size.h, WORDS, mark, on, dots, boxes, 44); spot.cost += Math.abs(dx) * 1.5 + size.lines.length * 0.25; if (!best || spot.cost < best.spot.cost) best = { spot, dx, size, info };
      }
      Object.assign(m, best);
    };

    async function draw(f) {
      if ('end' in f) { g.setTransform(1, 0, 0, 1, 0, 0); outro(g, A, result, f.end); return; }
      if (!f.m) {
        const i = index(f.t); await picture(i, base(i));
        return;
      }
      const { m, h } = f; if (!m.spot) arrange(m); const i = index(f.t), now = follow(A, m.r, i), z = ease(h / 0.55) * (1 - glide(f.leave)), a = base(i), b = focus(m, steady(m, i)), win = { x: mix(a.x, b.x, z), y: mix(a.y, b.y, z), w: mix(a.w, b.w, z) };
      const k = await picture(i, win), on = p => ({ x: (p.x - win.x) * k, y: (p.y - win.y) * k }), aim = on(now.aim), color = verdictColor(m.r.score);
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (f.lit > 0) {
        const who = await person(A, shown, i), cut = now.flat ? await cutout(A, shown, i, m.r.foot) : null, t = part(h, 0.25, 1.15);
        dim(g, on, who, aim, DIM * z * f.lit);
        g.save(); g.globalAlpha = now.show * (1 - f.leave) * f.lit; marks(g, now, on, color, 8, t, cut); degrees(g, now, on, angle(m.t.id, m.r.v), 58, t, ROOM, m); g.restore();
      }
      g.save(); g.globalAlpha = 1 - f.leave; caption(g, m.info, m.size, m.spot, TITLE, color, part(h, 0.45, 0.8)); g.restore();
    }

    for (let n = 0; n < plan.length; n++) {
      stopIf(signal); if (broke) throw new CantRead('movie', broke);
      await draw(plan[n]);
      const frame = new VideoFrame(c, { timestamp: Math.round(n * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(frame, { keyFrame: n % 60 === 0 }); frame.close();
      while (enc.encodeQueueSize > 6 && !broke) await new Promise(r => setTimeout(r, 4));
      if (n % 5 === 0) { onProgress(n / plan.length); await new Promise(r => setTimeout(r)); }
    }
    await enc.flush(); if (broke) throw new CantRead('movie', broke);
    muxer.finalize(); onProgress(1);
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } catch (err) { throw err instanceof CantRead ? err : new CantRead('movie', err); }
  finally { if (enc.state !== 'closed') enc.close(); pics.close(); closeVideo(video); }
}

// The closing card: overall score, label, and where every part landed.
function outro(g, A, v, t) {
  g.fillStyle = '#050506'; g.fillRect(0, 0, W, H); g.translate(0, -90); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const text = (s, x, y, px, weight, color, right) => { g.font = `${weight} ${px}px ${FONT}`; g.fillStyle = color; g.textAlign = right ? 'right' : 'left'; g.fillText(s, x, y); const w = g.measureText(s).width; g.textAlign = 'left'; return w; };
  if (Number.isFinite(v.score)) { const now = mix(1, v.score, ease(t / 1.1)), n = text(out(now), 72, 530, 290, 800, tint(now)); text('out of 10', 72 + n + 26, 530, 54, 500, '#a3a3ab'); }
  const s = ease(part(t, 0.7, 1.1)); g.save(); g.globalAlpha = clamp(s * 1.5); text(LABEL[v.id], 80, 660 + (1 - s) * 40, 92, 800, '#fff');
  g.restore();
  TRAITS.forEach((q, i) => {
    const score = traitScore(A.sides, q), y = 850 + i * 226, own = (q.both ? ['B'] : ['L', 'R']).map(f => A.sides[q.id + f]).filter(x => !x.reason); text(q.name, 80, y, 48, 700, '#fff');
    text(Number.isFinite(score) ? out(score) : "Can't tell", W - 80, y, Number.isFinite(score) ? 60 : 40, Number.isFinite(score) ? 800 : 500, Number.isFinite(score) ? tint(score) : '#a3a3ab', true);
    drawBar(g, 80, y + 80, W - 160, 18, own.map(x => ({ at: place(x.score), name: q.both ? '' : x.foot })), { t: ease(part(t, 0.3 + i * 0.12, 1.3 + i * 0.12)), font: FONT });
  });
  g.font = `500 30px ${FONT}`; wrap(g, "Made for fun. Not an official GOATA certification, not connected to GOATA and not medical advice.", W - 160).forEach((l, i) => text(l, 80, 1766 + i * 42, 30, 500, '#a3a3ab'));
}
