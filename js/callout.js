// Small drawing helpers shared by the example, the player, the breakdown video and the saved picture:
// a line that draws itself, an arrow, and a short label with its score.
import { tint } from './spectrum.js';

export const SIGN = '"Funnel Display", system-ui, sans-serif', TEXT = '"Funnel Sans", system-ui, sans-serif', CLIP = '"TikTok Sans", system-ui, sans-serif';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => 1 - (1 - clamp(t)) ** 4;                  // arrives fast, settles slowly
export const glide = t => { t = clamp(t); return t * t * (3 - 2 * t); }; // starts and stops gently
export const part = (t, from, to) => clamp((t - from) / (to - from));

export function box(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } }
export function wrap(g, text, max) {
  const out = []; let line = '';
  for (const w of text.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && g.measureText(next).width > max) { out.push(line); line = w; } else line = next; }
  return [...out, line];
}

// Draws the first `t` of a line, with a dark edge so it reads on any ground.
export function stroke(g, pts, color, w, t = 1, dash = null) {
  if (t <= 0) return;
  const len = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y)); let left = len.reduce((a, b) => a + b, 0) * t;
  const cut = [pts[0]];
  for (let i = 0; i < len.length && left > 0; i++) { const k = Math.min(1, left / (len[i] || 1)); cut.push({ x: mix(pts[i].x, pts[i + 1].x, k), y: mix(pts[i].y, pts[i + 1].y, k) }); left -= len[i]; }
  g.save(); g.lineCap = g.lineJoin = 'round';
  const run = (c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); cut.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke(); };
  if (dash) { g.setLineDash(dash.map(d => d * w)); run(color, w); } else { run('rgb(0 0 0 / .6)', w * 1.8); run(color, w); }
  g.restore();
}

// A curved arrow from the label to the body part.
export function arrow(g, a, b, w, t, color = '#fff') {
  if (t <= 0) return;
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), bend = 0.2 * (dx < 0 ? -1 : 1), c = { x: (a.x + b.x) / 2 + dy * bend, y: (a.y + b.y) / 2 - dx * bend };
  const at = k => ({ x: (1 - k) ** 2 * a.x + 2 * k * (1 - k) * c.x + k * k * b.x, y: (1 - k) ** 2 * a.y + 2 * k * (1 - k) * c.y + k * k * b.y });
  const pts = Array.from({ length: 25 }, (_, i) => at(i / 24 * t)), tip = pts[24], back = at(Math.max(0, t - 0.12)), dir = Math.atan2(tip.y - back.y, tip.x - back.x), s = Math.min(w * 4, len * 0.4);
  const head = [-0.55, 0.55].map(q => ({ x: tip.x - Math.cos(dir + q) * s, y: tip.y - Math.sin(dir + q) * s }));
  g.save(); g.lineCap = g.lineJoin = 'round';
  for (const [col, lw] of [['rgb(0 0 0 / .6)', w * 1.9], [color, w]]) {
    g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
    g.moveTo(head[0].x, head[0].y); g.lineTo(tip.x, tip.y); g.lineTo(head[1].x, head[1].y); g.stroke();
  }
  g.restore();
}

// Works out a label's size and lines first, so it can be placed before it is drawn.
// `u` is the unit everything scales from: the size of the title.
export function measureLabel(g, { title, text }, u, maxW, font = TEXT) {
  const chip = u * 3.1, room = maxW - chip - u * 1.1;
  g.font = `700 ${u}px ${font}`; const tw = g.measureText(title).width;
  g.font = `500 ${u * 0.82}px ${font}`; const lines = wrap(g, text, room), w = Math.max(tw, ...lines.map(l => g.measureText(l).width)) + chip + u * 1.1;
  return { w, h: u * (1.95 + lines.length * 1.1), chip, lines, font };
}
export function label(g, info, m, x, y, u, t) {
  if (t <= 0) return;
  g.save(); g.globalAlpha *= clamp(t * 2);
  const k = mix(0.9, 1, ease(t)); g.translate(x + m.w / 2, y + m.h / 2); g.scale(k, k); g.translate(-m.w / 2, -m.h / 2);
  g.shadowColor = 'rgb(0 0 0 / .5)'; g.shadowBlur = u * 0.9; g.shadowOffsetY = u * 0.3; box(g, 0, 0, m.w, m.h, u * 0.7, 'rgb(12 12 14 / .93)'); g.shadowColor = 'transparent';
  g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillStyle = tint(info.score); g.font = `800 ${u * 1.5}px ${m.font}`; g.fillText(info.score.toFixed(1), m.chip / 2, m.h / 2 + u * 0.53);
  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `700 ${u}px ${m.font}`; g.fillText(info.title, m.chip, u * 1.42);
  g.fillStyle = '#d2d2d7'; g.font = `500 ${u * 0.82}px ${m.font}`; m.lines.forEach((l, i) => g.fillText(l, m.chip, u * (2.55 + i * 1.1)));
  g.restore();
}

// Both feet seen from straight above, on a round plate as wide as `size`. The walk always goes up, whatever way it goes in the video.
// `feet` is { L, R }: { v: degrees outward, color, on: whether this is the foot being explained }.
const SOLE = [[0, -0.27], [0.10, -0.24], [0.125, -0.12], [0.10, 0.06], [0.13, 0.26], [0.165, 0.45], [0.13, 0.62], [0.04, 0.71], [-0.05, 0.70], [-0.12, 0.58], [-0.135, 0.40], [-0.105, 0.20], [-0.09, 0.04], [-0.115, -0.12], [-0.10, -0.24]];
export function fromAbove(g, feet, x, y, size, t) {
  if (t <= 0) return;
  const r = size / 2, k = size * 0.44; g.save(); g.globalAlpha *= clamp(t * 1.6); g.translate(x + r, y + r);
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = 'rgb(10 10 12 / .86)'; g.fill(); g.lineWidth = size / 110; g.strokeStyle = 'rgb(255 255 255 / .22)'; g.stroke();
  for (const f of ['L', 'R']) {
    const q = feet[f]; if (!q) continue; const s = f === 'R' ? 1 : -1, a = (s * q.v * ease(t)) * Math.PI / 180;
    g.save(); g.translate(s * size * 0.17, size * 0.12);
    g.setLineDash([size / 60, size / 45]); g.lineCap = 'round'; g.lineWidth = size / 90; g.strokeStyle = 'rgb(255 255 255 / .85)'; g.beginPath(); g.moveTo(0, k * 0.27); g.lineTo(0, -k * 0.98); g.stroke(); g.setLineDash([]);
    g.rotate(a); g.scale(s, 1); g.beginPath(); // the outer edge of the sole is on the right for a right foot
    SOLE.forEach(([u, v], i) => { const [nu, nv] = SOLE[(i + 1) % SOLE.length], mx = (u + nu) / 2 * k, my = -(v + nv) / 2 * k; i ? g.quadraticCurveTo(u * k, -v * k, mx, my) : g.moveTo(mx, my); });
    const [u, v] = SOLE[0], [nu, nv] = SOLE[1]; g.quadraticCurveTo(u * k, -v * k, (u + nu) / 2 * k, -(v + nv) / 2 * k);
    g.fillStyle = q.color; g.globalAlpha *= q.on ? 0.95 : 0.32; g.fill(); g.restore();
  }
  g.fillStyle = '#d2d2d7'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${size * 0.085}px ${TEXT}`; g.fillText('From above', 0, r * 0.76); g.restore();
}
