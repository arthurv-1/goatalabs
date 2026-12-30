// Finds how a foot hangs in the air, from any side but straight across. The shoe that was learned on the ground is tipped toes
// down, turned and resized until it covers the outline of the real one. A foot seen from an angle or by a tilted camera looks
// turned when it isn't, and this takes both into account. All lengths are in shins, all angles in degrees.
import { GRID, DISCS, BARE } from './shoe.js';
import { covered } from './cover.js';

const CELL = 0.03, HALF = 34, SIDE = 2 * HALF + 1, ROW = 3 * SIDE, RIM = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);
const UP = { shoe: 0.25, bare: 0.2 }, BACK = { shoe: 0.27, bare: 0.24 }; // the ankle sits this high above the sole, and this far along it
const range = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);
const PITCH = range(2.5, 85, 7.5), OUT = range(-40, 70, 10), XS = range(-4, 4, 1), YS = range(-6, 6, 1); // XS and YS in cells
const HIDDEN = 0.2; // what it costs when a part of the shoe has to be behind something, against 1 for a part that is plainly not there
const SIZE = [0.85, 1, 1.2, 1.42]; // a foot that swings back towards a close camera looks bigger than it did on the ground
// How far a walking foot is usually tipped, by how many steps ago it landed.
const USUAL = [[1.1, 40], [1.2, 50], [1.3, 56], [1.4, 52], [1.5, 38], [1.6, 24], [1.7, 8]];
const usual = t => { const k = Math.max(1, USUAL.findIndex(u => t <= u[0])), [a, b] = [USUAL[k - 1], USUAL[k]]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))); };
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI, sign = f => f === 'R' ? 1 : -1;

// Where a point of the shoe shows up: `a` along it, `b` across it, `h` above the sole, all from the ankle.
function view(yaw, pitch, down) {
  const sy = Math.sin(rad(yaw)), cy = Math.cos(rad(yaw)), sp = Math.sin(rad(pitch)), cp = Math.cos(rad(pitch)), sd = Math.sin(rad(down)), cd = Math.cos(rad(down));
  return (a, b, h) => [a * sy * cp + b * cy + h * sy * sp, (h * cp - a * sp) * cd + (a * cy * cp - b * sy + h * cy * sp) * sd];
}
// The smallest shape without dents around some points.
function hull(p) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = q => { const h = []; for (const c of q) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (c[1] - h.at(-2)[1]) <= (h.at(-1)[1] - h.at(-2)[1]) * (c[0] - h.at(-2)[0])) h.pop(); h.push(c); } h.pop(); return h; };
  return [...half(p), ...half([...p].reverse())];
}
const drawn = new Map();
export const forget = () => drawn.clear();
// The cells the shoe fills, as places in a grid of ROW by ROW around the ankle.
function draw(shoe, z, yaw, pitch, down) {
  const key = [z, yaw, pitch, down].join(); if (drawn.has(key)) return drawn.get(key);
  const { slim, tall } = shoe, long = shoe.long * z, kind = shoe.bare ? 'bare' : 'shoe', see = view(yaw, pitch, down), cells = new Set();
  const rings = (shoe.bare ? BARE : DISCS).map(([t, w, h]) => RIM.flatMap(([p, q]) => [0, h * tall * long].map(up => { const r = w * long / 2 / slim, [x, y] = see((t - BACK[kind]) * long + p * r, q * r, up - UP[kind] * z); return [x / CELL + HALF, y / CELL + HALF]; })));
  for (let k = 0; k + 1 < rings.length; k++) {
    const h = hull([...rings[k], ...rings[k + 1]]), xs = h.map(p => p[0]);
    for (let x = Math.max(0, Math.ceil(Math.min(...xs))); x <= Math.min(SIDE - 1, Math.floor(Math.max(...xs))); x++) {
      let lo = Infinity, hi = -Infinity;
      h.forEach((p, i) => { const q = h[(i + 1) % h.length]; if (p[0] === q[0] || Math.min(p[0], q[0]) > x || Math.max(p[0], q[0]) < x) return; const y = p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]); lo = Math.min(lo, y); hi = Math.max(hi, y); });
      for (let y = Math.max(0, Math.ceil(lo)); y <= Math.min(SIDE - 1, Math.floor(hi)); y++) cells.add((y + SIDE) * ROW + x + SIDE);
    }
  }
  const list = Int32Array.from(cells); drawn.set(key, list); return list;
}

const lineX = (a, b, y) => a.x + (b.x - a.x) * (y - a.y) / ((b.y - a.y) || 1);
const near = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / Math.max(1e-6, dx * dx + dy * dy))); return Math.hypot(x - a.x - t * dx, y - a.y - t * dy); };
const turned = (a, b) => { const d = a - b; return d - 360 * Math.round(d / 360); };
// Which way the sole runs in the picture, from straight down, and how far the heel is tipped in as seen from right behind.
const slope = (yaw, pitch, down) => { const [x, y] = view(yaw, pitch, down)(1, 0, 0); return deg(Math.atan2(x, -y)); };
const tilt = (out, pitch) => deg(Math.atan2(Math.sin(rad(out)) * Math.cos(rad(pitch)), Math.sin(rad(pitch))));

// `look` is one picture from foot.js. `way` is where the person is going, `down` how far the camera looks down, and `t` how
// many steps ago this foot landed.
export function hang({ on, sole, X, Y, own, other, S }, foot, way, down, shoe, cover, t) {
  const { view: seen } = cover, a = own.ankle, known = new Int8Array(ROW * ROW), real = new Int8Array(ROW * ROW); let area = 0;
  const leg = (l, x, y, w, from) => y < l.ankle.y - from * S && Math.abs(x - lineX(l.knee, l.ankle, y)) < (w + 0.25 * (l.ankle.y - y) / S) * S;
  const by = (l, x, y) => Math.min(near(x, y, l.ankle, l.heel), near(x, y, l.heel, l.toe)) / S;
  // The legs, whatever is nearer to the other foot, and whatever can't be seen are left out.
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const U = (i - HALF) * CELL, V = (j - HALF) * CELL; if (U * U + V * V > 0.72 || V > 0.3) continue;
    const x = a.x + U * S, y = a.y - V * S, p = X(x), q = Y(y); if (p < 0 || q < 0 || p >= GRID || q >= GRID || x < seen.x || y < seen.y || x > seen.r || y > seen.b || covered(cover, x, y)) continue;
    const mine = by(own, x, y), at = q * GRID + p, k = (j + SIDE) * ROW + i + SIDE;
    // An outline of the shoe alone beats one of shoe and trousers in one piece. The trousers may hide a part of the shoe.
    if (sole ? !sole[at] && (on[at] || leg(own, x, y, 0.17, 0.02) || by(other, x, y) < 0.12) : leg(own, x, y, 0.17, 0.02) || by(other, x, y) < mine || mine >= 0.1 && leg(other, x, y, 0.2, -0.05)) continue;
    known[k] = 1; real[k] = (sole ?? on)[at]; area += real[k];
  }
  if (area * CELL ** 2 < (sole ? 0.03 : 0.05)) return null;
  // Seen from the front, the tracker puts the ankle on the instep, which is lower.
  const lift = 0.09 / CELL * Math.max(0, (-Math.cos(rad(way)) - 0.8) / 0.2);
  const line = deg(Math.atan2(own.toe.x - own.heel.x, own.toe.y - own.heel.y)), to = v => Math.round(v / 5) * 5, tip = usual(t), all = [];
  for (const z of SIZE) for (const pitch of PITCH) for (const out of OUT) {
    const cells = draw(shoe, z, to(way + sign(foot) * out), pitch, to(down)); let v = -1, fit, x, y;
    for (const dx of XS) for (const dy of YS) {
      const move = dy * ROW + dx; let both = 0, mine = 0; for (let c = 0; c < cells.length; c++) { const k = cells[c] + move; both += real[k]; mine += known[k]; }
      const f = both / (area + mine - both + HIDDEN * (cells.length - mine)), s = f - 0.015 * ((dx / 3) ** 2 + ((dy - lift) / 3) ** 2); if (s > v) { v = s; fit = f; x = dx * CELL; y = dy * CELL; }
    }
    // Slightly prefer what a walking foot usually does, and what the body tracker saw.
    const off = turned(line, slope(way + sign(foot) * out, pitch, down));
    all.push({ v: v - 0.01 * (Math.log(z) / 0.15) ** 2 - 0.003 * (out / 25) ** 2 - 0.05 * ((pitch - tip) / 25) ** 2 - 0.01 * Math.min(9, (off / 20) ** 2), fit, out, pitch, x, y, z });
  }
  // Several positions cover it about as well, so average them by how well they do.
  const best = all.reduce((p, q) => q.v > p.v ? q : p), m = { out: 0, pitch: 0, x: 0, y: 0, z: 0 }; let w = 0;
  for (const c of all) { const g = Math.exp((c.v - best.v) / 0.03); if (g < 0.02) continue; w += g; for (const n in m) m[n] += g * c[n]; }
  for (const n in m) m[n] /= w;
  const kind = shoe.bare ? 'bare' : 'shoe', see = view(way + sign(foot) * m.out, m.pitch, down), end = t => { const [x, y] = see((t - BACK[kind]) * shoe.long * m.z, 0, -UP[kind] * m.z); return { x: a.x + (x + m.x) * S, y: a.y - (y + m.y) * S }; };
  // The sole can sit behind the shoe, so its line is drawn through the middle of the shoe as it is seen.
  const cells = draw(shoe, best.z, to(way + sign(foot) * best.out), best.pitch, to(down)); let cx = 0, cy = 0; for (const k of cells) { cx += k % ROW; cy += Math.floor(k / ROW); }
  const heel = end(0.05), toe = end(0.93), ux = toe.x - heel.x, uy = toe.y - heel.y, long = Math.hypot(ux, uy) || 1;
  const mx = a.x + ((cx / cells.length - SIDE - HALF) * CELL + best.x) * S - (heel.x + toe.x) / 2, my = a.y - ((cy / cells.length - SIDE - HALF) * CELL + best.y) * S - (heel.y + toe.y) / 2;
  const off = (mx * uy - my * ux) / long ** 2, put = p => ({ x: p.x + off * uy, y: p.y - off * ux });
  return { v: tilt(m.out, m.pitch), fit: best.fit, pitch: m.pitch, down, line: { heel: put(heel), toe: put(toe) } };
}

// The same angle for a line someone drew by hand. A line has no depth, so the sole keeps the tip it was found with.
export function tiltOf(line, foot, way, { pitch, down }) {
  const want = deg(Math.atan2(line.toe.x - line.heel.x, line.toe.y - line.heel.y)), miss = o => Math.abs(turned(want, slope(way + sign(foot) * o, pitch, down)));
  let best = 0; for (let o = -80; o <= 80; o += 0.5) if (miss(o) < miss(best)) best = o;
  return tilt(best, pitch);
}

// Where the heel in a line would be if it went straight up behind the toes, for a foot tipped just as far.
export function heelUp(line, way, { foot, v, pitch, down }) {
  const turn = deg(Math.asin(Math.min(1, Math.max(-1, Math.tan(rad(v)) * Math.tan(rad(pitch)))))), now = view(way + sign(foot) * turn, pitch, down)(1, 0, 0), [x, y] = view(way, pitch, down)(1, 0, 0);
  const long = Math.hypot(line.heel.x - line.toe.x, line.heel.y - line.toe.y), k = long * Math.min(1.4, Math.max(0.7, Math.hypot(x, y) / (Math.hypot(...now) || 1))) / (Math.hypot(x, y) || 1);
  return { x: line.toe.x - x * k, y: line.toe.y + y * k };
}
