// Runs the whole analysis on one video.
// onProgress(part, share, info): part is load, speed, track, shoes or measure; share runs 0 to 1.
import { openVideo, seek, trackVideo } from './pose.js';
import { cleanLegs, dropGlitches, median } from './legs.js';
import { findFacing, findRuns } from './facing.js';
import { createFootFinder, fitFeet } from './foot.js';
import { findSteps, findPhases, findStances } from './gait.js';
import { findHeading, measure, footReading } from './score.js';
import { CantRead, stopIf } from './errors.js';

const SQUASH = 0.5; // how flat the ground looks when the shoes couldn't show it

export async function analyze(url, onProgress, signal) {
  const video = await openVideo(url);
  if (!Number.isFinite(video.duration) || video.duration < 1) throw new CantRead('short');
  const track = await trackVideo(video, (share, part, info) => onProgress(part, share, info), signal), { frames, fps } = track, count = frames.length;

  dropGlitches(frames);
  const found = frames.filter(f => f.pts);
  if (found.length < count * 0.5) throw new CantRead('nobody');

  // Only the stretches where the person walks away from the camera can be scored. Each one is measured by
  // itself, because after a turn the distance, the direction and the count of the steps all start again.
  const base = cleanLegs(frames), off = findFacing(frames, fps), runs = findRuns(off, fps), whole = runs.length === 1 && runs[0].to - runs[0].from + 1 === count;
  if (!runs.length) throw new CantRead(off.filter(d => d > 120).length >= off.filter(d => d > 45 && d <= 120).length ? 'front' : 'side');
  if (whole) {
    if (median(found.map(f => Math.abs(f.pts[11].x - f.pts[12].x))) / base.shank < 0.35) throw new CantRead('side');
    if (base.order < 0) throw new CantRead('front');
  }
  const parts = [];
  for (const { from, to } of runs) {
    const cut = frames.slice(from, to + 1), n = cut.length;
    if (cut.filter(f => f.pts).length < n * 0.5) continue;
    const legs = whole ? base : cleanLegs(cut), steps = findSteps(legs, fps);
    if (legs.order < 0 || steps.landings.length < 3) continue;
    const segs = findPhases(steps, n);
    parts.push({ from, to, n, cut, legs, steps, segs, stances: findStances(segs, steps, n) });
  }
  if (!parts.length) throw new CantRead(whole ? 'steps' : 'turning');

  // Outline a foot only in the frames that need it: while it is flat, and while its heel flicks up.
  const jobs = new Map(), feet = frames.map(() => ({})), views = frames.map(() => ({}));
  const want = (p, i, foot, kind) => { const at = p.from + i; if (!jobs.has(at)) jobs.set(at, { p, todo: [] }); jobs.get(at).todo.push({ foot, kind }); };
  for (const p of parts) {
    for (const s of p.stances) for (const i of s.frames) want(p, i, s.foot, 'planted');
    for (const s of p.segs) if (s.phase === 'flick') for (let i = s.from; i <= s.to; i++) want(p, i, s.foot, 'lifted');
  }
  const finder = await createFootFinder(), list = [...jobs].sort((a, b) => a[0] - b[0]);
  try {
    for (const [k, [i, { p, todo }]] of list.entries()) {
      stopIf(signal);
      await seek(video, frames[i].t);
      for (const { foot, kind } of todo) (kind === 'planted' ? views : feet)[i][foot] = finder[kind](video, p.legs[foot][i - p.from], p.legs[foot === 'L' ? 'R' : 'L'][i - p.from], p.legs.shank);
      onProgress('shoes', (k + 1) / list.length);
    }
  } finally { finder.close(); }
  if (![...feet, ...views].some(f => f.L || f.R)) throw new CantRead('feet');

  onProgress('measure', 0);
  const legs = { L: [...base.L], R: [...base.R], shank: median(parts.flatMap(p => Array(p.n).fill(p.legs.shank))), order: 1 }, segs = [], readings = [], num = { L: 0, R: 0 };
  for (const [k, p] of parts.entries()) {
    const tick = async share => { onProgress('measure', (k + share) / parts.length); await new Promise(r => setTimeout(r)); stopIf(signal); };
    const own = feet.slice(p.from, p.to + 1), fit = await fitFeet(p.stances, views.slice(p.from, p.to + 1), tick);
    p.squash = fit?.shoe.squash ?? SQUASH; p.shoe = fit?.shoe ?? null;
    p.heading = findHeading(p.steps.landings, p.legs, p.squash, p.steps.step);
    p.readings = measure({ frames: p.cut, H: track.H }, p.legs, own, p.segs);
    for (const s of fit ? p.stances : []) {
      const got = fit.read(s, p.heading); if (!got) continue;
      p.readings.push(footReading(s, got)); for (const f of got.fits) (own[f.i][s.foot] ??= {}).fit = f.fit;
    }
    // Join the parts: frames count from the start of the clip, and steps keep counting up.
    const most = { ...num };
    for (const s of p.segs) { s.from += p.from; s.to += p.from; s.step += 1000 * k; s.num += num[s.foot]; most[s.foot] = Math.max(most[s.foot], s.num); segs.push(s); }
    for (const r of p.readings) { r.frame += p.from; r.step += 1000 * k; r.num += num[r.foot]; readings.push(r); }
    Object.assign(num, most);
    for (const f of ['L', 'R']) legs[f].splice(p.from, p.n, ...p.legs[f]);
  }
  const part = i => parts.reduce((a, p) => { const d = q => Math.max(q.from - i, i - q.to, 0); return d(p) < d(a) ? p : a; }), pairs = parts.flatMap(p => p.heading.pairs.map(q => ({ ...q, i: q.i + p.from })));
  const heading = { pairs, at: i => { const p = part(i); return p.heading.at(i - p.from); }, known: parts.some(p => p.heading.known), deg: pairs.length ? median(pairs.map(p => p.deg)) : 0 };
  // Nobody strolls below about 70 steps a minute, so a slower clip has been slowed down.
  const step = median(parts.flatMap(p => p.steps.landings.slice(1).map((l, q) => l.i - p.steps.landings[q].i))), pace = 60 * fps / step, slowed = pace < 70;
  const used = { whole, runs: parts.map(({ from, to }) => ({ from, to })), seconds: parts.reduce((a, p) => a + p.n, 0) / fps, steps: parts.reduce((a, p) => a + p.steps.landings.length, 0) };
  return { ...track, url, video, legs, segs, feet, heading, readings, pace, slowed, used, squash: i => part(i).squash, shoe: parts[0].shoe };
}
