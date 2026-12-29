// Behind the headline: one walk recorded as light, the way early motion photographs were made.
// Every thin line is a leg, arm or back at one instant. The joint angles are typical healthy walking curves.
const canvas = document.getElementById('trail'), g = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');

// Reads a repeating curve through [percent of the cycle, degrees] points, smoothly.
const curve = pts => p => {
  const n = pts.length; p = ((p % 1) + 1) % 1 * 100;
  let i = pts.findIndex(([x]) => x > p); if (i < 0) i = n;
  const at = k => { const q = ((k % n) + n) % n, wrap = Math.floor(k / n) * 100; return [pts[q][0] + wrap, pts[q][1]]; }, [a, b, c, d] = [at(i - 2), at(i - 1), at(i), at(i + 1)];
  const t = (p - b[0]) / (c[0] - b[0]), m1 = (c[1] - a[1]) / (c[0] - a[0]) * (c[0] - b[0]), m2 = (d[1] - b[1]) / (d[0] - b[0]) * (c[0] - b[0]);
  return (2 * t ** 3 - 3 * t * t + 1) * b[1] + (t ** 3 - 2 * t * t + t) * m1 + (3 * t * t - 2 * t ** 3) * c[1] + (t ** 3 - t * t) * m2;
};
const HIP = curve([[0, 30], [12, 26], [30, 8], [50, -11], [62, -3], [75, 22], [86, 33]]);
const KNEE = curve([[0, 4], [14, 18], [38, 5], [50, 12], [61, 38], [72, 62], [85, 32], [96, 3]]);
const FOOT = curve([[0, 0], [7, -7], [22, 4], [45, 11], [62, -19], [76, 1], [90, 1]]);
const THIGH = 0.43, SHIN = 0.43, STRIDE = 1.42, rad = Math.PI / 180;

// How far the lowest foot is below the hips, smoothed so the hips glide instead of ticking.
const drop = q => { const a = HIP(q) * rad, b = a - KNEE(q) * rad, f = b + FOOT(q) * rad; return Math.cos(a) * THIGH + Math.cos(b) * SHIN + 0.08 * Math.cos(f) + Math.max(0.05 * Math.sin(f), -0.19 * Math.sin(f)); };
const floor = p => { let sum = 0; for (let k = -10; k <= 10; k++) sum += Math.max(drop(p + k * 0.01), drop(p + 0.5 + k * 0.01)); return sum / 21; };
// One instant, in metres, with the hips at zero. Down is positive.
function instant(p) {
  const leg = q => {
    const a = HIP(q) * rad, b = a - KNEE(q) * rad, f = b + FOOT(q) * rad, knee = [Math.sin(a) * THIGH, Math.cos(a) * THIGH], ankle = [knee[0] + Math.sin(b) * SHIN, knee[1] + Math.cos(b) * SHIN];
    const at = (x, y) => [ankle[0] + x * Math.cos(f) + y * Math.sin(f), ankle[1] - x * Math.sin(f) + y * Math.cos(f)];
    return [[0, 0], knee, ankle, at(-0.05, 0.08), at(0.19, 0.08)];
  };
  const arm = q => { const a = (-0.72 * HIP(q) + 5) * rad, b = a + (24 + 8 * Math.cos(2 * Math.PI * (q - 0.5))) * rad, el = [0.03 + Math.sin(a) * 0.28, -0.5 + Math.cos(a) * 0.28]; return [[0.03, -0.5], el, [el[0] + Math.sin(b) * 0.26, el[1] + Math.cos(b) * 0.26]]; };
  const near = leg(p), far = leg(p + 0.5), low = floor(p), up = l => l.map(([x, y]) => [x, y - low]);
  return { near: up(near), far: up(far), arm: up(arm(p)), other: up(arm(p + 0.5)), back: up([[0, 0], [0.03, -0.5]]), head: up([[0.06, -0.72]])[0] };
}
const TABLE = Array.from({ length: 240 }, (_, i) => instant(i / 240)), at = p => TABLE[Math.floor(((p % 1) + 1) % 1 * 240)];

const GAP = 0.0165, LOOP = 0.8; // metres between instants, and walking speed in metres a second
let W = 0, H = 0, S = 0, ground = 0, span = 0, began = 0, raf = 0, seen = true;

function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight; if (!W) return;
  canvas.width = W * dpr; canvas.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  S = W < 700 ? H * 0.3 : Math.min(H * 0.46, W * 0.29); ground = H * 0.94; span = W / S; draw(performance.now());
}
const line = (pts, x) => { g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo((x + a) * S, ground + b * S) : g.moveTo((x + a) * S, ground + b * S)); g.stroke(); };

function draw(now) {
  if (!W) return;
  const t = still.matches ? 1e4 : (now - began) / 1000, sweep = 2.6, first = t < sweep;
  // The first pass crosses quickly and lays the trail down. After that someone keeps walking through it.
  const u = Math.min(1, t / sweep), who = still.matches ? span * 0.66 : first ? (span + 0.8) * (1 - (1 - u) ** 2.2) - 0.4 : ((t - sweep) * LOOP) % (span + 2.4) - 0.6;
  g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round'; g.lineCap = 'round';
  for (let x = -0.6; x < span + 0.6; x += GAP) {
    const back = who - x, glow = back >= 0 ? Math.exp(-back / 0.7) : Math.exp(back / 0.06), base = first && back < 0 ? 0 : 0.17; if (!base && !glow) continue;
    const f = at(x / STRIDE), a = base + glow * 0.62;
    g.lineWidth = 1; g.strokeStyle = `rgb(255 255 255 / ${a})`; line(f.near, x);
    g.strokeStyle = `rgb(190 190 205 / ${a * 0.34})`; line(f.far, x); g.strokeStyle = `rgb(215 215 225 / ${a * 0.42})`; line(f.arm, x); line(f.back, x);
  }
  // The paths the joints draw through the air.
  const end = first ? who : span + 0.6;
  for (const [part, i, a] of [['near', 1, 0.5], ['near', 2, 0.65], ['near', 4, 0.8], ['arm', 2, 0.4], ['head', null, 0.45]]) {
    g.beginPath(); for (let x = -0.6, n = 0; x <= end; x += 0.02, n++) { const p = i === null ? at(x / STRIDE)[part] : at(x / STRIDE)[part][i], X = (x + p[0]) * S, Y = ground + p[1] * S; n ? g.lineTo(X, Y) : g.moveTo(X, Y); }
    g.strokeStyle = `rgb(255 255 255 / ${a * 0.55})`; g.lineWidth = 1.1; g.stroke();
  }
}
function tick(now) { raf = 0; if (!seen || document.hidden || still.matches || !canvas.clientWidth) return; draw(now); raf = requestAnimationFrame(tick); }
const wake = () => { if (!raf && seen && !document.hidden && !still.matches) raf = requestAnimationFrame(tick); };
began = performance.now() + 250;
new ResizeObserver(() => { resize(); wake(); }).observe(canvas);
new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; wake(); }).observe(canvas);
document.addEventListener('visibilitychange', wake);
