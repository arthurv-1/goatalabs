// Turns tracked points into GOATA / WOATA readings.
// The directions (what is good, what is bad) follow the GOATA Methodology slides linked in METHOD.
// GOATA publishes no numbers for walking, so every cutoff in LIMITS is this site's own choice.
import { median, dist } from './legs.js';
import { covered, during, shows } from './cover.js';
import { tiltOf } from './air.js';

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
export const BANDS = { goata: 6.5, middle: 5.5, woata: 4.5 }; // 6.5 and up is GOATA, below 4.5 is WOATA, 5.5 is the exact middle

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
// The label for the whole walk always picks a side.
export const labelOf = score => band(score) !== 'mixed' ? band(score) : score >= BANDS.middle ? 'nearGoata' : 'nearWoata';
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
    'Every trait is scored from 1 to 10. 5.5 is the exact middle.',
    'The label comes from the overall score: 6.5 and up is certified GOATA, 5.5 to 6.4 leans GOATA, 4.5 to 5.4 leans WOATA, and below 4.5 is certified WOATA.',
    'The scale flattens towards both ends. An 8 is already extremely good, and nobody gets a true 10 or a true 1.',
    'Every bar runs from 1 on the left to 10 on the right. The soft red ends are the rare extremes, so far right is rare and very good. The colour of the number says how good it is, from red to green.',
    'The overall score is the average of every trait, and it alone decides the label. Foot direction and heel flick count four times and knee direction twice, because the slides back them best and the camera sees them best. Chest over foot counts once.',
    'A trait that couldn\'t be seen counts half as much and as the exact middle, so a few good parts can\'t make a strong score on their own. When only one foot could be read, that goes for the other half of the trait.',
    'A score needs a clear look at foot direction or heel flick. To be certified GOATA, both have to be seen.',
    'Every clear step counts, from anywhere in the clip. The more the steps disagree, the closer that trait gets to the middle, because then a strong score would be a guess. A foot seen on only 1 step counts half.',
    'The person can walk in any direction: away from the camera, towards it, across the picture or at a slant, walking or running. The direction comes from where the feet land, step by step. Quick turns are left out, and the result says how much was used.',
    'Foot direction is the angle between the shoe and the way the person is really going, as if you looked straight down on them. A 3D shoe is laid over the real one in the pictures where it is flat on the ground, and the height of the camera is worked out too. So nobody loses points for walking at a slant. Heel flick is measured the same way, with the shoe hanging in the air.',
    'From the side only foot direction can be scored. A knee caving in or a heel whipping in moves straight towards the camera there, so it can\'t be seen. From the front, from behind and at a small slant every part counts.',
    '"Borderline" means the result is close enough to a cutoff that normal step-to-step change could tip it.',
    '"Can\'t tell" means the body part was hidden, cut off or behind a caption the whole time, the steps were so far apart that they say nothing, or the camera was too far to the side to see that part.',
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

// Everything but the foot direction is about what goes sideways across the path: a knee caving in, a heel whipping in, a chest
// moving over a foot. The camera sees that in full from the front and from behind, a part of it from an angle, and none of it
// from the side. So each reading is stretched by how much shows, and left out when too little does.
export const SEEN = { knee: 0.45, flick: 0.6, trunk: 0.35 };
const out = f => f === 'R' ? 1 : -1;
export function measure({ P, S, size, step, landings, way, from }, feet, H, cover) {
  const n = P.length, side = i => Math.cos(way.at(i) * Math.PI / 180), square = Math.abs(Math.cos(way.deg * Math.PI / 180)), readings = [];
  const legLen = median(P.flatMap(p => p ? [0, 1].map(o => dist(p[23 + o], p[25 + o]) + dist(p[25 + o], p[27 + o])) : []));
  const leg = i => legLen * size[i] / S; // the whole leg in this frame
  const frames = (l, a, b) => { const all = []; for (let i = Math.max(0, Math.round(l.i + a * step)); i <= Math.min(n - 1, Math.round(l.i + b * step)); i++) if (P[i]) all.push(i); return all; };
  const add = (l, k, trait, phase, c, extra = {}) => { const m = median(c.map(x => x.v)); readings.push({ foot: l.foot, step: k + 2, phase, trait, v: m, frame: closest(c, m), n: c.length, spread: spread(c.map(x => x.v)), ...extra }); };

  // The knee caves in and the chest moves over most once the leg carries all the weight, so both skip the landing and look a
  // little past the loaded phase.
  const LOADED = [0.46, 0.86];
  if (square >= SEEN.knee) landings.forEach((l, k) => {
    const o = l.foot === 'L' ? 0 : 1, c = [];
    for (const i of frames(l, ...LOADED)) {
      const p = P[i], h = p[23 + o], q = p[25 + o], a = p[27 + o], [H2, K, A, E] = [23, 25, 27, 29].map(j => p[j + 1 - o]);
      if ([h, q, a].some(p => covered(during(cover, i + from), p.x, p.y))) continue;
      // The other leg can swing in front of this knee or ankle, and then their points can't be trusted.
      if (Math.min(off(q, H2, K), off(q, K, A), off(a, K, A), off(a, A, E)) < 0.12 * size[i]) continue;
      c.push({ i, v: (q.x - (h.x + (a.x - h.x) * (q.y - h.y) / (a.y - h.y))) / leg(i) * 100 * out(l.foot) / side(i) - KNEE_OFF });
    }
    // No real knee sits a tenth of the leg off its line. That is the tracker slipping.
    if (c.length > 1 && Math.abs(median(c.map(x => x.v))) < 10 / square) add(l, k, 'knee', 'load', c);
  });

  // How the foot hangs just after it lifts comes from air.js. A foot that is nearly level says nothing about its heel. One
  // picture alone is often off, so a step needs two, unless a foot has no better step in the whole clip.
  if (square >= SEEN.flick) {
    const lifts = [{ i: landings[0].i - step, foot: landings[0].foot === 'L' ? 'R' : 'L' }, ...landings].map((l, k) => ({ l, k, c: frames(l, ...FLICK).map(i => ({ i, ...feet[i]?.[l.foot]?.air })).filter(x => x.fit > 0.7 && x.pitch > 32 && [x.line.heel, x.line.toe].every(p => shows(during(cover, x.i + from), p, 0.03 * size[x.i]))) }));
    for (const { l, k, c } of lifts) if (c.length) { add(l, k - 1, 'flick', 'flick', c, { lone: c.length < 2 }); const r = readings.at(-1), { line, pitch, down } = c.find(x => x.i === r.frame); Object.assign(r, { line, pitch, down }); }
  }

  // The camera drifts and tilts during a walk, so each step's chest is compared with the steps right before and after it.
  if (square >= SEEN.trunk) {
    const chest = i => { const p = P[i]; return Math.min(p[11].y, p[12].y) < H * 0.03 || Math.min(p[11].v, p[12].v) < 0.5 ? NaN : ((p[11].x + p[12].x) / 2 - (p[23].x + p[24].x) / 2) / leg(i) * 100; };
    const all = landings.map(l => { const c = frames(l, ...LOADED).map(i => ({ i, v: chest(i) })).filter(x => Number.isFinite(x.v)); return { l, c, v: c.length > 1 ? median(c.map(x => x.v)) : NaN }; });
    all.forEach(({ l, c, v }, k) => {
      const near = [all[k - 1], all[k + 1]].filter(x => x && x.l.foot !== l.foot && Number.isFinite(x.v)); if (!Number.isFinite(v) || !near.length) return;
      const at = closest(c, v); readings.push({ foot: l.foot, step: k + 2, phase: 'load', trait: 'trunk', v: (v - near.reduce((a, x) => a + x.v, 0) / near.length) / 2 * out(l.foot) / side(at), frame: at, n: c.length });
    });
  }
  return readings;
}
// Drops the steps seen in only one picture wherever the same foot has a better one.
export const settle = readings => readings.filter(r => !r.lone || !readings.some(q => q.trait === r.trait && q.foot === r.foot && !q.lone));
export const FLICK = [1.2, 1.6]; // when a heel flicks up, in steps after the foot landed

// Seen from an angle, the forward swing of a leg leaks into the picture, the same way for both legs. It cancels in the average
// of left and right, so the difference between them is trusted less the further the camera is to the side.
export function balance(all, way) {
  const readings = settle(all);
  const lean = way.pairs.map(p => Math.abs(Math.sin(p.deg * Math.PI / 180))), avg = p => lean.reduce((a, x) => a + x ** p, 0) / lean.length, s = avg(1);
  const keep = { foot: 1 / (1 + 2 * (9 * avg(4)) ** 2 / 100), knee: 1 / (1 + (s / 0.3) ** 2), flick: 1 / (1 + (s / 0.4) ** 2) }, tilt = { to: v => Math.tan(v * Math.PI / 180), from: v => deg(Math.atan(v)) }, as = t => t === 'flick' ? tilt : { to: v => v, from: v => v };
  return readings.filter(r => {
    if (!(r.trait in keep)) return true;
    const { to, from } = as(r.trait), of = f => { const own = readings.filter(q => q.trait === r.trait && q.foot === f); return own.length ? median(own.map(q => q.raw ?? to(q.v))) : NaN; }, L = of('L'), R = of('R'), mine = r.foot === 'L' ? L : R;
    r.raw = to(r.v);
    if (Number.isFinite(L + R)) r.shift = ((L + R) / 2 - mine) * (1 - keep[r.trait]);
    else if (r.trait === 'knee' && s > 0.25) return r.drop = true, false; // one leg alone says nothing from an angle
    return true;
  }).map(r => { if (r.shift) r.v = as(r.trait).from(r.raw + r.shift); delete r.raw; regrade(r); return r; });
}

// One reading for a whole step, from the shoe fit. It is shown on the picture that agrees with it best.
export function footReading({ foot, k }, { v, n, score, off: unsure, fits }) {
  const best = fits.reduce((a, b) => b.score > a.score ? b : a);
  return { foot, step: k + 2, phase: 'load', trait: 'foot', v, frame: best.i, n, fit: score, unsure, line: best.line };
}

// How far a point is from the line between two others.
const off = (p, a, b) => { const x = b.x - a.x, y = b.y - a.y, t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1))); return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t); };
const closest = (a, m) => a.reduce((p, q) => Math.abs(q.v - m) < Math.abs(p.v - m) ? q : p).i;

// How much one person's steps usually differ, and how far off the middle of them may be before it says nothing at all.
const VARY = { foot: 4, flick: 5, knee: 1, trunk: 1.2 }, LOST = { foot: 13, flick: 16, knee: 4, trunk: 5 };
// The average score over everything the true value could be, a normal curve `off` wide. Steps that agree keep their score.
// The more they disagree, the closer it gets to the middle, because then a strong score would be a guess.
const CURVE = [[-2.4, 0.03], [-1.6, 0.11], [-0.8, 0.22], [0, 0.28], [0.8, 0.22], [1.6, 0.11], [2.4, 0.03]];
const fairScore = (trait, v, off) => off < 0.01 ? scoreOf(trait, v) : tenth(CURVE.reduce((a, [x, w]) => a + w * scoreOf(trait, v + x * off), 0));

// One result per trait (and side, where left and right can be told apart). Every clear step counts, from anywhere in the clip.
export function summarise(readings) {
  const sides = {};
  for (const t of TRAITS) for (const f of t.both ? ['B'] : ['L', 'R']) {
    const own = readings.filter(r => r.trait === t.id && (f === 'B' || r.foot === f)), limit = LIMITS[t.id];
    const steps = [...new Set(own.map(r => r.step))], per = steps.map(s => median(own.filter(r => r.step === s).map(r => r.v))), n = per.length;
    const v = median(per), wobble = n > 1 ? 1.48 * spread(per) : 0;
    // How far the middle of these steps may be from the truth. A few steps can agree by luck, so what is usual counts too.
    const off = 1.25 * Math.sqrt((3 * VARY[t.id] ** 2 + (n - 1) * wobble ** 2) / (n + 2) / n);
    // The chest swings between the two feet, so one step can't show it.
    const reason = !n ? 'none' : t.both && n < 2 ? 'thin' : off > LOST[t.id] ? 'wobble' : '';
    const score = reason ? NaN : fairScore(t.id, v, Math.sqrt(Math.max(0, off ** 2 - limit.slack ** 2))), g = band(score);
    const near = !reason && [v - off, v + off].some(x => grade(t.id, x) !== g);
    sides[t.id + f] = { trait: t.id, foot: f, v, wobble, off, min: Math.min(...per), max: Math.max(...per), near, rough: !reason && (n < 2 || off > 1.6 * limit.slack), grade: g, score, reason, steps: n, readings: own };
  }
  return sides;
}

// One score per trait: the average of left and right, or of whichever could be read. One seen on a single step counts half.
const trust = s => Number.isFinite(s.score) ? s.steps === 1 ? 0.5 : 1 : 0;
const both = (sides, t) => (t.both ? ['B'] : ['L', 'R']).map(f => sides[t.id + f]);
export function traitScore(sides, t) {
  const own = both(sides, t).filter(trust), all = own.reduce((a, s) => a + trust(s), 0);
  return own.length ? tenth(own.reduce((a, s) => a + s.score * trust(s), 0) / all) : NaN;
}

// The overall score decides the label. It is the average of all the parts. A part that couldn't be seen counts half as much
// and as the exact middle, so a few good parts can't make a strong score alone. GOATA cares about the feet most, so without
// any look at them there is no score, and a certified GOATA has to show both a straight foot and a good heel flick.
const MAIN = ['foot', 'flick'], ALMOST = BANDS.goata - 0.1;
export function verdict(sides) {
  const good = Object.values(sides).filter(s => Number.isFinite(s.score)), missing = ['L', 'R'].filter(f => !trust(sides['foot' + f]));
  const parts = TRAITS.map(t => { const own = both(sides, t), seen = own.reduce((a, s) => a + trust(s), 0) / own.length; return { id: t.id, seen, s: traitScore(sides, t), w: t.weight }; }), feet = parts.filter(p => MAIN.includes(p.id));
  const clear = feet.some(p => p.seen >= 0.5), hidden = parts.filter(p => !p.seen).map(p => p.id);
  if (!clear) return { n: good.length, missing, hidden, clear, score: NaN, id: 'unknown' };
  let sum = 0, all = 0; for (const { seen, s, w } of parts) { const gone = 0.5 * (1 - seen) * w; if (seen) { sum += seen * w * s; all += seen * w; } sum += gone * BANDS.middle; all += gone; }
  const plain = tenth(sum / all), held = plain > ALMOST && feet.some(p => p.seen < 0.5), score = held ? ALMOST : plain;
  return { n: good.length, missing, hidden, held, rough: feet.some(p => p.seen < 1) || good.some(s => MAIN.includes(s.trait) && s.rough), clear, score, id: labelOf(score) };
}

// Used when someone moves a foot line to correct it.
export function lineAngle(r, line, { heading, squash }) {
  const o = out(r.foot), dx = line.toe.x - line.heel.x, dy = line.toe.y - line.heel.y, way = heading.at(r.frame), s = r.shift ?? 0;
  if (r.trait === 'flick') return deg(Math.atan(Math.tan(tiltOf(line, r.foot, way, r) * Math.PI / 180) + s));
  const d = deg(Math.atan2(dx, -dy / squash(r.frame))) - way; return (((d + 180) % 360 + 360) % 360 - 180) * o + s;
}
// A real foot has a believable length and points somewhere near the way the person is walking.
export function looksLikeFoot(r, line, A) {
  const S = A.legs.size[r.frame], dx = (line.toe.x - line.heel.x) / S, dy = (line.toe.y - line.heel.y) / S, v = lineAngle(r, line, A);
  if (r.trait === 'flick') { const len = Math.hypot(dx, dy); return dy > 0 && len > 0.2 && len < 1.2 && Math.abs(v) <= 80; }
  const len = Math.hypot(dx, dy / A.squash(r.frame));
  return len > 0.3 && len < 1.6 && Math.abs(v) <= 70;
}
export function regrade(r) { r.score = scoreOf(r.trait, r.v); r.grade = band(r.score); }
