// Runs the whole analysis on one video.
// onProgress(part, share, info): part is load, speed, track, shoes or measure; share runs 0 to 1.
import { openVideo } from './open.js';
import { openFrames } from './frames.js';
import { createStills } from './stills.js';
import { trackVideo } from './pose.js';
import { cleanLegs, dropGlitches, median } from './legs.js';
import { findFacing, findRuns, followLegs, findWay, settleSteps, rad } from './path.js';
import { createFootFinder, SHARP } from './foot.js';
import { prepare, cameraHeight, learnShoe, readStep, forget } from './shoe.js';
import { hang, forget as forgetAir } from './air.js';
import { findPhases } from './gait.js';
import { watchCover, during } from './cover.js';
import { watchButton } from './button.js';
import { measure, footReading, balance, settle, SEEN, FLICK } from './score.js';
import { CantRead, stopIf } from './errors.js';

const FLAT = [0.2, 0.74]; // a foot lies flat on the ground during this part of its step, in steps after it landed
const QUICK = [0.3, 0.62]; // the same for somebody who runs
const FIT = 0.5;          // a shoe that covers its outline worse than this wasn't a shoe
const WORSE = 0.15, ALONE = 0.75; // nor was one that fits this much worse than the clip's good steps, or worse than this without others to compare
const UNSURE = 15; // degrees. When two very different angles cover the outline equally well, the step says nothing

// `video` is the clip if it is open already, `file` the file it came from. Close the `stills` of the result when it is no longer shown.
export async function analyze(url, onProgress, signal, video, file) {
  video ??= await openVideo(url);
  if (!Number.isFinite(video.duration) || video.duration < 1) throw new CantRead('short');
  const pics = await openFrames(video, file);
  try { const A = await score(url, onProgress, signal, video, pics); pics.rest(); return { ...A, stills: createStills(pics, A.frames.map(f => f.t)) }; }
  catch (err) { pics.close(); throw err; }
}

async function score(url, onProgress, signal, video, pics) {
  const button = watchButton(pics.W, pics.H), often = (picture, i, n, fps) => { if (i % Math.max(1, Math.round(fps / 10), Math.ceil(n / 150)) === 0) button.look(i, picture, pics.k); };
  const track = await trackVideo(video, pics, (share, part, info) => onProgress(part, share, info), signal, often), { frames, fps } = track, count = frames.length;
  dropGlitches(frames);
  const found = frames.filter(f => f.pts);
  if (found.length < 0.5 * fps) throw new CantRead('nobody');

  // Any direction will do, as long as it doesn't change quickly. A turn is left out, and the walk before and after it
  // is measured by itself.
  const face = findFacing(frames, fps), runs = findRuns(face, frames, fps), whole = runs.length === 1 && runs[0].to - runs[0].from + 1 === count, lost = count - found.length;
  const measured = runs.reduce((a, r) => a + r.to - r.from + 1, 0), why = lost > (count - measured) / 2 ? 'cropped' : 'turning';
  if (!runs.length) throw new CantRead(why);
  const parts = [];
  for (const { from, to } of runs) {
    const cut = frames.slice(from, to + 1); if (cut.filter(f => f.pts).length < cut.length * 0.5) continue;
    let leg = followLegs(cut, face.slice(from, to + 1), fps); if (leg.landings.length < 3) continue;
    let way = findWay(leg); if (!way) continue;
    leg = settleSteps(leg, way); way = findWay(leg) ?? way;
    parts.push({ ...leg, from, to, n: cut.length, way, legs: cleanLegs(leg.P), looks: [], air: [] });
  }
  if (!parts.length) throw new CantRead(whole ? 'steps' : why);
  // From here on every picture has left and right sorted out, also for whatever is drawn on it later.
  for (const p of parts) p.P.forEach((pts, i) => { if (pts) frames[i + p.from].pts = pts; });

  // Outline a foot only in the pictures that need it: a few while it is flat, and, unless seen from the side, while its heel flicks up.
  const jobs = new Map(), feet = frames.map(() => ({}));
  const want = (p, i, job) => { if (!p.P[i]) return; const at = i + p.from; if (!jobs.has(at)) jobs.set(at, []); jobs.get(at).push({ p, i, ...job }); };
  for (const p of parts) {
    const { landings, step, way } = p, by = Math.max(1, Math.round(step / 8)), flat = p.running ? QUICK : FLAT, steps = [{ i: landings[0].i - step, foot: landings[0].foot === 'L' ? 'R' : 'L' }, ...landings];
    landings.forEach((l, k) => { for (let i = Math.max(0, Math.ceil(l.i + flat[0] * step)); i <= Math.min(p.n - 1, l.i + flat[1] * step); i += by) want(p, i, { foot: l.foot, k }); });
    if (Math.abs(Math.cos(rad(way.deg))) > SEEN.flick - 0.05) for (const l of steps) for (let i = Math.max(0, Math.round(l.i + FLICK[0] * step)); i <= Math.min(p.n - 1, Math.round(l.i + FLICK[1] * step)); i += by > 2 ? 2 : 1) want(p, i, { foot: l.foot, air: (i - l.i) / step });
  }
  pics.sharpen(2 * Math.min(...parts.flatMap(p => p.size.filter(Number.isFinite))), 1.25 * SHARP);
  const watch = watchCover(pics.W, pics.H), finder = await createFootFinder(), list = [...jobs].sort((a, b) => a[0] - b[0]), AT = { L: [25, 27, 29, 31], R: [26, 28, 30, 32] };
  const seen = (p, i, f) => Object.fromEntries(['knee', 'ankle', 'heel', 'toe'].map((name, q) => [name, p.P[i][AT[f][q]]])), other = f => f === 'L' ? 'R' : 'L';
  try {
    let n = -1;
    for await (const picture of pics.all(list.map(([at]) => frames[at].t))) {
      stopIf(signal);
      const [at, todo] = list[++n], source = { picture, k: pics.k };
      if (n % Math.ceil(list.length / 40) === 0) watch.look(picture);
      for (const { p, i, foot, k, air } of todo) {
        if (air) p.air.push({ foot, i, t: air, look: finder.lifted(source, seen(p, i, foot), seen(p, i, other(foot)), p.size[i]) });
        else { const look = finder.planted(source, seen(p, i, foot), seen(p, i, other(foot)), p.size[i]); if (look) p.looks.push({ look, foot, k, i, at, part: parts.indexOf(p) }); }
      }
      onProgress('shoes', (n + 1) / list.length);
    }
  } finally { finder.close(); }

  const cover = watch.find(); cover.boxes.push(...button.find(fps));
  // The shoe is the same all the way through, so every part helps to learn it. Where the camera is differs from part to part.
  const tick = (from, to) => async share => { onProgress('measure', from + (to - from) * share); await new Promise(r => setTimeout(r)); stopIf(signal); };
  await tick(0, 0)(0);
  const { cells, leg } = prepare(parts.flatMap(p => p.looks), cover), of = p => cells.filter(c => parts[c.part] === p);
  if (!cells.length) throw new CantRead('feet');
  for (const [k, p] of parts.entries()) {
    // Straight from the side the camera height hardly shows in the outline.
    if (Math.abs(Math.cos(rad(p.way.deg))) >= 0.35) p.way = findWay(p, cameraHeight(of(p), leg, p.way)) ?? p.way;
    for (const c of of(p)) { c.way = p.way.at(c.i); c.down = p.way.cam.at; }
    await tick(0, 0.2)((k + 1) / parts.length);
  }
  const shoe = await learnShoe(cells, leg, tick(0.2, 0.5));

  const legs = Object.fromEntries(['L', 'R'].map(f => [f, []])), base = cleanLegs(frames.map(f => f.pts)), segs = [], readings = [], num = { L: 0, R: 0 };
  Object.assign(legs, { L: [...base.L], R: [...base.R], shank: median(parts.flatMap(p => p.size)) });
  legs.size = Array.from(frames, (_, i) => { const p = parts.find(p => i >= p.from && i <= p.to); return p ? p.size[i - p.from] : legs.shank; });
  for (const [k, p] of parts.entries()) {
    const own = of(p); p.read = [];
    for (const [q] of p.landings.entries()) { await tick(0.5, 0.6)((k + q / p.landings.length) / parts.length); const got = readStep(own.filter(c => c.k === q), shoe); p.read.push(got && got.score >= FIT && got.off <= UNSURE ? got : null); }
  }
  // With one or two steps there is nothing to compare with, so those have to fit very well, in at least half of their pictures.
  const good = parts.flatMap(p => p.read).filter(Boolean).sort((a, b) => b.score - a.score), fair = median(good.slice(0, Math.ceil(good.length / 2)).map(r => r.score)) - WORSE;
  const trusted = r => r && (good.length < 3 ? r.score >= ALONE && r.n >= r.of / 2 : r.score >= fair);
  for (const [k, p] of parts.entries()) {
    for (const [q, { foot, i, t, look }] of p.air.entries()) {
      if (q % 8 === 0) await tick(0.6, 0.7)((k + q / p.air.length) / parts.length);
      const got = hang(look, foot, p.way.at(i), p.way.cam.at, shoe, during(cover, i + p.from), t); if (got) (feet[i + p.from][foot] ??= {}).air = got;
    }
    const mine = measure(p, feet.slice(p.from, p.to + 1), track.H, cover), phases = findPhases(p, p.n), done = tick(0.7 + 0.3 * k / parts.length, 0.7 + 0.3 * (k + 1) / parts.length);
    for (const [q, l] of p.landings.entries()) {
      await done(q / p.landings.length);
      const got = p.read[q]; if (!trusted(got)) continue;
      mine.push(footReading({ foot: l.foot, k: q }, got)); for (const f of got.fits) (feet[f.i + p.from][l.foot] ??= {}).fit = f.line;
    }
    // Join the parts: frames count from the start of the clip, and steps keep counting up.
    const most = { ...num }, name = new Map(phases.map(s => [s.step, s.num]));
    for (const s of phases) { s.from += p.from; s.to += p.from; s.step += 1000 * k; s.num += num[s.foot]; most[s.foot] = Math.max(most[s.foot], s.num); segs.push(s); }
    for (const r of balance(mine, p.way)) { r.num = (name.get(r.step) ?? 0) + num[r.foot]; r.frame += p.from; r.step += 1000 * k; readings.push(r); }
    Object.assign(num, most);
    for (const f of ['L', 'R']) legs[f].splice(p.from, p.n, ...p.legs[f]);
  }
  forget(); forgetAir();
  if (!readings.some(r => r.trait === 'foot' || r.trait === 'flick')) throw new CantRead('feet');

  const part = i => parts.reduce((a, p) => { const d = q => Math.max(q.from - i, i - q.to, 0); return d(p) < d(a) ? p : a; });
  const heading = { at: i => { const p = part(i); return p.way.at(i - p.from); }, pairs: parts.flatMap(p => p.way.pairs.map(q => ({ i: q.i + p.from, deg: q.deg }))), views: parts.map(p => ({ deg: p.way.deg, cam: p.way.cam.at, steps: p.landings.length })) };
  // Nobody strolls below about 70 steps a minute, so a slower clip has been slowed down.
  const step = median(parts.map(p => p.step)), pace = 60 * fps / step, slowed = pace < 70;
  const used = { whole, why, runs: parts.map(({ from, to }) => ({ from, to })), seconds: parts.reduce((a, p) => a + p.n, 0) / fps, steps: parts.reduce((a, p) => a + p.landings.length, 0) };
  // The picture without its black bars, unless that leaves next to nothing, as in a very dark video.
  const { x, y, r, b } = cover.view, inner = r - x > 0.25 * track.W && b - y > 0.25 * track.H ? { x, y, r, b } : { x: 0, y: 0, r: track.W, b: track.H };
  return { ...track, inner, url, video, straight: pics.straight, legs, segs, feet, heading, readings: settle(readings), pace, slowed, used, squash: i => Math.max(0.1, Math.sin(rad(part(i).way.cam.at))), shoe: { long: shoe.long, slim: shoe.slim, tall: shoe.tall, score: shoe.score } };
}
