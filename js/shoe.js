// Finds where a planted foot really points, from any side. A simple 3D shoe, or a bare foot, is laid on the ground, seen by a camera that
// looks down at it, and turned until it covers the outline of the real one. This learns the shoe first (length, width,
// height, and where the tracker puts the ankle), because the same outline can be a long shoe turned a little or a short one
// turned a lot. All lengths are in shins. Directions are seen from above: 0 is straight away from the camera, 90 to the right.
import { median } from './legs.js';
import { rad } from './path.js';
import { covered, during, shows } from './cover.js';

export const GRID = 128;                                     // pixels per side of one outline
const CELL = 0.0125, HALF = 88, SIDE = 2 * HALF + 1, NONE = SIDE * SIDE, TURN = 5, TURNS = 360 / TURN;
// The shoe is a flat sole made of upright discs: how far along, how wide and how high each one is.
export const DISCS = [[0.145, 0.80, 1.0], [0.27, 0.82, 1.0], [0.40, 0.88, 0.88], [0.52, 0.95, 0.68], [0.66, 1.0, 0.53], [0.79, 0.94, 0.45], [0.86, 0.74, 0.40], [0.91, 0.50, 0.36]];
// A bare foot has a narrower heel, a wide front and a low, sloping top. It is shorter too, and the ankle sits further back.
export const BARE = [[0.10, 0.55, 1.0], [0.20, 0.62, 1.0], [0.33, 0.66, 0.90], [0.47, 0.78, 0.66], [0.62, 0.95, 0.44], [0.74, 1.0, 0.30], [0.85, 0.92, 0.21], [0.93, 0.66, 0.17]];
const USUAL = { long: 0.68, slim: 2.75, tall: 0.33, bare: false }, SKIN = { ...USUAL, long: 0.61, bare: true }, LONG = [0.59, 0.63, 0.68, 0.73, 0.79], LONGBARE = [0.53, 0.57, 0.61, 0.65, 0.69], SLIM = [2.1, 2.4, 2.75, 3.1], TALL = [0.27, 0.33, 0.39];
const heelOf = bare => bare ? 0.24 : 0.27, ANKLE = 0.55;     // the ankle sits this far along the shoe, and this far up it
const DOWN = [4, 6, 8, 10, 12, 14, 16, 18, 20, 23, 26, 30, 35, 40, 45, 50]; // camera angles the shoe is drawn for
const range = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, turnOf = k => ((k % TURNS) + TURNS) % TURNS, sign = f => f === 'R' ? 1 : -1;

// Draws the shoe once for each direction it is asked for, as a grid around the ankle, then only looks it up.
const drawn = new Map();
function draw({ long, slim, tall, bare }, down, leg) {
  const key = [long, slim, tall, bare, down, leg].join(); if (drawn.has(key)) return drawn.get(key);
  const s = Math.sin(rad(down)), c = Math.cos(rad(down)), up = ANKLE * tall * long, w0 = long / 2 / slim, discs = [], turns = [];
  const base = (bare ? BARE : DISCS).map(([t, w, h]) => [(t - heelOf(bare)) * long, w * w0, h * tall * long * c]);
  base.forEach((d, k) => { discs.push(d); const n = base[k + 1]; if (n) discs.push(d.map((v, q) => (v + n[q]) / 2)); });
  const at = k => turns[k] ??= (() => {
    const T = new Uint8Array(NONE + 1), sn = Math.sin(rad(k * TURN)), cs = Math.cos(rad(k * TURN));
    const column = (i, lo, hi) => { for (let j = Math.max(0, Math.floor(lo / CELL + HALF) + 1); j < SIDE && (j - HALF) * CELL < hi; j++) T[j * SIDE + i] = 1; };
    for (const [a, w, h] of discs) for (let i = 0; i < SIDE; i++) { const d = ((i - HALF) * CELL - a * sn) / w; if (Math.abs(d) >= 1) continue; const half = Math.sqrt(1 - d * d) * w * s, y = a * cs * s - up * c; column(i, y - half, y + h + half); }
    for (let i = 0; i < SIDE; i++) if (Math.abs((i - HALF) * CELL) < leg) column(i, -0.02, 9); // the leg standing in it
    return T;
  })();
  drawn.set(key, at); return at;
}
export const forget = () => drawn.clear();

const lineX = (a, b, y) => a.x + (b.x - a.x) * (y - a.y) / ((b.y - a.y) || 1);
const near = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / Math.max(1e-6, dx * dx + dy * dy))); return Math.hypot(x - a.x - t * dx, y - a.y - t * dy); };

// An outline that grabbed the ground is wide at the bottom of the picture or covers most of it.
function believable(m) {
  let all = 0, low = 0, left = 0, right = 0;
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (m[y * GRID + x]) { all++; if (y >= GRID - 4) low++; if (x < 3) left++; if (x >= GRID - 3) right++; }
  return all < 0.55 * GRID * GRID && low < 0.3 * 4 * GRID && Math.max(left, right) < 0.6 * 3 * GRID;
}
// One picture of one planted foot: `masks` are its outlines, one for each spot that was asked about, `box` says where in the
// video they are, `own` and `other` are the two legs, S is the length of a shin.
export function lookAt({ masks, box, own, other, S }) {
  const ok = masks.filter(believable); if (!ok.length) return null;
  const on = new Uint8Array(GRID * GRID), part = new Float32Array(GRID * GRID); // part: how much of each spot at least two outlines cover
  for (let i = 0; i < on.length; i++) { let n = 0, a = 0, b = 0; for (const m of ok) { n += m[i]; const p = m.part[i]; if (p > a) { b = a; a = p; } else if (p > b) b = p; } on[i] = n >= Math.min(2, ok.length) ? 1 : 0; part[i] = ok.length > 1 ? b : a; }
  const unit = 2 * box.R / GRID, X = x => (x + 0.5) * unit + box.cx - box.R, Y = y => (y + 0.5) * unit + box.cy - box.R, wide = [];
  // Half the width of the leg above the ankle, where it stands apart from the other one.
  for (let h = 0.2; h < 0.6; h += 0.05) {
    const y = own.ankle.y - h * S, q = Math.round((y - box.cy + box.R) / unit - 0.5), x = Math.round((lineX(own.knee, own.ankle, y) - box.cx + box.R) / unit - 0.5);
    if (q < 0 || q >= GRID || x < 0 || x >= GRID || !on[q * GRID + x]) continue;
    let l = x, r = x; while (l > 0 && on[q * GRID + l - 1]) l--; while (r < GRID - 1 && on[q * GRID + r + 1]) r++;
    const them = lineX(other.knee, other.ankle, y); if (X(l) - 0.02 * S < them && them < X(r) + 0.02 * S) continue; // both legs in one piece
    if (l > 0 && r < GRID - 1) wide.push((r - l + 1) * unit / 2 / S);
  }
  return { part, unit, X, Y, own, other, S, wide: wide.length > 2 ? median(wide) : NaN, apart: Math.hypot(own.heel.x - other.heel.x, own.heel.y - other.heel.y) / S };
}
// What is known around the foot, in blocks of 2 by 2 spots: how much of each block is shoe. Legs, whatever is near the other
// foot, and whatever lies outside the picture or behind a caption are left out. The edge on the ground shows the direction best, so everything
// below the ankle counts more.
const APART = 0.3, LOW = 5;
function known(l, wide, cover) {
  const { view } = cover, { part, X, Y, own, other, S, unit } = l, a = own.ankle, A = other.ankle, spots = [], u = [], v = [], on = [], count = [], low = wide > 0.17 ? -0.06 : 0; let all = 0, both = 0, area = 0;
  const strip = (leg, x, y, w, from) => (a.y - y) / S > (a.y - leg.ankle.y) / S + from && Math.abs(x - lineX(leg.knee, leg.ankle, Math.min(y, leg.ankle.y))) < (w + 0.12 * Math.max(0, (leg.ankle.y - y) / S)) * S;
  for (let j = 0; j < GRID; j += 2) for (let i = 0; i < GRID; i += 2) {
    const x = X(i + 0.5), y = Y(j + 0.5), U = (x - a.x) / S, V = (a.y - y) / S;
    if (Math.abs(U) >= 0.95 || V <= -0.65 || V >= 0.55 || x < view.x || y < view.y || x > view.r || y > view.b || covered(cover, x, y)) continue;
    if (strip(own, x, y, wide + 0.05, low) || strip(other, x, y, wide + 0.07, -0.08)) continue;
    const theirs = Math.min(near(x, y, A, other.heel), near(x, y, other.heel, other.toe)) / S, mine = Math.min(near(x, y, a, own.heel), near(x, y, own.heel, own.toe)) / S, at = j * GRID + i, q = (part[at] + part[at + 1] + part[at + GRID] + part[at + GRID + 1]) / 4;
    if (theirs < 0.12) { all++; both += q; }
    spots.push([U, V, q, theirs, mine]);
  }
  // Is the other foot in the outline too? If it is, whatever is shoe near it could be either one, but floor is floor, and that
  // shows where this shoe ends. If it isn't, the outline is this foot alone, but the other one may hide some of it.
  const share = both / Math.max(1, all), joined = share > 0.6, alone = all < 4 || share < 0.2;
  for (const [U, V, q, theirs, mine] of spots) {
    const shoe = q > 0.05, unclear = theirs < 0.17 || theirs < mine;
    if (joined ? shoe ? unclear || theirs < APART : theirs < 0.02 : alone ? theirs < (shoe ? 0.08 : 0.17) : unclear) continue;
    u.push(U); v.push(V); on.push(q); count.push(V < -0.1 ? LOW : 1); area += q;
  }
  return { u: Float32Array.from(u), v: Float32Array.from(v), on: Float32Array.from(on), count: Float32Array.from(count), n: on.reduce((t, q, k) => t + q * count[k], 0), area: area * (2 * unit / S) ** 2, apart: l.apart, ankle: a, S, idx: new Int32Array(u.length) };
}

// How well the shoe covers the outline for each direction (1 is perfect), at the best spot near the ankle. The tracker slips
// along the leg far more than across it, so sliding up or down costs little and never more than a bit.
function cover(cell, shoe, turns, xs, ys, usual, pull, weight) {
  const { u, v, on, count, n, idx } = cell, best = turns.map(() => -1), at = turns.map(() => [0, 0]), pics = turns.map(shoe);
  for (const dy of ys) for (const dx of xs) {
    for (let q = 0; q < u.length; q++) { const i = Math.round((u[q] - dx) / CELL) + HALF, j = Math.round((v[q] - dy) / CELL) + HALF; idx[q] = i >= 0 && j >= 0 && i < SIDE && j < SIDE ? j * SIDE + i : NONE; }
    const cost = weight * (Math.min(9, ((dx - usual[0]) / pull[0]) ** 2) + Math.min(2, ((dy - usual[1]) / pull[1]) ** 2)) / 2;
    for (let k = 0; k < pics.length; k++) {
      const T = pics[k]; let all = 0, both = 0; for (let q = 0; q < idx.length; q++) if (T[idx[q]]) { all += count[q]; both += count[q] * on[q]; }
      const s = both / Math.max(1, all + n - both) - cost; if (s > best[k]) { best[k] = s; at[k] = [dx, dy]; }
    }
  }
  return { best, at };
}
const nearest = down => DOWN.reduce((a, b) => Math.abs(b - down) < Math.abs(a - down) ? b : a);
const thin = a => { const good = a.filter(c => c.apart > 0.35 && c.w > 0.6), use = good.length > 3 ? good : a, by = Math.max(1, Math.floor(use.length / 12)); return use.filter((_, i) => i % by === 0).slice(0, 14); };
const spread = way => range(-12, 12, 2).map(q => turnOf(Math.round(way / TURN + q)));

// Gets the pictures of the planted feet ready, without the ones where the foot has left the video: [{ look, foot, land, i, part }], land counts the steps of one part.
export function prepare(looks, cover) {
  const wide = looks.map(l => l.look.wide).filter(Number.isFinite).sort((a, b) => a - b), half = wide.length > 2 ? wide[Math.floor((wide.length - 1) / 4)] : 0.13;
  const leg = Math.min(0.2, Math.max(0.08, Math.round(half * 0.8 / 0.04) * 0.04));
  return { leg, cells: looks.filter(({ look: { own, S }, at }) => [own.heel, own.toe].every(p => shows(during(cover, at), p, 0.06 * S))).map(({ look, ...at }) => ({ ...known(look, half, during(cover, at.at)), ...at })).filter(c => c.area > 0.024).map(c => ({ ...c, w: Math.min(1, c.area / 0.05) })) };
}

// The shoe also shows how far the camera looks down on it. Blend that with what the steps say.
export function cameraHeight(cells, leg, way) {
  const use = thin(cells); if (use.length < 3) return way.cam;
  const at = way.cam.at, off = Math.max(way.cam.off, 3.5), xs = range(-0.06, 0.06, 0.03), ys = range(-0.45, 0.05, 0.05);
  const tried = DOWN.filter(e => Math.abs(e - at) <= 3 * off).map(e => ({ e, v: mean(use.map(q => Math.max(...cover(q, draw(USUAL, e, leg), spread(way.at(q.i)), xs, ys, [0, -0.14], [0.03, 0.12], 0.05).best))) }));
  if (tried.length < 2) return way.cam;
  const top = Math.max(...tried.map(t => t.v)); let sum = 0, m = 0, mm = 0;
  tried.forEach((t, k) => { const a = tried[k - 1] ?? t, b = tried[k + 1] ?? t, p = Math.exp((t.v - top) / 0.015 - ((t.e - at) / off) ** 2 / 2) * (b.e - a.e) / (a !== t && b !== t ? 2 : 1); sum += p; m += p * t.e; mm += p * t.e * t.e; });
  m /= sum; return { at: m, off: Math.sqrt(Math.max(0, mm / sum - m * m)) };
}

// This person's shoe, or bare foot. Every cell needs `way` (the walking direction, in degrees) and `down` (the camera).
export async function learnShoe(cells, leg, tick) {
  const use = thin(cells), xs = range(-0.075, 0.075, 0.025), ys = range(-0.45, 0.05, 0.05); let done = 0;
  // Seen from the front or from behind, the tracker puts ankles a little too far out.
  const lean = use.map(q => -0.025 * Math.cos(rad(q.way)) * sign(q.foot));
  const fit = async shoe => {
    await tick?.(Math.min(1, ++done / 48)); const { long, slim, tall, bare } = shoe;
    const got = use.map((q, k) => cover(q, draw(shoe, nearest(q.down), leg), spread(q.way), xs.map(x => x + lean[k]), ys, [lean[k], -0.14], [0.03, 0.12], 0.05));
    return { shoe, got, v: mean(got.map(g => Math.max(...g.best))) - 0.014 * (Math.log(long / (bare ? SKIN : USUAL).long) / 0.06) ** 2 - 0.01 * (Math.log(slim / USUAL.slim) / 0.15) ** 2 - 0.04 * ((tall - USUAL.tall) / 0.05) ** 2 };
  };
  const search = async (from, list) => { let top = await fit(from); for (const [key, all] of list) for (const o of all) { if (o === top.shoe[key]) continue; const t = await fit({ ...top.shoe, [key]: o }); if (t.v > top.v) top = t; } return top; };
  // Most people wear shoes, so it takes a clearly better fit to call it a bare foot.
  const shod = await search(USUAL, [['long', LONG], ['slim', SLIM], ['tall', TALL], ['long', LONG], ['slim', SLIM]]), skin = await search(SKIN, [['long', LONGBARE], ['slim', SLIM], ['tall', TALL], ['long', LONGBARE]]), best = skin.v - 0.02 > shod.v ? skin : shod;
  // Where the ankle sits in it, for each part of the clip: that changes a little with the view.
  const place = got => { const spots = got.map(g => g.at[g.best.indexOf(Math.max(...g.best))]), of = k => { const own = k.length > 2 ? k : use.map((_, i) => i); return [median(own.map(i => spots[i][0] * sign(use[i].foot))), median(own.map(i => spots[i][1]))]; }; return Object.fromEntries([...new Set(cells.map(c => c.part))].map(p => [p, of(use.flatMap((q, i) => q.part === p ? [i] : []))])); };
  // Several lengths and widths fit about as well, above all from the front, where a wide shoe looks like one that is turned
  // out. Each reads the angle a bit differently. So keep them all, by how well they fit.
  const many = [];
  for (const slim of SLIM) for (const long of best.shoe.bare ? LONGBARE : LONG) { const t = long === best.shoe.long && slim === best.shoe.slim ? best : await fit({ ...best.shoe, long, slim }), w = Math.exp((t.v - best.v) / 0.012); if (w > 0.15) many.push({ shoe: t.shoe, place: place(t.got), w }); }
  return { ...best.shoe, score: best.v, many, leg };
}

// Reads one step from all its pictures together: how far the foot points outward from the way the person walks, in degrees.
const SPAN = 16, WIDE = 70;
export function readStep(cells, fit) {
  if (cells.length < 2) return null;
  const s = sign(cells[0].foot), out = fit.many.map(({ shoe, place, w }) => {
    const off = place[cells[0].part], xs = range(-0.075, 0.075, 0.025).map(x => x + off[0] * s), ys = range(-0.24, 0.18, 0.03).map(y => y + off[1]), sum = new Float64Array(2 * WIDE + 1); let all = 0;
    const each = cells.map(c => {
      const base = Math.round(c.way / TURN), turns = range(-SPAN, SPAN, 1).map(q => turnOf(base + q)), { best, at } = cover(c, draw(shoe, nearest(c.down), fit.leg), turns, xs, ys, [off[0] * s, off[1]], [0.05, 0.06], 0.08), from = (base - SPAN) * TURN - c.way;
      return { c, best, at, from, own: Math.max(...best) };
    });
    // Where the other foot swings past, the two melt into one outline. Those pictures fit worse than the step's others.
    const good = each.filter(e => e.own >= Math.max(...each.map(e => e.own)) - 0.12);
    for (const { c, best, from } of good) {
      for (let g = 0; g <= 2 * WIDE; g++) { const x = (g - WIDE - from) / TURN, k = Math.min(best.length - 2, Math.max(0, Math.floor(x))); sum[g] += c.w * (best[k] + (best[k + 1] - best[k]) * Math.min(1, Math.max(0, x - k))); }
      all += c.w;
    }
    // Nobody walks with a foot turned sideways. This only starts to count past 40° out and 16° in.
    for (let g = 0; g <= 2 * WIDE; g++) sum[g] -= 0.05 * all * (Math.max(0, Math.abs(s * (g - WIDE) - 12) - 28) / 20) ** 2;
    let top = 0; for (const x of sum) top = Math.max(top, x / all);
    let a = 0, b = 0, c = 0; sum.forEach((x, g) => { const q = Math.max(0, x / all - top + 0.02), d = g - WIDE; a += q * d; b += q; c += q * d * d; });
    return { v: s * a / b, off: Math.sqrt(Math.max(0, c / b - (a / b) ** 2)), top, w, each, shoe, n: good.length };
  });
  const sum = out.reduce((a, o) => a + o.w, 0), v = out.reduce((a, o) => a + o.w * o.v, 0) / sum, best = out.reduce((a, o) => o.w > a.w ? o : a);
  return best.n < 2 ? null : { v, score: best.top, off: best.off, n: best.n, of: cells.length, fits: best.each.map(({ c, best: b, at, from }) => { const k = Math.min(b.length - 1, Math.max(0, Math.round((s * v - from) / TURN))); return { i: c.i, score: b[k], line: soleLine(c, best.shoe, at[k], c.way + s * v) }; }) };
}
// The middle of the sole from heel to toe, in the video.
function soleLine({ ankle, S, down }, { long, tall, bare }, [dx, dy], way) {
  const heel = heelOf(bare), s = Math.sin(rad(down)), c = Math.cos(rad(down)), at = a => ({ x: ankle.x + (dx + a * long * Math.sin(rad(way))) * S, y: ankle.y - (dy + a * long * Math.cos(rad(way)) * s - ANKLE * tall * long * c) * S });
  return { heel: at(0.02 - heel), toe: at(0.96 - heel) };
}
