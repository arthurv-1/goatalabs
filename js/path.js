// Works out from the body points alone which way somebody walks and how far the camera looks down on them, so a walk can
// be filmed from any side. Directions are seen from above: 0 is straight away from the camera, 90 is to the right of the
// picture, 180 is straight towards the camera. The tracker's 3D points (`w`: x right, y down, z away) only give a rough
// idea. The real direction comes from where the feet land.
import { median } from './legs.js';

export const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const real = a => a.filter(Number.isFinite), middle = a => median(real(a));
const quant = (a, q) => { const s = real(a).sort((x, y) => x - y), i = (s.length - 1) * q, k = Math.floor(i); return s.length ? s[k] + (s[Math.min(k + 1, s.length - 1)] - s[k]) * (i - k) : NaN; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const around = a => Math.atan2(mean(a.map(Math.sin)), mean(a.map(Math.cos)));       // the average of some directions
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const other = f => f === 'L' ? 'R' : 'L';

// A soft average over 2k + 1 frames that skips the missing ones.
function smooth(x, k = 1) {
  return x.map((_, i) => { let s = 0, w = 0; for (let j = Math.max(0, i - k); j <= Math.min(x.length - 1, i + k); j++) if (x[j] === x[j]) { const q = 1 + k - Math.abs(j - i); s += x[j] * q; w += q; } return w ? s / w : NaN; });
}
function fill(x) {
  const at = x.map((v, i) => v === v ? i : -1).filter(i => i >= 0); let k = 0;
  return x.map((v, i) => { if (v === v || !at.length) return v; while (k < at.length - 1 && at[k + 1] < i) k++; const a = at[k], b = at[k + 1]; return i < a ? x[a] : b === undefined ? x[a] : x[a] + (x[b] - x[a]) * (i - a) / (b - a); });
}
function unwrap(a) { const out = [...a]; for (let i = 1; i < a.length; i++) { const d = a[i] - a[i - 1]; out[i] = out[i - 1] + d - 2 * Math.PI * Math.round(d / (2 * Math.PI)); } return out; }

// Which way the body points in every frame, in radians. The tracker now and then swaps front and back all by itself, so
// this looks for the smoothest story over the whole clip: a real turn passes through every direction in between, a slip doesn't.
export function findFacing(frames, fps) {
  const n = frames.length, K = 24, STEP = 15, TURN = 450; // nobody spins faster than this many degrees a second
  const az = frames.map(({ pts, w, refilled }) => {
    if (!pts || !w || refilled) return NaN; // a pasted upper body says nothing new, so the frames around it decide
    let x = 0, z = 0; for (const [a, b] of [[24, 23], [12, 11]]) { const dx = w[a].x - w[b].x, dz = w[a].z - w[b].z, l = Math.hypot(dx, dz) || 1; x += dx / l; z += dz / l; }
    return deg(Math.atan2(-z, x)); // forwards is a quarter turn to the left of where the right side is
  });
  const cost = i => Array.from({ length: K }, (_, k) => az[i] === az[i] ? Math.min(4, ((((az[i] - k * STEP + 180) % 360 + 360) % 360 - 180) / 25) ** 2) : 0);
  const reach = Math.max(1, Math.round(TURN / fps / STEP)), back = []; let sum = cost(0);
  for (let i = 1; i < n; i++) {
    const c = cost(i), from = [];
    sum = c.map((v, s) => { let best = Infinity; for (let d = -reach; d <= reach; d++) { const q = (s + d + 4 * K) % K, t = sum[q] + 2 * Math.abs(d); if (t < best) { best = t; from[s] = q; } } return best + v; });
    back.push(from);
  }
  const story = new Array(n); for (let i = n - 1, s = sum.indexOf(Math.min(...sum)); i >= 0; i--) { story[i] = rad(s * STEP); if (i) s = back[i - 1][s]; }
  const v = unwrap(story), near = v.map((t, i) => { const d = Math.atan2(Math.sin(rad(az[i]) - t), Math.cos(rad(az[i]) - t)); return Math.abs(d) < rad(50) ? t + d : NaN; });
  return smooth(near.some(Number.isFinite) ? fill(near) : v, Math.max(1, Math.floor(fps * 0.25)));
}

// The stretches worth measuring: the body can be followed and doesn't turn quickly. After a turn the direction, the
// distance and the count of the steps all start again, so each stretch is measured by itself.
export function findRuns(face, frames, fps) {
  const n = face.length, w = Math.round(0.35 * fps), calm = face.map((_, i) => Math.abs(face[Math.min(n - 1, i + w)] - face[Math.max(0, i - w)]) < rad(35)), runs = [];
  for (let i = 0; i < n;) { let j = i; while (j < n && !frames[j].pts) j++; if (j - i > 0.35 * fps) calm.fill(false, i, j); i = Math.max(j, i + 1); }
  for (let i = 0; i < n;) { let j = i; while (j < n && calm[j]) j++; if (j - i >= fps) runs.push({ from: i, to: j - 1 }); i = Math.max(j, i + 1); }
  return runs.length === 1 && runs[0].to - runs[0].from + 1 > n - 0.4 * fps ? [{ from: 0, to: n - 1 }] : runs;
}

export const shinOf = P => middle(P.flatMap(p => p ? [[25, 27], [26, 28]].map(([a, b]) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y)) : []));

// How long a shin looks in every frame. Somebody who comes closer grows, so one length for the whole clip won't do. The leg
// that stands is nearly straight, so the longer one of the two shows the size, and a line through the second before and
// after takes the steps out of it.
export function sizes(P, S, fps) {
  const raw = P.map(p => p ? Math.log(Math.max(...[27, 28].map(k => Math.hypot(p[k].x - (p[23].x + p[24].x) / 2, p[k].y - (p[23].y + p[24].y) / 2)))) : NaN), w = Math.max(3, Math.round(fps));
  const line = raw.map((_, i) => {
    let a = 0, b = 0, c = 0.02 * w, y = 0, z = 0;
    for (let j = Math.max(0, i - w); j <= Math.min(raw.length - 1, i + w); j++) { if (!Number.isFinite(raw[j])) continue; const x = (j - i) / w, q = 1.02 - Math.abs(x); a += q; b += q * x; c += q * x * x; y += q * raw[j]; z += q * x * raw[j]; }
    return a ? (y * c - z * b) / (a * c - b * b) : NaN;
  }), usual = middle(line);
  return line.map(v => Number.isFinite(v) && Number.isFinite(usual) ? S * Math.exp(v - usual) : S);
}

// Somebody who runs swings the shin up until it is almost level. Nobody does that in a walk. It shows from every side, and in slow motion too.
const runs = (P, size) => quant(P.flatMap((p, i) => p ? [25, 26].map(k => (p[k + 2].y - p[k].y) / size[i]) : []), 0.05) < 0.3;

// How far the left leg is ahead of the right one. The 3D points know it best from the side, the height in the picture
// knows it best from the front and from behind.
function ahead(P, W, face, S) {
  return P.map((p, i) => {
    if (!p || !W[i]) return NaN;
    const w = W[i], s = Math.sin(face[i]), c = Math.cos(face[i]); let g = 0, y = 0;
    for (const k of [27, 29, 31]) g += ((w[k].x - w[k + 1].x) * s + (w[k].z - w[k + 1].z) * c) / 3;
    for (const k of [27, 29]) y += (p[k + 1].y - p[k].y) / 2 / S[i];
    return g * (1 - 0.6 * c * c) + 0.8 * c * Math.abs(c) * y;
  });
}
const level = g => { const a = quant(g, 0.1), b = quant(g, 0.9), m = 0.15 * (b - a); return g.map(v => v - clamp((a + b) / 2, -m, m)); };

// Keeps left and right apart. The legs always pass each other in a walk, so whichever is in front swaps with every step.
// Follow that rhythm, and only ask the tracker which rhythm is which. Changes P and W in place.
const LEG = [25, 27, 29, 31];
function sortLegs(P, W, face, fps, S) {
  const n = P.length, soft = Math.max(1, Math.round(fps * 0.07)), g = level(ahead(P, W, face, S)), size = smooth(fill(g.map(Math.abs)), soft), top = quant(size, 0.9), s = smooth(fill(g), soft);
  if (!(top > 0)) return 0;
  // One leg can look less far ahead than the other, so each side has its own mark.
  const hi = clamp(quant(s, 0.93), 0.5 * top, top), lo = clamp(-quant(s, 0.07), 0.5 * top, top);
  const story = on => {
    const lobes = []; for (let i = 0; i < n;) { let j = i; while (j < n && on[j]) j++; if (j - i >= 3 || j - i >= 2 && (i === 0 || j === n)) lobes.push([i, j - 1]); i = Math.max(j, i + 1); }
    const mid = lobes.map(([a, b]) => (a + b) / 2), gaps = mid.slice(1).map((m, k) => m - mid[k]), step = median(gaps), want = new Array(n).fill(0), num = [0];
    // A blip splits one stretch in two, or a pass is too quick to see: count by the clock.
    gaps.forEach(d => num.push(num.at(-1) + Math.max(0, Math.round(d / step))));
    const sign = k => k % 2 ? -1 : 1, vote = lobes.reduce((a, [p, q], k) => { for (let i = p; i <= q; i++) a += (g[i] || 0) * sign(num[k]); return a; }, 0);
    lobes.forEach(([p, q], k) => want.fill((vote >= 0 ? 1 : -1) * sign(num[k]), p, q + 1));
    const x = gaps.map(d => d / step), uneven = x.length > 1 ? mean(x.map(v => Math.abs(v - Math.round(v)))) + mean(x.map(v => Math.round(v) !== 1 ? 1 : 0)) : 1;
    return { want, cost: uneven + mean(g.map((v, i) => v * want[i] < -0.2 * top ? 1 : 0)) };
  };
  // Read the rhythm twice, with and without trusting the tracker's left and right, and keep the more regular one that needs less mending.
  const a = story(s.map(v => v > 0 ? v > 0.45 * hi : -v > 0.45 * lo)), b = story(size.map(v => v > 0.45 * top)), { want } = b.cost < a.cost ? b : a, swap = g.map((v, i) => want[i] !== 0 && v * want[i] < 0);
  const legs = P.map(p => { if (!p) return null; const x = (p[23].x + p[24].x) / 2, y = (p[23].y + p[24].y) / 2, at = k => [p[k].x - x, p[k].y - y]; return [LEG.flatMap(at), LEG.flatMap(k => at(k + 1))]; });
  const as = (i, s) => s ? [...legs[i][1], ...legs[i][0]] : legs[i].flat(), far = (a, b) => a.reduce((t, v, k) => t + Math.abs(v - b[k]), 0);
  for (let i = 0; i < n; i++) if (!want[i] && P[i]) { // while they pass, take the pairing that lies between both ends
    let l = i - 1, r = i + 1; while (l >= 0 && !(want[l] && P[l])) l--; while (r < n && !(want[r] && P[r])) r++;
    if (l < 0 && r >= n) continue;
    const L = l >= 0 && as(l, swap[l]), R = r < n && as(r, swap[r]), e = L && R ? L.map((v, k) => v + (R[k] - v) * (i - l) / (r - l)) : L || R;
    swap[i] = far(as(i, true), e) < far(as(i, false), e) - 0.02 * S[i];
  }
  const count = swap.filter(Boolean).length;
  // Seen from the front or from behind the tracker hardly ever mixes up the legs, so a story in which it does all the time is wrong.
  if (median(face.map(f => Math.abs(Math.cos(f)))) > 0.75 && count > 0.4 * n) return 0;
  swap.forEach((q, i) => { if (q && P[i]) for (const X of [P[i], W[i]]) for (const k of LEG) [X[k], X[k + 1]] = [X[k + 1], X[k]]; });
  return count;
}

// Two passes right after each other are one slip of the tracker. Leaves out the pair that makes the rest most even.
function dropSlips(pass) {
  while (pass.length > 3) {
    const gaps = pass.slice(1).map((p, k) => p.i - pass[k].i), usual = median(gaps), uneven = a => mean(a.slice(1).map((p, k) => { const x = (p.i - a[k].i) / usual; return Math.abs(x - Math.max(1, Math.round(x))); }));
    let best = pass, low = uneven(pass);
    gaps.forEach((gap, k) => { if (gap < 0.6 * usual) for (const j of [k - 1, k, k + 1]) if (j >= 0 && j + 2 <= pass.length) { const rest = pass.filter((_, q) => q !== j && q !== j + 1), u = uneven(rest); if (u < low) { best = rest; low = u; } } });
    if (best === pass) return;
    pass.splice(0, pass.length, ...best);
  }
}

// When every foot lands. The moment the legs pass each other is the sharpest one to see, and a foot lands halfway between two passes.
const LATE = c => 0.04 - 0.176 * c - 0.03 * c * c; // how late that reads, in steps, for each view. Measured on walks whose steps are known
function findLandings(P, W, face, fps, S) {
  const n = P.length, s = smooth(fill(level(ahead(P, W, face, S))), Math.max(1, Math.round(fps * 0.07))), a = quant(s, 0.95), b = -quant(s, 0.05), big = Math.max(a, b), up = Math.max(a, 0.45 * big), down = Math.max(b, 0.45 * big), pass = [];
  let side = 0, last = 0;
  for (let i = 0; i < n; i++) { // a pass counts once the other leg is clearly in front
    const now = s[i] > 0.3 * up ? 1 : s[i] < -0.3 * down ? -1 : 0;
    if (now && side && now !== side) {
      const z = []; for (let j = last; j < i; j++) if (s[j] * side > 0 && s[j + 1] * side <= 0) z.push(j);
      const j = z.length ? z[z.length >> 1] : (last + i) >> 1; pass.push({ i: s[j] !== s[j + 1] ? j + s[j] / (s[j] - s[j + 1]) : j, foot: now > 0 ? 'L' : 'R' });
    }
    if (now) { side = now; last = i; }
  }
  dropSlips(pass);
  if (pass.length < 2) return { landings: [], step: NaN };
  const step = median(pass.slice(1).map((p, k) => p.i - pass[k].i)), out = [{ i: pass[0].i - step / 2, foot: other(pass[0].foot) }];
  for (let k = 1; k < pass.length; k++) {
    const { i, foot } = pass[k - 1], gap = pass[k].i - i, m = Math.round(gap / step);
    if (gap < 1.6 * step) out.push({ i: i + gap / 2, foot });
    else if (m <= 3 && (m % 2 === 1) === (pass[k].foot !== foot) && Math.abs(gap / m / step - 1) < 0.25) for (let j = 0; j < m; j++) out.push({ i: i + gap * (j + 0.5) / m, foot: j % 2 ? other(foot) : foot });
  }
  out.push({ i: pass.at(-1).i + step / 2, foot: pass.at(-1).foot });
  // The clip often starts in the middle of a step. If enough of that one can be seen, it counts too.
  if (out[0].i > 0.55 * step) out.unshift({ i: out[0].i - step, foot: other(out[0].foot) });
  return { landings: out.map(l => ({ ...l, i: l.i - step * LATE(Math.cos(face[clamp(Math.round(l.i), 0, n - 1)])) })), step };
}

// How far the legs lean away from the camera in the 3D points, from the hips to the ankles, in degrees.
const leanOf = W => middle(W.map(w => w ? deg(Math.atan2(w[27].z + w[28].z - w[23].z - w[24].z, w[27].y + w[28].y - w[23].y - w[24].y)) : NaN));

// One stretch of the clip with left and right sorted out, and its steps.
export function followLegs(frames, face, fps) {
  const P = frames.map(f => f.pts && [...f.pts]), W = frames.map(f => f.pts && f.w && [...f.w]), S = shinOf(P), size = sizes(P, S, fps), swapped = sortLegs(P, W, face, fps, size);
  const found = findLandings(P, W, face, fps, size);
  return { P, W, S, size, running: runs(P, size), face, swapped, lean: leanOf(W), pace: 60 * fps / found.step, ...found };
}

// --- The direction ------------------------------------------------------------------------------------
// The line from one planted foot to the next leans one way on a left step and the other way on a right step, so the average
// of two steps is the walk itself. How long it looks sideways and up in the picture depends on the direction and on how far
// the camera looks down. A step is about as long as one and a half shins, and that settles which of the two it is.
// Somebody who strolls takes shorter steps, and those look just like a camera that is held low. So there the length says
// less, and the 3D points help: the further the camera looks down, the more the legs lean away from it.
const WAYS = Array.from({ length: 180 }, (_, k) => 2 * k), DOWN = Array.from({ length: 29 }, (_, k) => 2 * k + 2);
const WIDE = { at: 0.35, off: 0.17 }, ANY = { at: 24, off: 25 }, LEAN = 6; // LEAN: how far off that is, in degrees
// Below 60 steps a minute the clip itself was slowed down, and says nothing about the pace.
const longOf = pace => { if (pace < 60) return { at: 1.4, off: 0.3 }; const slow = Math.max(0, 1 - pace / 95) || 0; return { at: 1.49 * (1 - 0.9 * Math.min(slow, 0.45)), off: 0.17 + Math.min(slow, 0.6) }; };
function guess(v, w, face, { lean, pace }, cam) {
  const cost = [], long = longOf(pace), { at, off: wide } = cam ?? ANY; let low = Infinity;
  for (const h of WAYS) {
    // From behind the shoe hides the toes, so the tracker makes steps too short there, and from the front too long.
    const s = Math.sin(rad(h)), c = Math.cos(rad(h)), g = 1 - 0.3 * c, up = (v[1] + 0.041 - 0.056 * Math.abs(c)) / g, U = (0.03 + 0.1 * Math.max(0, c)) ** 2;
    const off = Math.atan2(Math.sin(rad(h) - face), Math.cos(rad(h) - face)), body = Math.min(16, (deg(off) / 25) ** 2), tilt = 5.55 + 7.17 * c + 0.95 * c * c + 1.31 * lean;
    for (const e of DOWN) {
      const k = Math.sin(rad(e)); let x = s, y = c * k, A = x * x / 0.0025 + y * y / U + 1 / long.off ** 2, B = x * v[0] / 0.0025 + y * up / U + long.at / long.off ** 2;
      let t = v[0] ** 2 / 0.0025 + up ** 2 / U + Math.log(U) + (long.at / long.off) ** 2 - B * B / A + Math.log(A);
      x = c; y = -s * k; A = x * x / 0.01 + y * y / 0.0064 + 1 / WIDE.off ** 2; B = x * w[0] / 0.01 + y * w[1] / 0.0064 + WIDE.at / WIDE.off ** 2;
      t += w[0] ** 2 / 0.01 + w[1] ** 2 / 0.0064 + (WIDE.at / WIDE.off) ** 2 - B * B / A + Math.log(A) + ((e - at) / wide) ** 2 + body;
      if (!cam && Number.isFinite(tilt)) t += 5 * Math.log(1 + ((e - tilt) / LEAN) ** 2 / 4); // the lean is way off now and then
      cost.push(t); if (t < low) low = t;
    }
  }
  let sum = 0, sx = 0, sy = 0, m = 0, mm = 0;
  cost.forEach((t, q) => { const p = Math.exp((low - t) / 2), h = rad(WAYS[Math.floor(q / DOWN.length)]), e = DOWN[q % DOWN.length]; sum += p; sx += p * Math.sin(h); sy += p * Math.cos(h); m += p * e; mm += p * e * e; });
  m /= sum; return { way: Math.atan2(sx, sy), cam: { at: m, off: Math.sqrt(Math.max(0, mm / sum - m * m)) } };
}

// Where one planted foot is from the other one, in shins: to the right and up in the picture.
function stepVectors({ P, landings, step, size }) {
  const gap = (l, base) => {
    const f = base + (l.foot === 'L' ? 0 : 1), b = base + (l.foot === 'L' ? 1 : 0), xs = [], ys = [];
    for (let i = Math.max(0, Math.ceil(l.i + 0.1 * step)); i <= Math.min(P.length - 1, Math.floor(l.i + 0.25 * step)); i++) if (P[i]) { xs.push((P[i][f].x - P[i][b].x) / size[i]); ys.push((P[i][b].y - P[i][f].y) / size[i]); }
    return [median(xs), median(ys)];
  };
  // Up and down comes from the toes, which stay on the ground. Sideways the ankle and heel are as good, each with its own reach.
  return landings.map(l => { const t = gap(l, 31), a = gap(l, 27), h = gap(l, 29); return [(t[0] / 1.09 + a[0] / 0.94 + h[0] / 0.98) / 3, t[1]]; });
}

// -> at(i): the direction in degrees in any frame, cam: how far the camera looks down, in degrees (and how sure that is).
// A path can bend, and somebody who passes a camera that stands still is seen from the front first and from behind later,
// so the camera height comes from the whole stretch and the direction from the steps around each moment.
export function findWay(leg, known) {
  const { landings: L, step, face } = leg, v = stepVectors(leg), all = [];
  for (let k = 1; k < L.length; k++) {
    if (L[k].foot === L[k - 1].foot || !Number.isFinite(v[k][0] + v[k - 1][0])) continue;
    const s = L[k].foot === 'R' ? 0.5 : -0.5;
    all.push({ t: (L[k].i + L[k - 1].i) / 2, v: [0, 1].map(q => (v[k][q] + v[k - 1][q]) / 2), w: [0, 1].map(q => (v[k][q] - v[k - 1][q]) * s) });
  }
  if (!all.length) return null;
  const mid = (a, key) => [0, 1].map(q => median(a.map(x => x[key][q]))), whole = guess(mid(all, 'v'), mid(all, 'w'), around(face), leg, known), cam = known ?? whole.cam;
  const pairs = all.map(({ t }) => {
    // A straight line through the steps around this moment.
    let a = 0, b = 0, c = 0.6; const y = [0, 0], z = [0, 0];
    for (const q of all) { const x = (q.t - t) / step, w = Math.max(0, 1 - (x / 3.5) ** 2) + 1e-3; a += w; b += w * x; c += w * x * x; for (const k of [0, 1]) { y[k] += w * q.v[k]; z[k] += w * x * q.v[k]; } }
    const now = [0, 1].map(k => (y[k] * c - z[k] * b) / (a * c - b * b)), near = [...all].sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t)).slice(0, 5);
    const body = around(face.slice(Math.max(0, Math.floor(t - 2 * step)), Math.floor(t + 2 * step) + 1));
    return { i: t, way: guess(now, mid(near, 'w'), body, leg, { at: cam.at, off: known ? 1.5 : Math.max(1.5, cam.off / 2) }).way };
  });
  const a = unwrap(pairs.map(p => p.way)), lift = 2 * Math.PI * Math.round((whole.way - median(a)) / (2 * Math.PI)); pairs.forEach((p, k) => { p.deg = deg(a[k] + lift); });
  const at = i => { const b = pairs.findIndex(p => p.i >= i); if (b === 0) return pairs[0].deg; if (b < 0) return pairs.at(-1).deg; const p = pairs[b - 1], q = pairs[b]; return p.deg + (q.deg - p.deg) * (i - p.i) / (q.i - p.i); };
  return { at, pairs, cam, deg: median(pairs.map(p => p.deg)) };
}

// Steps read a little early or late when the camera looks down more or less than usual.
export function settleSteps(leg, way) {
  const c = Math.cos(median(leg.face)); return { ...leg, landings: leg.landings.map(l => ({ ...l, i: l.i - leg.step * c * 0.0065 * (way.cam.at - 15) })) };
}
