// Turns tracked points into GOATA / WOATA readings.
// The directions (what is good, what is bad) follow the GOATA Methodology slides linked in METHOD.
// GOATA publishes no numbers for walking, so every cutoff in LIMITS is this site's own choice.
import { median, dist } from './legs.js';

// Every reading becomes a score from 1 to 10. Each edge gives two anchors: the last value that still
// counts as GOATA (6.5) and the last one that isn't WOATA yet (4.5). Between and beyond them the score
// follows an S-curve that flattens out, so it creeps towards 1 and 10 but never gets there.
// `rounds` is the precision shown on screen: readings are rounded to it first, so the words and the score
// always agree. `slack` is the usual measuring error, used to flag borderline results.
// `soft` marks an edge GOATA has nothing to say about: it can cost points but never makes a WOATA.
export const LIMITS = {
  foot: { low: [-5, -10], high: [5, 10], rounds: 1, slack: 3 },           // degrees, + is toes out
  flick: { high: [5, 20], rounds: 1, slack: 4 },                          // degrees the sole tilts, + is heel inside the toes
  knee: { low: [1, -2], high: [6, 9], soft: 'high', rounds: 0.1, slack: 0.5 }, // % of leg length off the hip-ankle line, + is outward
  trunk: { low: [4, 0], rounds: 1, slack: 1 },                            // % of leg length the chest moves over the standing foot
};
export const BANDS = { goata: 6.5, woata: 4.5 }; // 6.5 and up is GOATA, below 4.5 is WOATA, 5.5 is the exact middle

// The tracker puts every knee this much further out than it is, in % of leg length. Measured on the Blender man, whose
// knees are known: the same on straight walks, turns and spins, and whether they cave in or bow out.
const KNEE_OFF = 0.9;

const round = (v, step) => Math.round(v / step) * step;
const tenth = v => Math.round(v * 10 + 1e-6) / 10;
const S_CURVE = Math.log(9 / (BANDS.goata - 1) - 1); // where 6.5 sits on the curve
const along = (v, [good, bad]) => 1 + 9 / (1 + Math.exp((v - (good + bad) / 2) / ((good - bad) / 2) * S_CURVE));
export function scoreOf(trait, value) {
  if (!Number.isFinite(value)) return NaN;
  const L = LIMITS[trait], v = round(value, L.rounds);
  const edges = ['low', 'high'].filter(e => L[e]).map(e => Math.max(L.soft === e ? BANDS.woata : 1, along(v, L[e])));
  return Math.min(9.9, Math.max(1.1, tenth(Math.min(...edges))));
}
export const band = score => !Number.isFinite(score) ? 'unknown' : score >= BANDS.goata ? 'goata' : score < BANDS.woata ? 'woata' : 'mixed';
const grade = (trait, v) => band(scoreOf(trait, v));
const deg = r => r * 180 / Math.PI;
const spread = a => { const m = median(a); return median(a.map(x => Math.abs(x - m))); };

export const TERMS = 'GOATA is short for Greatest Of All Time Actions, a coaching idea taken from how very durable people move: feet straight, heels moving away as they lift, chest over the standing foot. WOATA, Worst Of All Time Actions, is the reverse.';

const ROUGH = 'This is a rough reading, because clothing hides these joints, so it counts for less.';
export const TRAITS = [
  { id: 'foot', weight: 4, name: 'Foot direction', phases: ['load'],
    goata: 'Up to 5° either way', woata: 'More than 10° out or in', from: 'Slides 5, 8 and 11: second toe straight, foot stays straight under load. The cutoffs put an ordinary adult, a few degrees out, in the middle',
    why: 'GOATA treats the foot as a platform. It points where you are going and stays that way from landing to push-off.', cue: 'Line up your second toe with where you are going before the foot lands. If that feels forced, only go as straight as is comfortable.' },
  { id: 'flick', weight: 4, name: 'Heel flick', phases: ['flick'],
    goata: 'Heel moves outward or straight up, up to 5° inward', woata: 'Heel tips inward by more than 20°', from: 'Slide 12: "heel away" is the sign of a good push-off. Slide 20 shows it in a walk filmed from behind. Heel in as WOATA comes from GOATA\'s own posts',
    why: 'As the foot leaves the ground, the heel should move away from the other leg, not flip in towards it.', cue: 'Think "heel away". As the foot lifts, let the heel travel up and out while you push through the front of the foot.' },
  { id: 'knee', weight: 2, rough: ROUGH, name: 'Knee direction', phases: ['load'],
    goata: '1% to 6% of leg length outward', woata: 'More than 2% inward', from: 'Slide 11: kneecap points out as the leg loads. Slide 4 shows a knee dropping in',
    why: 'While the leg takes your weight, GOATA looks for a slight outward bow at the knee, not a cave inward. A knee that turns in later, at push-off, is normal and is not marked down.', cue: 'As you load a leg, let the kneecap point slightly outward while the foot stays straight.' },
  { id: 'trunk', weight: 1, rough: ROUGH, both: true, name: 'Chest over foot', phases: ['load'],
    goata: 'Moves at least 4% of leg length over the standing foot', woata: 'Moves away from the standing foot', from: 'Slides 3 and 15: the head stays steady over the loaded leg. The chest stands in for the head here',
    why: 'GOATA loads one side at a time, with the head over the leg that is carrying you.', cue: 'Let your head and chest move over each foot as you land on it.' },
];

const PDF = 'https://www.gomotionapp.com/canbyst/UserFiles/Image/QuickUpload/belleville-beast-dryland-foundations_086696.pdf';
export const METHOD = {
  intro: [
    'What counts as good follows The GOATA Methodology, a set of slides hosted by the Belleville Beast swim team. They name no author. The slides give directions, such as "feet straight", but no numbers for walking, and they never use the word WOATA. Every cutoff below is our own starting guess.',
    'This is not a medical test. A WOATA result does not mean an injury is coming, and plenty of healthy people turn their feet out: in one study of 60 healthy adults, feet ranged from about 10° in to 14° out.',
  ],
  rules: [
    'Every trait is scored from 1 to 10. 5.5 is the exact middle. 6.5 and up counts as GOATA, below 4.5 counts as WOATA, and anything between is in between.',
    'The scale flattens towards both ends. An 8 is already extremely good, and nobody gets a true 10 or a true 1.',
    'Every bar runs from 1 on the left to 10 on the right. The soft red ends are the rare extremes, so far right is rare and very good. The colour of the number says how good it is, from red to green.',
    'The overall score is the average of every trait, and it alone decides the label. Foot direction and heel flick count four times and knee direction twice, because the slides back them best and the camera sees them best. Chest over foot counts once. When only one foot could be read, that trait counts half as much.',
    'A label needs a clear look at both feet, on at least 2 steps each. If one foot is hidden or cut off, there is no label, however good the rest looks.',
    'Only the parts where the person walks away from the camera are scored. Turning, side views and walking towards the camera are left out, and the result says how much was used.',
    'Foot direction is measured on the whole shoe over every frame it is flat on the ground, and corrected for the camera looking down. Seen from above, feet look more turned out than they are.',
    '"Borderline" means the result is close enough to a cutoff that normal step-to-step change could tip it.',
    '"Can\'t tell" means the body part was hidden or cut off, there was only one clear step, the steps varied so much that they covered both GOATA and WOATA, or, for foot direction, it wasn\'t clear which way the person was walking.',
    'A foot that points outward also makes the sole look tilted as it lifts, so foot direction and heel flick often go together.',
    'Ankle collapse, where the ankle rolls inward under your weight, matters in GOATA too. It is left out because even a big collapse moves the ankle by only a couple of pixels in a normal video, and loose shoes and shadows move the outline far more than that.',
    'If a line sits wrong on a foot, open that part, pick the step and fix the line.',
  ],
  sources: [
    ['The GOATA Methodology slides (PDF)', PDF, 'The foundation for every trait here.'],
    ['Movement Recode: What is GOATA?', 'https://movementrecode.com/what-is-goata/', 'A coach\'s page that spells out WOATA.'],
    ['GOATA Movement on X', 'https://x.com/goata_movement/status/1971305508926800167', 'The official account\'s list of WOATA faults, including heels inside.'],
    ['Cibulka 2016', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4886808', 'Foot direction in 60 healthy adults.'],
  ],
};

// Which way is the person really walking? Rarely dead straight away from the camera.
// The line from the back foot to the front foot leans one way on a left step and the other way
// on a right step, so adding the two cancels the width and leaves the direction of travel.
export function findHeading(landings, legs, squash, stepLength) {
  const n = legs.L.length, S = legs.shank;
  const vec = l => {
    const xs = [], ys = [], o = l.foot === 'L' ? 'R' : 'L';
    for (let i = l.i; i <= Math.min(n - 1, l.i + 2); i++) {
      const a = legs[l.foot][i].heel, b = legs[o][i].heel;
      xs.push((a.x - b.x) / S); ys.push((b.y - a.y) / S / squash);
    }
    return { x: median(xs), y: median(ys) };
  };
  const vs = landings.map(l => ({ ...vec(l), foot: l.foot, i: l.i })).filter(v => v.y > 0.2);
  const pairs = [];
  for (let k = 1; k < vs.length; k++) {
    const a = vs[k - 1], b = vs[k];
    if (a.foot === b.foot) continue;
    const h = { x: a.x + b.x, y: a.y + b.y };
    pairs.push({ i: Math.round((a.i + b.i) / 2), deg: deg(Math.atan2(h.x, h.y)) });
  }
  // The path can curve, so blend between the nearest measurements.
  const at = i => {
    if (!pairs.length) return 0;
    const b = pairs.find(p => p.i >= i), a = pairs.findLast(p => p.i < i);
    if (!a) return b.deg;
    if (!b) return a.deg;
    return a.deg + (b.deg - a.deg) * (i - a.i) / (b.i - a.i);
  };
  // A path can bend a lot within two steps, so a direction only counts close to where it was measured.
  const known = pairs.length >= 2, trust = i => known && pairs.some(p => Math.abs(p.i - i) <= 1.6 * stepLength);
  return { pairs, at, trust, known, deg: pairs.length ? median(pairs.map(p => p.deg)) : 0 };
}

export function measure({ frames, H }, legs, feet, segs) {
  const out = side => (side === 'R' ? 1 : -1) * legs.order;
  const S = legs.shank;
  const pt = (i, k) => frames[i].pts?.[k];
  const legLen = median(legs.L.map(l => dist(l.hip, l.knee) + dist(l.knee, l.ankle)));

  // The other leg can swing in front of this knee or ankle, and then their points can't be trusted.
  const hiddenBy = (i, f) => { const { knee: k, ankle: a } = legs[f][i], b = legs[f === 'L' ? 'R' : 'L'][i]; return Math.min(off(k, b.hip, b.knee), off(k, b.knee, b.ankle), off(a, b.knee, b.ankle), off(a, b.ankle, b.heel)) < 0.12 * S; };

  const readings = [];
  const add = (seg, trait, v, frame, extra = {}) => readings.push({ foot: seg.foot, step: seg.step, num: seg.num, phase: seg.phase, trait, v, frame, ...extra });

  const chest = i => {
    const a = pt(i, 11), b = pt(i, 12);
    if (!a || !b || Math.min(a.y, b.y) < H * 0.03 || Math.min(a.v, b.v) < 0.5) return NaN;
    return ((a.x + b.x) / 2 - (legs.L[i].hip.x + legs.R[i].hip.x) / 2) / legLen * 100;
  };
  // The camera drifts and tilts during a walk, so each step's chest is compared with the steps right before and after it.
  const loads = segs.filter(s => s.phase === 'load').map(s => { const c = span(s).map(chest).filter(Number.isFinite); return { s, c: c.length >= 2 ? median(c) : NaN }; });
  const seen = f => loads.filter(l => l.s.foot === f && Number.isFinite(l.c)).length, enough = seen('L') >= 2 && seen('R') >= 2;
  const sway = seg => {
    const k = loads.findIndex(l => l.s === seg), near = [loads[k - 1], loads[k + 1]].filter(l => l && l.s.foot !== seg.foot && Number.isFinite(l.c));
    return enough && near.length ? (loads[k].c - near.reduce((a, l) => a + l.c, 0) / near.length) / 2 * out(seg.foot) : NaN;
  };

  for (const seg of segs) {
    const f = seg.foot, o = out(f), idx = span(seg);
    if (seg.phase === 'flick') {
      const hang = [];
      for (const i of idx) {
        const q = feet[i]?.[f]; if (!q || q.len < 0.42 || legs[f][i].guessed) continue;
        // Once the heel lifts, the toe is the lower end of the sole.
        const [hi, lo] = q.toe.y > q.heel.y ? [q.heel, q.toe] : [q.toe, q.heel];
        // If the outline climbs above the ankle, part of the calf got mixed in.
        if (hi.y < legs[f][i].ankle.y) continue;
        hang.push({ i, drop: (lo.y - hi.y) / S, v: deg(Math.atan2((lo.x - hi.x) * o, lo.y - hi.y)), hi, lo });
      }
      const top = Math.max(...hang.map(h => h.drop));
      const best = hang.filter(h => h.drop > 0.6 * top);
      if (best.length >= 2 && top > 0.14) { const m = median(best.map(h => h.v)), k = closest(best, m), h = best.find(b => b.i === k); add(seg, 'flick', m, k, { spread: spread(best.map(b => b.v)), n: best.length, line: { heel: h.hi, toe: h.lo } }); }
    }
    if (seg.phase === 'load') {
      // A knee caves in most once the leg carries all the weight, so skip the landing and look a little past this phase.
      const n = idx.length, full = Array.from({ length: Math.ceil(0.9 * n) }, (_, k) => seg.from + Math.round(0.5 * n) + k).filter(i => i < frames.length);
      const knee = full.filter(i => !legs[f][i].guessed && !hiddenBy(i, f)).map(i => {
        const { hip, knee: k, ankle } = legs[f][i], t = (k.y - hip.y) / (ankle.y - hip.y);
        return { i, v: (k.x - (hip.x + (ankle.x - hip.x) * t)) * o / legLen * 100 - KNEE_OFF };
      });
      // No real knee sits a tenth of the leg off its line. That is the tracker slipping, mostly at the start of a turn.
      const m = median(knee.map(k => k.v)); if (knee.length >= 2 && Math.abs(m) < 10) add(seg, 'knee', m, closest(knee, m), { spread: spread(knee.map(k => k.v)), n: knee.length });
      const mid = Math.round((seg.from + seg.to) / 2);
      const c = sway(seg); if (Number.isFinite(c)) add(seg, 'trunk', c, mid, { n: idx.length });
    }
  }
  readings.forEach(regrade);
  return readings;
}

// One reading for a whole step, from the shoe fit. It is shown on the frame that agrees with it best.
export function footReading({ foot, step, num }, { v, n, spread, fits }) {
  const best = fits.reduce((a, b) => b.score - Math.abs(b.own - v) / 100 > a.score - Math.abs(a.own - v) / 100 ? b : a);
  const r = { foot, step, num, phase: 'load', trait: 'foot', v, frame: best.i, n, spread, line: { heel: best.fit.heel, toe: best.fit.toe } };
  regrade(r); return r;
}

// How far a point is from the line between two others.
const off = (p, a, b) => { const x = b.x - a.x, y = b.y - a.y, t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1))); return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t); };
const span = s => Array.from({ length: s.to - s.from + 1 }, (_, k) => s.from + k);
const closest = (a, m) => a.reduce((p, q) => Math.abs(q.v - m) < Math.abs(p.v - m) ? q : p).i;

// One result per trait (and side, where left and right can be told apart).
export function summarise(readings, wayKnown = true) {
  const sides = {}, rank = { goata: 0, mixed: 1, woata: 2 };
  for (const t of TRAITS) for (const f of t.both ? ['B'] : ['L', 'R']) {
    const own = readings.filter(r => r.trait === t.id && (f === 'B' || r.foot === f)), limit = LIMITS[t.id];
    const steps = [...new Set(own.map(r => r.step))], per = steps.map(s => median(own.filter(r => r.step === s).map(r => r.v)));
    const v = median(per), wobble = per.length > 1 ? 1.48 * spread(per) : 0, about = d => [grade(t.id, v - d), grade(t.id, v + d)];
    let g = grade(t.id, v), reason = '';
    if (!per.length) reason = t.id === 'foot' && !wayKnown ? 'way' : 'none';
    else if (per.length < 2) reason = 'thin';
    // If normal step-to-step change spans good and bad, there is no honest answer.
    else if (wobble > 2 * limit.slack && Math.abs(rank[about(wobble)[0]] - rank[about(wobble)[1]]) > 1) reason = 'wobble';
    if (reason) g = 'unknown';
    const near = !reason && about(Math.max(limit.slack, wobble / Math.sqrt(per.length))).some(x => x !== g);
    sides[t.id + f] = { trait: t.id, foot: f, v, wobble, min: Math.min(...per), max: Math.max(...per), near, grade: g, score: reason ? NaN : scoreOf(t.id, v), reason, steps: per.length, readings: own };
  }
  return sides;
}

// One score per trait: the average of left and right, or of whichever could be read.
export function traitScore(sides, t) {
  const own = (t.both ? ['B'] : ['L', 'R']).map(f => sides[t.id + f]).filter(s => Number.isFinite(s.score));
  return own.length ? tenth(own.reduce((a, s) => a + s.score, 0) / own.length) : NaN;
}

// The overall score decides the label. Without a clear look at both feet there is no label at all: the other
// parts can't make up for the one GOATA cares about most.
const READ = ['', 'wobble'];
export function verdict(sides) {
  const weight = Object.fromEntries(TRAITS.map(t => [t.id, t.both ? t.weight : t.weight / 2])), good = Object.values(sides).filter(s => Number.isFinite(s.score));
  const feet = ['footL', 'footR'], missing = feet.filter(k => !READ.includes(sides[k].reason)).map(k => sides[k].foot), clear = feet.some(k => Number.isFinite(sides[k].score));
  if (missing.length || !clear || good.length < 3) return { n: good.length, missing, clear, score: NaN, id: 'unknown' };
  const score = tenth(good.reduce((a, s) => a + s.score * weight[s.trait], 0) / good.reduce((a, s) => a + weight[s.trait], 0));
  return { n: good.length, missing, clear, score, id: band(score) };
}

// Used when someone moves a foot line to correct it.
export function lineAngle(trait, foot, line, frame, { legs, heading, squash }) {
  const o = (foot === 'R' ? 1 : -1) * legs.order, dx = line.toe.x - line.heel.x, dy = line.toe.y - line.heel.y;
  return trait === 'flick' ? deg(Math.atan2(dx * o, dy)) : (deg(Math.atan2(dx, -dy / squash(frame))) - heading.at(frame)) * o;
}
// A real foot has a believable length and points somewhere near the way the person is walking.
export function looksLikeFoot(r, line, A) {
  const S = A.legs.shank, dx = (line.toe.x - line.heel.x) / S, dy = (line.toe.y - line.heel.y) / S, v = lineAngle(r.trait, r.foot, line, r.frame, A);
  if (r.trait === 'flick') { const len = Math.hypot(dx, dy); return dy > 0 && len > 0.25 && len < 1.2 && Math.abs(v) <= 80; }
  const len = Math.hypot(dx, dy / A.squash(r.frame));
  return len > 0.35 && len < 1.4 && Math.abs(v) <= 60;
}
export function regrade(r) { r.score = scoreOf(r.trait, r.v); r.grade = band(r.score); }
