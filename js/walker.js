// A person walking away from the camera, built in 3D so foot angles look the way a real clip shows them.
// Units are metres: x is right, y is up, z is the way they walk.
import { mix, glide } from './callout.js';

// How each walk differs. Angles in degrees, distances in metres. `leg` is thigh plus shin.
export const WALKS = {
  woata: { yaw: 27, whip: 40, bow: -0.03, tilt: 9, gap: 0.095 },
  goata: { yaw: 2, whip: -14, bow: 0.024, tilt: 2, gap: 0.1 },
};
const THIGH = 0.43, SHIN = 0.43, HIP = 0.09, STANCE = 0.62, REACH = 0.36, TRAVEL = 0.78;
export const SPEED = TRAVEL / STANCE; // metres of ground per walking cycle

const rad = d => d * Math.PI / 180, TAU = Math.PI * 2;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1), len = a => Math.hypot(...a), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Reads a value off a list of [phase, value] points.
const key = (p, list) => { for (let i = 1; i < list.length; i++) if (p <= list[i][0]) return mix(list[i - 1][1], list[i][1], glide((p - list[i - 1][0]) / (list[i][0] - list[i - 1][0]))); return list.at(-1)[1]; };
const PITCH = [[0, -14], [0.09, 0], [0.34, 0], [0.62, 50], [0.72, 68], [0.88, 10], [1, -14]]; // heel up is positive
const WHIP = [[0, 0], [0.48, 0], [0.65, 1], [0.76, 1], [0.92, 0], [1, 0]];

// The three directions of a shoe: across, up and forward.
function turn(p, side, w) {
  const y = rad(side * w.yaw), t = rad(key(p, PITCH)), r = rad(side * w.whip * key(p, WHIP)), c = Math.cos(r), s = Math.sin(r);
  const roll = v => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]], f0 = [Math.sin(y), 0, Math.cos(y)];
  return { flat: f0, x: roll([Math.cos(y), 0, -Math.sin(y)]), y: roll(add([0, Math.cos(t), 0], f0, Math.sin(t))), z: roll(add([0, -Math.sin(t), 0], f0, Math.cos(t))) };
}
const inShoe = (s, [a, b, c]) => add(add(add(s.o, s.x, a), s.y, b), s.z, c);
function planted(p, side, w) {
  const s = turn(p, side, w), up = key(p, PITCH), ball = [side * w.gap, 0, REACH - TRAVEL * p / STANCE];
  // The shoe rolls from its heel, onto the ball, and off the toes.
  const grip = up < 0 ? 0 : 0.19 + 0.07 * Math.min(1, up / 45), at = add(ball, s.flat, grip - 0.19);
  return { ...s, o: add(at, s.z, -grip) };
}
function shoeAt(p, side, w) {
  if (p <= STANCE) return planted(p, side, w);
  const off = planted(STANCE, side, w), on = planted(0, side, w), a = inShoe(off, [0, 0, 0.26]), b = inShoe(on, [0, 0, 0.26]);
  const k = (p - STANCE) / (1 - STANCE), s = turn(p, side, w), toe = a.map((v, i) => mix(v, b[i], glide(k)));
  toe[1] += 0.05 * Math.sin(Math.PI * k);
  return { ...s, o: add(toe, s.z, -0.26) };
}

export function pose(w, phase) {
  const p = ((phase % 1) + 1) % 1, sway = -0.028 * Math.cos(TAU * (p - 0.3)), tilt = rad(w.tilt) * Math.cos(TAU * (p - 0.24));
  const mid = [sway, 0.905 + 0.014 * Math.cos(2 * TAU * (p - 0.3)), 0], out = { mid, tilt, legs: {}, arms: {}, w };
  for (const [name, side] of [['L', -1], ['R', 1]]) {
    const q = (p + (side > 0 ? 0.5 : 0)) % 1, shoe = shoeAt(q, side, w), ankle = inShoe(shoe, [0, 0.09, 0.06]);
    const hip = add(mid, [side * HIP * Math.cos(tilt), -side * HIP * Math.sin(tilt), 0]);
    const d = sub(ankle, hip), L = Math.min(len(d), THIGH + SHIN - 0.002), u = d.map(v => v / len(d));
    const a = (THIGH ** 2 - SHIN ** 2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, THIGH ** 2 - a * a));
    const f = [0, 0, 1], b = add(f, u, -dot(f, u)), n = len(b), load = key(q, [[0, 0], [0.12, 1], [0.42, 1], [0.6, 0], [1, 0]]);
    const knee = add(add(add(hip, u, a), b, h / n), [side * w.bow * load, 0, 0]);
    const swing = Math.cos(TAU * (q - 0.5)) * rad(26), sh = [sway * 0.5 + side * 0.185, 1.4, 0.02 + 0.03 * Math.cos(TAU * (q - 0.5))];
    const el = add(sh, [side * 0.05, -0.27 * Math.cos(swing), 0.27 * Math.sin(swing)]), bend = swing + rad(22 + 14 * Math.cos(TAU * (q - 0.5)));
    out.legs[name] = { side, q, hip, knee, ankle, shoe };
    out.arms[name] = { side, sh, el, wr: add(el, [-side * 0.015, -0.25 * Math.cos(bend), 0.25 * Math.sin(bend)]) };
  }
  out.chest = [sway * 0.5, 1.4, 0.02]; out.head = [sway * 0.4, 1.66, 0.04];
  return out;
}

// --- Camera ---------------------------------------------------------------------
export function camera(f, ox, oy, { y = 1.45, z = -3.7, down = 0.19 } = {}) {
  const c = Math.cos(down), s = Math.sin(down);
  return ([X, Y, Z]) => { const dy = Y - y, dz = Z - z, deep = Math.max(0.25, dz * c - dy * s); return { x: ox + f * X / deep, y: oy - f * (dy * c + dz * s) / deep, k: f / deep, deep }; };
}

// --- Drawing --------------------------------------------------------------------
// The body is drawn as thin rings of light, like a scan: near halves bright, far halves faint.
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = v => { const n = len(v) || 1; return v.map(x => x / n); };
const LAST = [[0, 0.02, 0.02], [0.015, 0.033, 0.033], [0.06, 0.037, 0.036], [0.12, 0.03, 0.038], [0.18, 0.047, 0.045], [0.225, 0.045, 0.039], [0.26, 0.028, 0.022], [0.275, 0.008, 0.006]]; // half a sole: [forward, inner edge, outer edge]
const HEIGHT = [[0, 0.075], [0.03, 0.1], [0.08, 0.1], [0.16, 0.072], [0.22, 0.054], [0.275, 0.02]];
const read = (t, list, k = 1) => { for (let i = 1; i < list.length; i++) if (t <= list[i][0]) return mix(list[i - 1][k], list[i][k], (t - list[i - 1][0]) / (list[i][0] - list[i - 1][0])); return list.at(-1)[k]; };

export function drawFigure(g, cam, P, power = 1) {
  const front = new Path2D(), rear = new Path2D(), sole = new Path2D();
  const ring = (c, u, v, rx, rz) => {
    const mid = cam(c).deep; let was = null, last = null;
    for (let i = 0; i <= 26; i++) {
      const a = i / 26 * TAU, q = cam(add(add(c, u, Math.cos(a) * rx), v, Math.sin(a) * rz)), near = q.deep <= mid, path = near ? front : rear;
      if (!last || near !== was) path.moveTo((last ?? q).x, (last ?? q).y); path.lineTo(q.x, q.y); was = near; last = q;
    }
  };
  const limb = (a, b, n, widths) => { const d = unit(sub(b, a)), u = unit(cross(d, [0, 0, 1])), v = cross(u, d); for (let i = 0; i <= n; i++) { const t = i / n, r = read(t, widths); ring(add(a, sub(b, a), t), u, v, r, r); } };
  for (const l of Object.values(P.legs)) {
    limb(add(l.hip, [0, -0.03, 0]), l.knee, 17, [[0, 0.086], [0.25, 0.084], [0.6, 0.066], [0.85, 0.052], [1, 0.05]]);
    limb(l.knee, l.ankle, 17, [[0, 0.05], [0.12, 0.05], [0.32, 0.057], [0.6, 0.043], [0.85, 0.032], [1, 0.034]]);
    const at = p => cam(inShoe(l.shoe, p)), edge = up => [...LAST.map(([z, i]) => at([-l.side * i, up, z])), ...[...LAST].reverse().map(([z, , o]) => at([l.side * o, up, z]))];
    for (const [up, path] of [[0, sole], [0.024, front]]) { edge(up).forEach((q, i) => i ? path.lineTo(q.x, q.y) : path.moveTo(q.x, q.y)); path.closePath(); }
    for (let z = 0.012; z < 0.27; z += 0.0175) { const h = read(z, HEIGHT), i = read(z, LAST, 1), o = read(z, LAST, 2); for (let k = 0; k <= 10; k++) { const a = Math.PI * k / 10, x = -Math.cos(a) * (Math.cos(a) > 0 ? i : o), q = at([l.side * x, 0.024 + (h - 0.024) * Math.sin(a) ** 0.7, z]); k ? front.lineTo(q.x, q.y) : front.moveTo(q.x, q.y); } }
  }
  for (const a of Object.values(P.arms)) {
    limb(a.sh, a.el, 11, [[0, 0.05], [0.3, 0.05], [1, 0.036]]); limb(a.el, a.wr, 11, [[0, 0.036], [0.3, 0.039], [1, 0.024]]);
    limb(a.wr, add(a.wr, sub(a.wr, a.el), 0.42), 5, [[0, 0.024], [0.4, 0.038], [0.8, 0.03], [1, 0.012]]);
  }
  // Seat to shoulders, then neck and head. Rings near the hips tip with them.
  const BODY = [[0, 0.165, 0.11], [0.12, 0.175, 0.118], [0.32, 0.145, 0.098], [0.45, 0.14, 0.092], [0.7, 0.175, 0.115], [0.88, 0.186, 0.112], [0.96, 0.15, 0.09], [1, 0.075, 0.062]];
  const low = add(P.mid, [0, -0.09, 0]), top = add(P.chest, [0, 0.1, 0]);
  for (let i = 0; i <= 27; i++) { const t = i / 27, r = P.tilt * Math.max(0, 1 - t * 1.6); ring(add(low, sub(top, low), t), [Math.cos(r), -Math.sin(r), 0], [0, 0, 1], read(t, BODY, 1), read(t, BODY, 2)); }
  limb(top, add(P.head, [0, -0.09, 0]), 4, [[0, 0.06], [1, 0.052]]);
  for (let i = 1; i < 14; i++) { const a = Math.PI * i / 14, s = Math.sin(a); ring(add(P.head, [0, -Math.cos(a) * 0.118, 0]), [1, 0, 0], [0, 0, 1], 0.079 * s, 0.096 * s); }
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round'; g.lineWidth = 1;
  g.strokeStyle = `rgb(200 200 212 / ${0.16 * power})`; g.stroke(rear); g.strokeStyle = `rgb(240 240 246 / ${0.62 * power})`; g.stroke(front);
  g.lineWidth = 1.8; g.strokeStyle = `rgb(255 255 255 / ${0.95 * power})`; g.stroke(sole); g.restore();
}
// Light rings on the floor, one under every footfall, sliding back as they walk.
export function drawFloor(g, cam, P) {
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineWidth = 1;
  for (const l of Object.values(P.legs)) { const lift = Math.max(0, l.ankle[1] - 0.09), c = [l.ankle[0], 0, l.ankle[2] + 0.06]; for (const [r, a] of [[0.17, 0.3], [0.26, 0.16], [0.37, 0.08]]) { g.beginPath(); for (let i = 0; i <= 40; i++) { const q = cam(add(c, [Math.cos(i / 40 * TAU) * r, 0, Math.sin(i / 40 * TAU) * r])); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); } g.strokeStyle = `rgb(255 255 255 / ${a * Math.max(0, 1 - lift * 7)})`; g.stroke(); } }
  g.restore();
}

// The points a measuring line runs through, already on screen.
export const marks = (cam, P, f) => {
  const l = P.legs[f], at = p => cam(inShoe(l.shoe, p)), up = l.q > STANCE - 0.05 ? 0 : 0.06, gone = at([0, up, 0]);
  return { heel: at([0, up ? 0.1 : 0, 0.005]), toe: at([0, up ? 0.045 : 0, 0.27]), hip: cam(l.hip), knee: cam(l.knee), ankle: cam(l.ankle), ahead: cam(add(inShoe(l.shoe, [0, 0.05, 0]), [0, 0, 0.62])), sole: gone, hips: [cam(P.legs.L.hip), cam(P.legs.R.hip)] };
};
