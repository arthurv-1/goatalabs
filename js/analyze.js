// Runs the whole analysis on one video.
// onProgress(part, share, info): part is load, speed, track, shoes or measure; share runs 0 to 1.
import { openVideo, seek, trackVideo } from './pose.js';
import { cleanLegs, dropGlitches, median } from './legs.js';
import { createFootFinder, learnShoe, fitShoe } from './foot.js';
import { findSteps, findPhases } from './gait.js';
import { findHeading, measure } from './score.js';
import { CantRead, stopIf } from './errors.js';

export async function analyze(url, onProgress, signal) {
  const video = await openVideo(url);
  if (!Number.isFinite(video.duration) || video.duration < 1) throw new CantRead('short');
  const track = await trackVideo(video, (share, part, info) => onProgress(part, share, info), signal);

  dropGlitches(track.frames);
  const found = track.frames.filter(f => f.pts);
  if (found.length < track.frames.length * 0.5) throw new CantRead('nobody');

  const legs = cleanLegs(track.frames);
  const width = median(found.map(f => Math.abs(f.pts[11].x - f.pts[12].x))) / legs.shank;
  if (width < 0.35) throw new CantRead('side');
  if (legs.order < 0) throw new CantRead('front');
  const steps = findSteps(legs, track.fps), segs = findPhases(steps, track.frames.length);
  if (steps.landings.length < 3) throw new CantRead('steps');

  const finder = await createFootFinder(), feet = [];
  try {
    for (let i = 0; i < track.frames.length; i++) {
      stopIf(signal);
      await seek(video, track.frames[i].t);
      const f = finder.find(video, { L: legs.L[i], R: legs.R[i] }, legs.shank);
      for (const k of ['L', 'R']) if (f[k]) delete f[k].blob;
      feet.push(f);
      onProgress('shoes', (i + 1) / track.frames.length);
    }
  } finally { finder.close(); }

  onProgress('measure', 0);
  const planted = segs.filter(s => s.phase !== 'flick' && s.phase !== 'reach');
  const pool = planted.filter(s => s.phase !== 'land').flatMap(s => { const a = []; for (let i = s.from; i <= s.to; i++) if (feet[i][s.foot]) a.push(feet[i][s.foot].cells); return a; });
  if (pool.length < 4) throw new CantRead('feet');
  const every = Math.max(1, Math.floor(pool.length / 14));
  const shoe = learnShoe(pool.filter((_, k) => k % every === 0));
  for (const s of planted) for (let i = s.from; i <= s.to; i++) if (feet[i][s.foot]) feet[i][s.foot].fit = fitShoe(feet[i][s.foot], shoe);

  const heading = findHeading(steps.landings, legs, shoe.squash, steps.step);
  const readings = measure(track, legs, feet, segs, heading);
  // Nobody strolls below about 70 steps a minute, so a slower clip has been slowed down.
  const pace = 60 * track.fps / steps.step, slowed = pace < 70;
  return { ...track, url, video, legs, steps, segs, feet, shoe, heading, readings, pace, slowed };
}
