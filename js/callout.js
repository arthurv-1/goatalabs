// Small drawing helpers shared by the example, the player, the breakdown video and the saved picture: thin lines that draw
// themselves, the area between them, and plain captions.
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

// Text on the video looks like a caption: plain white letters with a soft shadow, no box.
export function words(g, text, x, y, px, weight, color = '#fff') {
  // Small text is drawn from the font's caption size and scaled down: at its own size it would be spaced for reading.
  const s = Math.min(1, px / 34); g.save(); g.translate(x, y); g.scale(s, s); g.font = `${weight} ${px / s}px ${FONT}`; g.textBaseline = 'alphabetic'; g.shadowColor = 'rgb(0 0 0 / .7)'; g.shadowBlur = px * 0.35; g.shadowOffsetY = px * 0.04; g.fillStyle = color; g.fillText(text, 0, 0); g.restore();
}
// The size of the angle, at the open end of the area. Where that is out of `room`, it goes beside the line instead.
export function degrees(g, m, on, text, px, t, room, stay) {
  if (t < 0.6 || !m.tag || !text) return;
  const [a, b] = [m.line[0], m.line.at(-1)].map(on), out = on(m.ref.at(-1)), d = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d, away = (out.x - a.x) * nx + (out.y - a.y) * ny > 0 ? -1 : 1;
  const beside = k => ({ x: mix(a.x, b.x, k) + nx * away * px * 1.5, y: mix(a.y, b.y, k) + ny * away * px * 1.1 }), half = px * 1.1, fits = p => p.x > room.x + half && p.x < room.r - half && p.y > room.y + px * 0.7 && p.y < room.b - px * 0.7;
  const spots = [on(m.tag), ...[0.9, 0.7, 0.5, 0.3, 0.1].map(beside)], pick = stay?.spot ?? Math.max(0, spots.findIndex(fits)), p = spots[pick]; if (stay) stay.spot = pick; // in a video it keeps to the side it started on
  g.save(); g.globalAlpha *= part(t, 0.6, 1); g.textAlign = 'center'; words(g, text, clamp(p.x, room.x + half, room.r - half), clamp(p.y, room.y + px * 0.7, room.b - px * 0.7) + px * 0.36, px, 700); g.restore();
}
// A title with its score and a short reason under it, centred. It is measured first, so it can be placed before it is drawn.
export function measureCaption(g, { title, text, score }, u, maxW) {
  g.font = `600 ${u * 0.8}px ${FONT}`; const lines = wrapEven(g, text, maxW); let w = Math.max(...lines.map(l => g.measureText(l).width));
  g.font = `700 ${u}px ${FONT}`; const head = g.measureText(title).width, gap = u * 0.35, n = g.measureText(score.toFixed(1)).width; w = Math.max(w, head + gap + n);
  return { w, h: u * (1 + lines.length * 1.05), lines, head, gap, full: head + gap + n };
}
export function caption(g, { title, score }, m, x, y, u, color, t) {
  if (t <= 0) return;
  g.save(); g.globalAlpha *= clamp(t * 1.5); g.textAlign = 'left'; const from = x - m.full / 2; words(g, title, from, y + u * 0.82, u, 700); words(g, score.toFixed(1), from + m.head + m.gap, y + u * 0.82, u, 700, color);
  g.textAlign = 'center'; m.lines.forEach((l, i) => words(g, l, x, y + u * (1.85 + i * 1.05), u * 0.8, 600)); g.restore();
}
