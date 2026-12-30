// Hands out the pictures of a clip for the analysis, each one copied out once and made smaller.
// Jumping through a video is very slow on a phone: for every jump it unpacks everything since the last complete picture, which
// takes seconds in a big 4K clip. So the file is unpacked straight through instead. Where that isn't possible, it jumps after all.
import { seek } from './open.js';
import { CantRead } from './errors.js';

const LIB = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs';
const LONG = 2048;  // pixels along the longer side. Bigger pictures only cost time
const SHOWN = 2560; // the same for a picture to look at
const BATCH = 6;    // pictures kept at once when somebody asks for them one by one
const WAIT = 8000;  // ms without a picture before giving up on unpacking
const RATES = [24, 25, 30, 50, 60, 120, 240];

export const how = { text: '' }; // which way the last clip was read, for the ?speed readout
let lib = null;
export const loadReader = () => lib ??= import(LIB).catch(err => { lib = null; throw err; });
const inTime = (job, ms = WAIT) => { let timer; return Promise.race([job, new Promise((_, no) => { timer = setTimeout(() => no(new Error('no picture in time')), ms); })]).finally(() => clearTimeout(timer)); };

// Compares an unpacked picture with the same one in the video. Gives how much brighter to make it ({ gain, lift }) to get the video's
// look, because the tracker reads a washed-out picture differently, or null when it's another picture.
function compare(video, picture) {
  const N = 48, grey = src => { const g = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, N, N); const { data: d } = g.getImageData(0, 0, N, N); return Float32Array.from({ length: N * N }, (_, i) => (d[4 * i] + 2 * d[4 * i + 1] + d[4 * i + 2]) / 4); };
  const x = grey(picture), y = grey(video), n = x.length, mean = v => v.reduce((p, q) => p + q, 0) / n, mx = mean(x), my = mean(y); let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < n; i++) { const p = x[i] - mx, q = y[i] - my; xx += p * p; yy += q * q; xy += p * q; }
  if (yy < 9 * n) return { gain: 1, lift: 0 }; // an even picture has nothing to compare
  if (xy < 0.9 * Math.sqrt(xx * yy)) return null;
  const gain = xy / xx, lift = my - gain * mx; return Math.abs(gain - 1) < 0.05 && Math.abs(lift) < 5 ? { gain: 1, lift: 0 } : { gain: Math.min(1.5, Math.max(0.67, gain)), lift };
}
// Makes every colour `gain` times as bright, plus `lift`.
function correct(canvas, { gain, lift }) {
  if (gain === 1 && !lift) return canvas;
  const g = canvas.getContext('2d'), fill = (how, v) => { const c = Math.round(Math.min(255, Math.max(0, v))); g.globalCompositeOperation = how; g.fillStyle = `rgb(${c} ${c} ${c})`; g.fillRect(0, 0, canvas.width, canvas.height); };
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  if (lift < 0) fill('difference', -lift / gain); // nothing in the picture is darker than this
  gain > 1 ? fill('color-dodge', 255 * (1 - 1 / gain)) : fill('multiply', 255 * gain);
  if (lift > 0) fill('lighter', lift);
  g.restore(); return canvas;
}

// `video` is the clip as it was opened, `file` the file itself.
export async function openFrames(video, file) {
  const W = video.videoWidth, H = video.videoHeight; let k = Math.min(1, LONG / Math.max(W, H)), input = null, make = null, sink = null, single = null, rate = NaN, own = null, spare = null, batch = [], tone = null, end = 0;
  const size = () => ({ width: Math.round(W * k), height: Math.round(H * k) });
  const drop = err => { if (err) { how.text = `jumping, ${err.message}`; console.warn('Jumping through the video instead:', err); } sink = make = single = spare = null; batch = []; input?.dispose(); input = null; };
  // An unpacker that skips pictures hands over an older one, and that must never be measured.
  const check = (got, t) => { const until = got ? got.timestamp + got.duration : 0; if (!got || t > until + 0.1 && until < end - 0.1) throw new Error('a picture is missing'); return correct(got.canvas, tone); };
  try {
    if (typeof VideoDecoder === 'undefined' || !file) throw new Error('no decoder');
    const mb = await inTime(loadReader(), 20000); input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    const track = await inTime(input.getPrimaryVideoTrack()); if (!track || !(await inTime(track.canDecode()))) throw new Error('cannot unpack this');
    if (Math.abs(await track.getDisplayWidth() / await track.getDisplayHeight() - W / H) > 0.02) throw new Error('another shape');
    const got = await inTime(track.computeFrameRateMetrics()), fps = got.medianFrameRate ?? got.averageFrameRate; if (fps > 5) rate = RATES.reduce((a, b) => Math.abs(b - fps) < Math.abs(a - fps) ? b : a);
    end = await inTime(input.computeDuration([track]));
    make = pool => new mb.CanvasSink(track, { ...size(), fit: 'fill', poolSize: pool });
    const big = Math.min(1, SHOWN / Math.max(W, H)); single = new mb.CanvasSink(track, { width: Math.round(W * big), height: Math.round(H * big), fit: 'fill' });
    // Some files say something wrong about their brightness. The video element ignores that, so try it as told, without it, and with
    // the usual range (black is 16, white is 235), and take the first that looks just like the video.
    const config = await track.getDecoderConfig(), told = config.colorSpace, usual = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
    for (const space of [told, undefined, usual]) {
      config.colorSpace = space; const first = await inTime(make(1).getCanvas(video.currentTime)).catch(err => { if (space === told) throw err; }), t = first && compare(video, first.canvas);
      if (t) tone ??= t; if (t?.gain === 1 && !t.lift) { tone = t; break; }
    }
    if (!tone) throw new Error('not the same picture'); if (tone.gain !== 1 || tone.lift) config.colorSpace = told;
    sink = make(2); how.text = `straight through${tone.gain === 1 ? '' : `, brightness x${tone.gain.toFixed(2)}`}`;
  } catch (err) { drop(err); }

  const jump = async t => { await seek(video, t); const { width, height } = size(); if (own?.width !== width) own = new OffscreenCanvas(width, height); own.getContext('2d').drawImage(video, 0, 0, width, height); return own; };
  return {
    W, H, rate,
    get k() { return k; },                 // size of the pictures compared to the video
    get straight() { return !!sink; },     // whether it unpacks the file, or has to jump
    get tone() { return tone; },
    // Makes sure that something this long in the video is at least `want` pixels in the pictures, up to `most` times the video.
    sharpen(length, want, most = 1) { const to = Math.min(1, Math.max(LONG / Math.max(W, H), Math.min(most, want / length))); if (to !== k) { k = to; batch = []; spare = null; if (sink) sink = make(2); } },
    // Every picture at a list of rising times, one after the other. Each is only good until the next one.
    async *all(times) {
      let n = 0;
      if (sink) {
        const list = sink.canvasesAtTimestamps(times)[Symbol.asyncIterator]();
        try { for (; n < times.length; n++) { const { value } = await inTime(list.next()); yield check(value, times[n]); } return; }
        catch (err) { drop(err); }
        finally { list.return?.().catch(() => {}); }
      }
      for (; n < times.length; n++) yield await jump(times[n]);
    },
    // One picture out of a list of times. The next ones in the same direction (1 or -1) come along, since those are asked for next.
    async at(times, i, way = 1) {
      const hit = batch.find(b => b.t === times[i]); if (hit) return hit.canvas;
      if (sink) try {
        const from = way > 0 ? i : Math.max(0, i - BATCH + 1), want = times.slice(from, way > 0 ? i + BATCH : i + 1); spare ??= make(BATCH); batch = []; const list = spare.canvasesAtTimestamps(want)[Symbol.asyncIterator]();
        try { for (const t of want) { const { value } = await inTime(list.next()); batch.push({ t, canvas: check(value, t) }); } } finally { list.return?.().catch(() => {}); }
        return batch.find(b => b.t === times[i]).canvas;
      } catch (err) { drop(err); }
      return jump(times[i]);
    },
    // One picture to keep and to look at, or null where the file can't be unpacked.
    async still(t) { if (!sink) return null; try { return check(await inTime(single.getCanvas(t)), t); } catch (err) { drop(err); return null; } },
    // Lets go of the pictures it holds, but can still make new ones.
    rest() { batch = []; spare = own = null; if (sink) sink = make(1); },
    close() { drop(); },
  };
}
