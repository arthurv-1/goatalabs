// Makes the breakdown video: the clip in slow motion, freezing at each telling moment to explain it.
// Every frame is drawn and encoded on this device, then handed over as an MP4.
import { closeVideo, openVideo, seek } from './open.js';
import { CantRead, stopIf } from './errors.js';
import { TRAITS, traitScore } from './score.js';
import { SIDE, SITE, LABEL, RIVAL, lower, out, explain, versus } from './words.js';
import { tint, drawBar, place } from './spectrum.js';
import { shape, live, example } from './guides.js';
import { CLIP as FONT, clamp, mix, ease, glide, part, box, wrap, stroke, arrow, label, measureLabel } from './callout.js';

const MUXER = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/+esm';
const W = 1080, H = 1920, FPS = 30, HOLD = 3, OUTRO = 5, MOST = 6;
const TITLE = 52; // size of a label's title; everything in the label scales from it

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
  const video = await openVideo(A.url);

  try {
    // --- Plan every frame first, so progress is honest ---
    const moments = choose(A).map(m => ({ ...m, ...shape(A, m.r), at: A.frames[m.r.frame].t })), end = A.frames.at(-1).t;
    // A clip that was already slowed needs less slowing here.
    const real = A.slowed ? clamp(A.pace / 110, 0.05, 1) : 1, slow = (A.srcFps > 45 ? 1 / 4 : 1 / 3) / real, long = end * real > 7, plan = [];
    for (let t = A.frames[0].t, k = 0; t <= end;) {
      if (moments[k] && t >= moments[k].at - 1e-6) { for (let n = 0; n < HOLD * FPS; n++) plan.push({ m: moments[k], h: n / FPS }); k++; continue; }
      // Long walks pass at normal speed between the parts being explained.
      const fast = long && !moments.some(m => Math.abs(m.at - t) * real < 0.55);
      plan.push({ t, fast }); t = Math.min(t + (fast ? 1 / real : slow) / FPS, moments[k]?.at ?? Infinity);
    }
    for (let n = 0; n < OUTRO * FPS; n++) plan.push({ end: n / FPS });

    // --- Camera window ---
    // It stays inside the picture, away from black bars.
    const N = A.inner, w0 = Math.min(N.r - N.x, (N.b - N.y) * W / H), h0 = w0 * H / W, count = A.frames.length;
    const base = i => { let x = 0, n = 0; for (let j = Math.max(0, i - 8); j <= Math.min(count - 1, i + 8); j++) { x += (A.legs.L[j].hip.x + A.legs.R[j].hip.x) / 2; n++; } return { x: clamp(x / n - w0 / 2, N.x, N.r - w0), y: (N.y + N.b - h0) / 2, w: w0 }; };
    const focus = m => { const w = clamp((A.legs.size[m.r.frame] ?? A.legs.shank) * m.tall * 1.06, w0 * 0.42, w0), h = w * H / W; return { x: clamp(m.aim.x - w / 2, N.x, N.r - w), y: clamp(m.aim.y - h * 0.6, N.y, Math.max(N.y, N.b - h)), w }; };
    const index = t => { let i = Math.round(t * A.fps); i = clamp(i, 0, count - 1); while (i > 0 && A.frames[i].t > t + 1e-6) i--; while (i < count - 1 && A.frames[i + 1].t <= t + 1e-6) i++; return i; };
    let at = -1;
    const picture = async (i, win) => {
      if (i !== at) { await seek(video, A.frames[i].t); at = i; }
      const k = W / win.w; g.setTransform(k, 0, 0, k, -win.x * k, -win.y * k); g.imageSmoothingQuality = 'high'; g.drawImage(video, 0, 0, A.W, A.H); return k;
    };

    const pill = text => { g.font = `700 34px ${FONT}`; const w = g.measureText(text).width; box(g, 56, 132, w + 48, 64, 32, 'rgb(10 10 12 / .78)'); g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(text, 80, 176); };
    // Wherever the video ends up, people can see where it came from.
    const mark = () => { g.save(); g.font = `600 25px ${FONT}`; const w = g.measureText(SITE).width + 40; box(g, W - 56 - w, 138, w, 52, 26, 'rgb(10 10 12 / .62)'); g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(SITE, W - 36 - w, 173); g.restore(); };
    const fraction = A.srcFps > 45 ? '1/4 speed' : '1/3 speed';

    async function draw(f) {
      if ('end' in f) { g.setTransform(1, 0, 0, 1, 0, 0); outro(g, A, result, f.end); return; }
      if (!f.m) {
        const i = index(f.t), k = await picture(i, base(i));
        const win = base(i); g.setTransform(1, 0, 0, 1, 0, 0); for (const t of ['foot', 'flick']) for (const l of live(A, t, i)) stroke(g, l.pts.map(p => ({ x: (p.x - win.x) * k, y: (p.y - win.y) * k })), tint(l.score), 10); pill(f.fast ? 'Normal speed' : fraction); mark(); return;
      }
      const { m, h } = f, i = m.r.frame, a = base(i), b = focus(m), z = ease(h / 0.55) * (1 - glide((h - HOLD + 0.4) / 0.4)), win = { x: mix(a.x, b.x, z), y: mix(a.y, b.y, z), w: mix(a.w, b.w, z) };
      const k = await picture(i, win), on = p => ({ x: (p.x - win.x) * k, y: (p.y - win.y) * k }), aim = on(m.aim), color = tint(m.r.score);
      g.setTransform(1, 0, 0, 1, 0, 0);
      const dim = g.createRadialGradient(aim.x, aim.y, 240, aim.x, aim.y, 1050); dim.addColorStop(0, 'rgb(5 5 6 / 0)'); dim.addColorStop(1, `rgb(5 5 6 / ${0.66 * z})`); g.fillStyle = dim; g.fillRect(0, 0, W, H);
      g.save(); g.globalAlpha = 1 - part(h, HOLD - 0.4, HOLD - 0.12);
      const lt = glide(part(h, 0.25, 0.65)); if (m.dash) stroke(g, m.dash.map(on), '#fff', 6, lt, [2.6, 3]); stroke(g, m.pts.map(on), color, 14, lt);
      const info = { title: `${m.t.name}${m.f === 'B' ? '' : `, ${lower(SIDE[m.f])}`}`, text: explain(m.t.id, m.r.v, m.r.grade), score: m.r.score, grade: m.r.grade };
      // Keep the label clear of the body part and of the buttons apps lay over the right and bottom edges.
      const size = measureLabel(g, info, TITLE, 880, FONT), above = aim.y > 860, x = clamp(aim.x - size.w * 0.6, 60, W - 100 - size.w), y = above ? Math.max(220, aim.y - 330 - size.h) : Math.min(1440 - size.h, aim.y + 330);
      const from = { x: x + size.w * (aim.x > x + size.w / 2 ? 0.36 : 0.64), y: above ? y + size.h + 20 : y - 20 }, d = Math.hypot(aim.x - from.x, aim.y - from.y) || 1, to = { x: aim.x - (aim.x - from.x) / d * 48, y: aim.y - (aim.y - from.y) / d * 48 };
      arrow(g, from, to, 9, glide(part(h, 0.6, 0.95))); label(g, info, size, x, y, TITLE, part(h, 0.45, 0.8)); g.restore(); mark();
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
  finally { if (enc.state !== 'closed') enc.close(); closeVideo(video); }
}

// The closing card: overall score, label, and where every part landed.
function outro(g, A, v, t) {
  g.fillStyle = '#050506'; g.fillRect(0, 0, W, H); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const text = (s, x, y, px, weight, color, right) => { g.font = `${weight} ${px}px ${FONT}`; g.fillStyle = color; g.textAlign = right ? 'right' : 'left'; g.fillText(s, x, y); const w = g.measureText(s).width; g.textAlign = 'left'; return w; };
  const name = text('goata', 80, 236, 46, 500, '#fff'); text('LABS', 80 + name, 236, 46, 800, '#fff'); text(SITE, W - 80, 236, 34, 500, '#d2d2d7', true);
  if (Number.isFinite(v.score)) { const now = mix(1, v.score, ease(t / 1.1)), n = text(out(now), 72, 530, 290, 800, tint(now)); text('out of 10', 72 + n + 26, 530, 54, 500, '#a3a3ab'); }
  const s = ease(part(t, 0.7, 1.1)); g.save(); g.globalAlpha = clamp(s * 1.5); text(LABEL[v.id], 80, 660 + (1 - s) * 40, 92, 800, '#fff');
  if (Number.isFinite(v.score)) { const w = text(`${versus(v.score)}.`, 80, 736 + (1 - s) * 40, 40, 700, '#fff'); text(`His clip scored ${out(RIVAL.score)}.`, 80 + w + 12, 736 + (1 - s) * 40, 40, 500, '#a3a3ab'); }
  g.restore();
  TRAITS.forEach((q, i) => {
    const score = traitScore(A.sides, q), y = 850 + i * 226, own = (q.both ? ['B'] : ['L', 'R']).map(f => A.sides[q.id + f]).filter(x => !x.reason); text(q.name, 80, y, 48, 700, '#fff');
    text(Number.isFinite(score) ? out(score) : "Can't tell", W - 80, y, Number.isFinite(score) ? 60 : 40, Number.isFinite(score) ? 800 : 500, Number.isFinite(score) ? tint(score) : '#a3a3ab', true);
    drawBar(g, 80, y + 80, W - 160, 18, own.map(x => ({ at: place(x.score), name: q.both ? '' : x.foot })), { t: ease(part(t, 0.3 + i * 0.12, 1.3 + i * 0.12)), font: FONT });
  });
  g.font = `500 30px ${FONT}`; wrap(g, "goataLABS's own score, made for fun. Not an official GOATA certification, not connected to GOATA and not medical advice.", W - 160).forEach((l, i) => text(l, 80, 1766 + i * 42, 30, 500, '#a3a3ab'));
}
