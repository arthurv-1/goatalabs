// Small drawing helpers shared by the example, the player, the breakdown video and the saved picture: thin lines that draw
// themselves, the area between them, and plain captions placed right next to them.
export const FONT = '"TikTok Sans", system-ui, sans-serif'; // the one font of the whole site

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
// The same number of lines, but about equally long, so no single word is left alone on the last one.
export function wrapEven(g, text, max) { const n = wrap(g, text, max).length; let w = max; while (w > max * 0.4 && wrap(g, text, w * 0.96).length === n) w *= 0.96; return wrap(g, text, w); }

// Draws the first `t` of a thin line, with a soft shadow so it reads on any ground. A line on the floor gets thinner as it
// runs away from the camera: `k` is how much smaller things look at each of its points.
export function stroke(g, pts, color, w, t = 1, dash = null) {
  if (t <= 0) return;
  const len = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y)); let left = len.reduce((a, b) => a + b, 0) * t;
  const cut = [pts[0]];
  for (let i = 0; i < len.length && left > 0; i++) { const k = Math.min(1, left / (len[i] || 1)); cut.push({ x: mix(pts[i].x, pts[i + 1].x, k), y: mix(pts[i].y, pts[i + 1].y, k), k: mix(pts[i].k ?? 1, pts[i + 1].k ?? 1, k) }); left -= len[i]; }
  g.save(); g.shadowColor = 'rgb(0 0 0 / .6)'; g.shadowBlur = w * 1.5; g.beginPath();
  if (cut.length === 2 && cut[0].k !== undefined && !dash) {
    const [a, b] = cut, d = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / d * w / 2, ny = (b.x - a.x) / d * w / 2;
    for (const [p, s] of [[a, 1], [b, 1], [b, -1], [a, -1]]) g.lineTo(p.x + nx * p.k * s, p.y + ny * p.k * s);
    g.fillStyle = color; g.fill();
  } else { if (dash) g.setLineDash(dash.map(d => d * w)); g.strokeStyle = color; g.lineWidth = w; g.lineJoin = 'miter'; for (const p of cut) g.lineTo(p.x, p.y); g.stroke(); }
  g.restore();
}
// Everything there is to draw for one reading: the white line, then the real one, then the area between them.
// `on` turns video coordinates into the canvas's. With a cutout of the legs, a drawing on the floor runs behind them, though
// its lines stay a little visible.
const layer = document.createElement('canvas'), lg = layer.getContext('2d');
export function marks(g, m, on, color, w, t = 1, cut = null) {
  const put = a => a.map(p => ({ ...on(p), k: p.k })), full = part(t, 0.55, 1), { width, height } = g.canvas;
  const behind = (hide, draw) => {
    if (!m.flat || !cut) return draw(g);
    if (layer.width !== width || layer.height !== height) { layer.width = width; layer.height = height; }
    lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1; lg.clearRect(0, 0, width, height); draw(lg);
    lg.globalCompositeOperation = 'destination-out'; lg.globalAlpha = hide;
    if (cut.img) { const a = on(cut), b = on({ x: cut.x + cut.size, y: cut.y + cut.size }); lg.drawImage(cut.img, a.x, a.y, b.x - a.x, b.y - a.y); }
    else { lg.lineCap = lg.lineJoin = 'round'; const o = on({ x: 0, y: 0 }).x, one = on({ x: 1, y: 0 }).x - o; for (const { line, wide } of cut.legs) { lg.lineWidth = wide * one; lg.beginPath(); for (const p of line.map(on)) lg.lineTo(p.x, p.y); lg.stroke(); } }
    g.drawImage(layer, 0, 0);
  };
  if (m.area && full > 0) behind(0.6, q => { q.save(); q.globalAlpha *= 0.42 * full; q.fillStyle = color; q.beginPath(); for (const p of put(m.area)) q.lineTo(p.x, p.y); q.fill(); q.restore(); });
  behind(0.3, q => { if (m.ref) stroke(q, put(m.ref), '#fff', w * 0.8, part(t, 0, 0.55)); stroke(q, put(m.line), color, w, part(t, 0.25, 0.8)); });
}

// Turns down the light on everything around the person. Without an outline of them, it stays light around `aim` instead.
export const DIM = 0.52;
export function dim(g, on, who, aim, much) {
  const { width, height } = g.canvas; if (much <= 0) return;
  if (!who) { const far = Math.hypot(width, height), f = g.createRadialGradient(aim.x, aim.y, far * 0.14, aim.x, aim.y, far * 0.62); f.addColorStop(0, 'rgb(5 5 6 / 0)'); f.addColorStop(1, `rgb(5 5 6 / ${much})`); g.fillStyle = f; g.fillRect(0, 0, width, height); return; }
  if (layer.width !== width || layer.height !== height) { layer.width = width; layer.height = height; }
  lg.globalCompositeOperation = 'copy'; lg.globalAlpha = 1; lg.fillStyle = `rgb(5 5 6 / ${much})`; lg.fillRect(0, 0, width, height); lg.globalCompositeOperation = 'destination-out'; lg.imageSmoothingQuality = 'high';
  const a = on(who), b = on({ x: who.x + who.size, y: who.y + who.size }); lg.drawImage(who.img, a.x, a.y, b.x - a.x, b.y - a.y); g.drawImage(layer, 0, 0);
}

// Text on the video looks like a caption: plain white letters with a soft shadow, no box.
export function words(g, text, x, y, px, weight, color = '#fff') {
  // Small text is drawn from the font's caption size and scaled down: at its own size it would be spaced for reading.
  const s = Math.min(1, px / 34); g.save(); g.translate(x, y); g.scale(s, s); g.font = `${weight} ${px / s}px ${FONT}`; g.textBaseline = 'alphabetic'; g.shadowColor = 'rgb(0 0 0 / .7)'; g.shadowBlur = px * 0.35; g.shadowOffsetY = px * 0.04; g.fillStyle = color; g.fillText(text, 0, 0); g.restore();
}
// Where the size of the angle goes: the open end of the area. Where that is out of `room`, beside the line instead.
export function degreeSpot(m, on, px, room, stay) {
  const [a, b] = [m.line[0], m.line.at(-1)].map(on), out = on(m.ref.at(-1)), d = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d, away = (out.x - a.x) * nx + (out.y - a.y) * ny > 0 ? -1 : 1;
  const beside = k => ({ x: mix(a.x, b.x, k) + nx * away * px * 1.5, y: mix(a.y, b.y, k) + ny * away * px * 1.1 }), half = px * 1.1, fits = p => p.x > room.x + half && p.x < room.r - half && p.y > room.y + px * 0.7 && p.y < room.b - px * 0.7;
  const spots = [on(m.tag), ...[0.9, 0.7, 0.5, 0.3, 0.1].map(beside)], pick = stay?.side ?? Math.max(0, spots.findIndex(fits)), p = spots[pick]; if (stay) stay.side = pick; // in a video it keeps to the side it started on
  return { x: clamp(p.x, room.x + half, room.r - half), y: clamp(p.y, room.y + px * 0.7, room.b - px * 0.7) };
}
export function degrees(g, m, on, text, px, t, room, stay) {
  if (t < 0.6 || !m.tag || !text) return;
  const p = degreeSpot(m, on, px, room, stay); g.save(); g.globalAlpha *= part(t, 0.6, 1); g.textAlign = 'center'; words(g, text, p.x, p.y + px * 0.36, px, 700); g.restore();
}

// --- The words next to a drawing ---
// Round spots along a line, to say that something is there. `w` is how much it matters to keep it visible.
export function dotsAlong(a, b, r, w) { const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / r)); return Array.from({ length: n + 1 }, (_, i) => ({ x: mix(a.x, b.x, i / n), y: mix(a.y, b.y, i / n), r, w })); }
// Finds the best place for a block of `w` by `h`: right next to the drawing `m`, off the body (`dots`) and clear of `boxes`.
// Everything is in the canvas's own coordinates. `left` says whether the words start at the drawing or end at it.
export function placeWords(w, h, room, m, on, dots, boxes, gap) {
  const ring = m.area.map(on), c = { x: ring.reduce((s, p) => s + p.x, 0) / ring.length, y: ring.reduce((s, p) => s + p.y, 0) / ring.length }, ink = [], aim = on(m.aim), unit = Math.min(room.r - room.x, room.b - room.y);
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; for (let k = 0; k < 6; k++) for (const z of [1, 0.5]) ink.push({ x: mix(c.x, mix(p.x, q.x, k / 6), z), y: mix(c.y, mix(p.y, q.y, k / 6), z) }); });
  const [r0, r1] = [m.ref[0], m.ref.at(-1)].map(on), white = Array.from({ length: 9 }, (_, k) => ({ x: mix(r0.x, r1.x, k / 8), y: mix(r0.y, r1.y, k / 8) }));
  const from = (p, x, y) => Math.hypot(Math.max(x - p.x, 0, p.x - x - w), Math.max(y - p.y, 0, p.y - y - h)); let best = null;
  const N = 26, spanX = Math.max(0, room.r - room.x - w), spanY = Math.max(0, room.b - room.y - h);
  for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) {
    const x = room.x + spanX * a / N, y = room.y + spanY * b / N; let near = Infinity, cost = 0;
    for (const p of ink) near = Math.min(near, from(p, x, y)); for (const p of white) if (from(p, x, y) < gap * 0.7) cost += 0.8;
    cost += near < gap ? (gap - near) / gap * 14 : (near - gap) / unit * 4; cost += Math.abs(y + h / 2 - aim.y) / unit * 1.2;
    if (best && cost >= best.cost) continue;
    for (const o of boxes) if (x < o.x + o.w && x + w > o.x && y < o.y + o.h && y + h > o.y) cost += 12;
    for (const p of dots) { const d = from(p, x, y); if (d < p.r) cost += p.w * (1 - d / p.r); }
    if (!best || cost < best.cost) best = { x, y, cost };
  }
  return { ...best, left: best.x + w / 2 > aim.x };
}
// The score, large, then what was measured, then the reason in a line or two. `u` is the size of the middle line.
export function measureCaption(g, { title, text, score }, u, maxW) {
  g.font = `600 ${u * 0.78}px ${FONT}`; const lines = wrapEven(g, text, maxW); let w = Math.max(...lines.map(l => g.measureText(l).width));
  g.font = `700 ${u}px ${FONT}`; w = Math.max(w, g.measureText(title).width); g.font = `800 ${u * 2.1}px ${FONT}`; w = Math.max(w, g.measureText(score.toFixed(1)).width);
  return { w, h: u * (2.95 + (lines.length - 1) * 0.99 + 0.62), lines };
}
export function caption(g, { title, score }, m, spot, u, color, t) {
  if (t <= 0) return;
  g.save(); g.globalAlpha *= clamp(t * 1.5); g.textAlign = spot.left ? 'left' : 'right'; const x = spot.left ? spot.x : spot.x + m.w;
  words(g, score.toFixed(1), x, spot.y + u * 1.52, u * 2.1, 800, color); words(g, title, x, spot.y + u * 2.72, u, 700); m.lines.forEach((l, i) => words(g, l, x, spot.y + u * (3.74 - 0.1 + i * 0.99), u * 0.78, 600)); g.restore();
}
