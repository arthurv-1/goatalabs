// All the shared wording, so a trait or a phase is called the same thing everywhere.
import { PHASES } from './gait.js';
import { TRAITS } from './score.js';

export const $ = id => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => {
  const { data, aria, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  for (const [k, v] of Object.entries(aria ?? {})) e.setAttribute(k === 'role' ? k : `aria-${k}`, v);
  for (const [k, v] of Object.entries(data ?? {})) e.dataset[k] = v;
  e.append(...kids.filter(k => k != null && k !== false));
  return e;
};
export const SIDE = { L: 'Left', R: 'Right' };
export const PHASE = Object.fromEntries(PHASES.map(p => [p.id, p.name]));
export const TRAIT = Object.fromEntries(TRAITS.map(t => [t.id, t]));
export const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const out = score => score.toFixed(1); // always one decimal, so 7 reads as 7.0
export const ICONS = {
  play: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.6v12.8c0 .8.9 1.3 1.6.8l9.3-6.4c.6-.4.6-1.2 0-1.6L7.600 2.800C6.900 2.300 6 2.800 6 3.600Z"/></svg>',
  pause: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4.500" y="3" width="4" height="14" rx="1.300"/><rect x="11.500" y="3" width="4" height="14" rx="1.300"/></svg>',
  chevron: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5 2 5 5-5 5"/></svg>',
};

// Where this site lives, as people would type it. It goes on everything somebody can save or send.
const here = (location.host + location.pathname).replace(/\/(index\.html)?$/, '');
export const SITE = /^(localhost|127\.)/.test(here) ? 'arthurv-1.github.io/goatalabs' : here;

// The label at the top of a result. It is this site's own, and the page always says so next to it.
export const LABEL = { goata: 'Certified GOATA', woata: 'Certified WOATA', nearGoata: 'Leans GOATA', nearWoata: 'Leans WOATA', unknown: 'Not enough to judge' };

// How far a knee or chest moved is a share of leg length, which means nothing to a reader, so it is said in words.
const knee = v => v >= -0.5 && v < 0.5 ? 'in line' : v < 0 ? (v < -2 ? 'caves in' : 'slightly in') : v < 1 ? 'barely out' : v <= 6 ? 'slightly out' : 'far out';
export const say = (trait, v) => {
  const d = Math.round(Math.abs(v));
  switch (trait) {
    case 'foot': return d < 3 ? 'Points straight' : `Toes ${v > 0 ? 'out' : 'in'} ${d}°`;
    case 'flick': return d < 4 ? 'Heel goes straight up' : v > 0 ? `Heel whips in, sole tilted ${d}°` : `Heel drifts out, sole tilted ${d}°`;
    case 'knee': return `Knee ${{ 'in line': 'in line with the leg', 'caves in': 'caves in', 'slightly in': 'caves in slightly', 'barely out': 'barely bows out', 'slightly out': 'bows out slightly', 'far out': 'bows far out' }[knee(v)]}`;
    case 'trunk': return d < 1 ? 'Chest stays in the middle' : v < 0 ? 'Chest moves away from the foot' : v < 4 ? 'Chest barely moves over the foot' : 'Chest moves over the foot';
  }
};
// The one-line comparison under each reading. The white line is always drawn next to it.
export const AIM = {
  foot: ['Right along the white line, like GOATA.', 'GOATA keeps them on the white line.'],
  flick: ['That is the "heel away" GOATA wants.', 'GOATA moves the heel out.'],
  knee: ['A slight outward bow, like GOATA.', 'GOATA bows it slightly outward.'],
  trunk: ['Loaded over one leg, like GOATA.', 'GOATA moves it over the foot.'],
};
export const explain = (trait, v, grade) => `${say(trait, v)}. ${trait === 'flick' && grade === 'goata' && v >= 4 ? 'Close enough to straight up for GOATA.' : AIM[trait][grade === 'goata' ? 0 : 1]}`;
// What the words next to a drawing are about.
export const partName = (trait, foot) => ({ foot: `${SIDE[foot]} foot`, flick: `${SIDE[foot]} heel`, knee: `${SIDE[foot]} knee`, trunk: TRAIT.trunk.name })[trait];
// The number beside the line on the video. Nothing when it is as good as straight.
export const angle = (trait, v) => { const d = Math.round(Math.abs(v)); return trait === 'foot' && d >= 3 || trait === 'flick' && d >= 4 ? `${d}°` : ''; };
// Short form, for the rows.
export const brief = (trait, v) => {
  const d = Math.round(Math.abs(v));
  switch (trait) {
    case 'foot': return d < 3 ? 'straight' : `${d}° ${v > 0 ? 'out' : 'in'}`;
    case 'flick': return d < 4 ? 'straight up' : `${d}° ${v > 0 ? 'in' : 'out'}`;
    case 'knee': return knee(v);
    case 'trunk': return d < 1 ? 'in the middle' : v < 0 ? 'away from the foot' : v < 4 ? 'barely over the foot' : 'over the foot';
  }
};

// "Left 21° out, right 25° out", or "Both barely out" when they match.
export const both = (trait, sides) => { const w = sides.map(s => brief(trait, s.v)); return w.length > 1 && w[0] === w[1] ? `Both ${w[0]}` : upper(sides.map((s, i) => `${lower(SIDE[s.foot])} ${w[i]}`).join(', ')); };

// Which way somebody walks, in words. 0 is straight away from the camera, 90 to the right of the picture.
export const heads = deg => {
  const d = ((deg + 180) % 360 + 360) % 360 - 180, a = Math.abs(d), side = d > 0 ? 'right' : 'left';
  return a <= 12 ? 'away from the camera' : a >= 168 ? 'towards the camera' : a > 70 && a < 110 ? `across the picture, to the ${side}` : `${a < 90 ? 'away from' : 'towards'} the camera and to the ${side}`;
};

export const ERRORS = {
  notvideo: "That file isn't a video. Choose an MP4, MOV or WebM.",
  format: "This browser can't open that video. iPhone clips in High Efficiency format often cause this: on the phone, go to Settings, Camera, Formats, choose Most Compatible and film again, or convert the clip to MP4.",
  nopicture: "This browser can play the sound in that file but can't read the picture. iPhone clips in High Efficiency format often cause this: on the phone, go to Settings, Camera, Formats, choose Most Compatible and film again, or convert the clip to MP4.",
  slow: "That video didn't open in time. Try again. If you came here from another app, open this page in Safari or Chrome instead.",
  asleep: 'Your device put the video to sleep before it could be read. Press Try again to wake it up. If it keeps happening, turn off Low Power Mode.',
  unread: "The file couldn't be read. If it's stored in the cloud, download it to this device first, then try again.",
  stalled: 'The video stopped responding partway through. Keep this tab open and the screen on, then try again.',
  short: 'That clip is too short. Use one with at least 6 steps.',
  nobody: 'No walking person could be found in that clip. Pick one where you can see the whole person, not too far away.',
  turning: "There aren't enough steps in a row without a turn. Pick a clip with at least 6 steps in one direction. Any direction works.",
  cropped: "The legs couldn't be followed for enough steps, usually because too much of the body is out of the picture. Pick a clip where you can see the person from head to heels for at least 6 steps. Dipping down to the feet for a second or two is fine.",
  steps: 'Fewer than 3 clear steps were found. Use a clip where the person walks for at least 6 steps.',
  feet: "The feet couldn't be outlined. Shoes that stand out from the ground and a closer camera both help.",
  model: "The tracker couldn't be downloaded. Check your internet connection, then try again.",
  tracker: "The tracker couldn't start in this browser. An up-to-date Chrome, Edge or Safari works best.",
  muxer: "The video maker couldn't be downloaded. Check your internet connection, then try again.",
  encoder: "This browser can't make videos. An up-to-date Chrome, Edge or Safari works best.",
  movie: 'Something went wrong while making the video. Try again.',
  other: 'Something went wrong while checking that video. Try again, or try a shorter clip.',
};
