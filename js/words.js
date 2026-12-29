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

// The label at the top of a result. It is this site's own, and the page always says so next to it.
export const LABEL = { goata: 'Certified GOATA', woata: 'Certified WOATA', mixed: 'Mixed: not certified', unknown: 'Not enough to certify' };

// How far a knee or chest moved is a share of leg length, which means nothing to a reader, so it is said in words.
const knee = v => v >= -0.5 && v < 0.5 ? 'in line' : v < 0 ? (v < -2 ? 'caves in' : 'slightly in') : v < 1 ? 'barely out' : v <= 6 ? 'slightly out' : 'far out';
const gap = v => v < 0.05 ? 'crossing over' : v < 0.15 ? 'almost on one line' : v <= 0.55 ? 'about a fist apart' : v <= 0.7 ? 'a little wide' : 'wide apart';
export const say = (trait, v) => {
  const d = Math.round(Math.abs(v));
  switch (trait) {
    case 'foot': return d < 3 ? 'Points straight' : `Toes ${v > 0 ? 'out' : 'in'} ${d}°`;
    case 'flick': return d < 4 ? 'Heel goes straight up' : v > 0 ? `Heel whips in, sole tilted ${d}°` : `Heel drifts out, sole tilted ${d}°`;
    case 'knee': return `Knee ${{ 'in line': 'in line with the leg', 'caves in': 'caves in', 'slightly in': 'caves in slightly', 'barely out': 'barely bows out', 'slightly out': 'bows out slightly', 'far out': 'bows far out' }[knee(v)]}`;
    case 'hip': return d < 1 ? 'Hips level' : d <= 5 ? `Hips close to level, within ${d}°` : v > 0 ? `Lifted side drops ${d}°` : `Lifted side rides up ${d}°`;
    case 'trunk': return d < 1 ? 'Chest stays in the middle' : v < 0 ? 'Chest moves away from the foot' : v < 4 ? 'Chest barely moves over the foot' : 'Chest moves over the foot';
    case 'track': return `Feet ${gap(v)}`;
  }
};
// The one-line comparison under each reading in the demo and the breakdown video.
export const AIM = {
  foot: ['Right where GOATA wants it.', 'GOATA points it straight ahead.'],
  flick: ['That is the "heel away" GOATA wants.', 'GOATA moves the heel out.'],
  knee: ['A slight outward bow, like GOATA.', 'GOATA bows it slightly outward.'],
  hip: ['Steady, like GOATA.', 'GOATA keeps them level.'],
  trunk: ['Loaded over one leg, like GOATA.', 'GOATA moves it over the foot.'],
  track: ['About the gap GOATA teaches.', 'GOATA keeps about a fist between.'],
};
export const explain = (trait, v, grade) => `${say(trait, v)}. ${AIM[trait][grade === 'goata' ? 0 : 1]}`;
// Short form, for the rows and the tag beside the line on the video.
export const brief = (trait, v) => {
  const d = Math.round(Math.abs(v));
  switch (trait) {
    case 'foot': return d < 3 ? 'straight' : `${d}° ${v > 0 ? 'out' : 'in'}`;
    case 'flick': return d < 4 ? 'straight up' : `${d}° ${v > 0 ? 'in' : 'out'}`;
    case 'knee': return knee(v);
    case 'hip': return d < 1 ? 'level' : `${d}° ${v > 0 ? 'drop' : 'lift'}`;
    case 'trunk': return d < 1 ? 'in the middle' : v < 0 ? 'away from the foot' : v < 4 ? 'barely over the foot' : 'over the foot';
    case 'track': return gap(v);
  }
};

// "Left 21° out, right 25° out", or "Both barely out" when they match.
export const both = (trait, sides) => { const w = sides.map(s => brief(trait, s.v)); return w.length > 1 && w[0] === w[1] ? `Both ${w[0]}` : upper(sides.map((s, i) => `${lower(SIDE[s.foot])} ${w[i]}`).join(', ')); };

export const ERRORS = {
  notvideo: "That file isn't a video. Choose an MP4, MOV or WebM.",
  format: "This browser can't open that video. iPhone clips in High Efficiency format often cause this: on the phone, go to Settings, Camera, Formats, choose Most Compatible and film again, or convert the clip to MP4.",
  nopicture: "This browser can play the sound in that file but can't read the picture. iPhone clips in High Efficiency format often cause this: on the phone, go to Settings, Camera, Formats, choose Most Compatible and film again, or convert the clip to MP4.",
  slow: "The video took too long to open. If it's stored in the cloud, download it to this device first, then try again.",
  stalled: 'The video stopped responding partway through. Keep this tab open and the screen on, then try again.',
  short: 'That clip is too short. Use one with at least 6 steps.',
  nobody: 'No walking person could be followed through that clip. Try one with a single person in frame, lit from the front or side.',
  side: 'This looks like it was filmed from the side. Film from directly behind so both feet can be measured.',
  front: 'This looks like it was filmed from the front. Film from directly behind instead.',
  steps: 'Fewer than 3 clear steps were found. Use a clip where the person walks away from the camera for at least 6 steps.',
  feet: "The feet couldn't be outlined. Shoes that stand out from the ground and a closer camera both help.",
  model: "The tracker couldn't be downloaded. Check your internet connection, then try again.",
  tracker: "The tracker couldn't start in this browser. An up-to-date Chrome, Edge or Safari works best.",
  muxer: "The video maker couldn't be downloaded. Check your internet connection, then try again.",
  encoder: "This browser can't make videos. An up-to-date Chrome, Edge or Safari works best.",
  movie: 'Something went wrong while making the video. Try again.',
  other: 'Something went wrong while checking that video. Try again, or try a shorter clip.',
};
