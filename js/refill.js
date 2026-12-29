// People often tip the phone down to the feet, so the head and shoulders leave the picture. The body tracker needs
// them to find anyone at all, and guesses wildly without them. So this follows the hips from the last moment the whole
// body was in view, puts that upper body back above the picture, and lets the tracker look again. The legs and feet
// it then reads are the real ones.
import { median } from './legs.js';

const LEG = 72;                 // the hips are followed in a small copy of the video where a leg is this many pixels
const PATCH = { x: 0.3, up: 0.34, down: 0.2 }; // the piece around the hips that is followed, in leg lengths
const REACH = 13;               // how far that piece may move between two frames, in small pixels
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Where the hips are and how long the legs look, or nothing when the points can't be a standing person.
function body(pts) {
  if (!pts) return null;
  const sh = mid(pts[11], pts[12]), hip = mid(pts[23], pts[24]), knee = mid(pts[25], pts[26]), foot = mid(pts[27], pts[28]), leg = foot.y - hip.y;
  if (!(leg > 0) || Math.abs(foot.x - hip.x) > 0.5 * leg || knee.y - hip.y < 0.2 * leg || foot.y - knee.y < 0.2 * leg) return null;
  if (hip.y - sh.y < 0.3 * leg || hip.y - sh.y > 1.1 * leg || Math.abs(hip.x - sh.x) > 0.45 * leg) return null;
  return { hip, leg, top: sh.y - 0.42 * leg };
}

// `look(draw, height)` tracks one drawn picture and gives back everyone found in it.
export async function refill(video, frames, seek, look, onEach, stop) {
  const n = frames.length, W = video.videoWidth, H = video.videoHeight, all = frames.map(f => body(f.pts)), usual = median(all.filter(Boolean).map(b => b.leg));
  if (!Number.isFinite(usual)) return 0;
  // A good frame agrees with its neighbours about size and place.
  const good = all.map((b, i) => {
    if (!b || b.leg < 0.55 * usual || b.leg > 1.8 * usual) return null;
    const near = all.slice(Math.max(0, i - 3), i + 4).filter(Boolean);
    return near.length >= 4 && Math.abs(b.leg - median(near.map(q => q.leg))) < 0.2 * b.leg && Math.hypot(b.hip.x - median(near.map(q => q.hip.x)), b.hip.y - median(near.map(q => q.hip.y))) < 0.25 * b.leg ? b : null;
  });
  // A lucky hit or two in the middle of a mess isn't trusted.
  for (let i = 0; i < n;) { let j = i; while (j < n && !!good[j] === !!good[i]) j++; if (good[i] && j - i < 6) good.fill(null, i, j); i = j; }
  // Stretches where the tracker lost the person right after or before the top of the head reached the edge.
  const gaps = []; good.forEach((b, i) => { if (b) return; const g = gaps.at(-1); if (g && g.to >= i - 3) g.to = i; else gaps.push({ from: i, to: i }); });
  const whole = b => b && b.top > -0.08 * b.leg;
  const lost = gaps.filter(g => g.to - g.from >= 3 && [good[g.from - 1], good[g.to + 1]].some(b => b && b.top < 0.45 * b.leg));
  if (!lost.length) return 0;

  const k = LEG / usual, w = Math.round(W * k), h = Math.round(H * k), small = new OffscreenCanvas(w, h), sg = small.getContext('2d', { willReadFrequently: true }), room = Math.round(0.75 * H); sg.imageSmoothingQuality = 'high';
  const shot = async i => { stop(); await seek(video, frames[i].t); sg.drawImage(video, 0, 0, w, h); return sg.getImageData(0, 0, w, h).data; };
  const full = new OffscreenCanvas(W, H), fg = full.getContext('2d');
  let done = 0; const jobs = [];
  for (const g of lost) {
    // Follow the hips from both ends of the gap, and use whichever end is nearer.
    for (const dir of [1, -1]) {
      const edge = dir > 0 ? g.from - 1 : g.to + 1; let a = edge; while (good[a] && !whole(good[a]) && Math.abs(a - edge) < 40) a -= dir;
      if (!whole(good[a])) continue;
      jobs.push({ g, dir, a });
    }
  }
  const total = jobs.reduce((s, { g }) => s + g.to - g.from + 1, 0), found = new Map();
  for (const { g, dir, a } of jobs) {
    const b0 = good[a], old = await shot(a), rx = Math.round(PATCH.x * LEG), up = Math.round(PATCH.up * LEG), dn = Math.round(PATCH.down * LEG), tw = 2 * rx + 1, th = up + dn + 1;
    fg.drawImage(video, 0, 0, W, H); const keep = await createImageBitmap(full);
    const cut = (d, cx, cy) => { const t = new Float32Array(tw * th * 3).fill(NaN); for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const X = cx - rx + x, Y = cy - up + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; for (let c = 0; c < 3; c++) t[(y * tw + x) * 3 + c] = d[(Y * w + X) * 4 + c]; } return t; };
    // How alike two pieces are, from -1 to 1, on the part that is inside the picture.
    const alike = (t, d, cx, cy) => {
      let m = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (let y = Math.max(0, up - cy); y < th; y += 2) for (let x = 0; x < tw; x += 2) { const X = cx - rx + x, Y = cy - up + y; if (X < 0 || X >= w || Y >= h) continue; for (let c = 0; c < 3; c++) { const p = t[(y * tw + x) * 3 + c]; if (p !== p) continue; const q = d[(Y * w + X) * 4 + c]; m++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; } }
      return m < tw * th * 0.75 * 0.22 ? -1 : (ab - sa * sb / m) / Math.sqrt(Math.max(1e-6, (aa - sa * sa / m) * (bb - sb * sb / m)));
    };
    let at = { x: Math.round(b0.hip.x * k), y: Math.round(b0.hip.y * k) }, v = { x: 0, y: 0 }, first = cut(old, at.x, at.y), last = first, leg = b0.leg;
    const end = dir > 0 ? g.to : g.from;
    for (let i = a + dir; dir > 0 ? i <= end : i >= end; i += dir) {
      const d = await shot(i); let best = { s: -2 };
      if (good[i]) best = { s: 1, x: Math.round(good[i].hip.x * k), y: Math.round(good[i].hip.y * k) };
      else for (let y = -REACH; y <= REACH; y++) for (let x = -REACH; x <= REACH; x++) {
        const cx = at.x + Math.round(v.x) + x, cy = at.y + Math.round(v.y) + y, s = 0.6 * alike(last, d, cx, cy) + 0.4 * alike(first, d, cx, cy) - 0.0006 * (x * x + y * y);
        if (s > best.s) best = { s, x: cx, y: cy };
      }
      if (i >= g.from && i <= g.to) onEach(++done / total);
      if (best.s < 0.35) break;                 // the hips are out of sight, so nothing can be lined up any more
      v = { x: 0.5 * (best.x - at.x) + 0.5 * v.x, y: 0.5 * (best.y - at.y) + 0.5 * v.y }; at = { x: best.x, y: best.y }; last = cut(d, at.x, at.y);
      if (good[i]) { leg = good[i].leg; continue; }
      const dx = at.x / k - b0.hip.x, dy = at.y / k - b0.hip.y;
      const people = look(g2 => { g2.fillStyle = '#777'; g2.fillRect(0, 0, W, H + room); g2.drawImage(keep, dx, dy + room); g2.drawImage(video, 0, room, W, H); }, H + room)
        .map(({ pts, w }) => ({ pts: pts.map(p => ({ ...p, y: p.y - room })), w })).map(p => ({ ...p, b: body(p.pts) })).filter(q => q.b && Math.hypot(q.b.hip.x - at.x / k, q.b.hip.y - at.y / k) < 0.3 * leg && q.b.leg > 0.7 * leg && q.b.leg < 1.45 * leg);
      if (!people.length) continue;
      const p = people[0], far = Math.abs(i - a), was = found.get(i);
      // The hips follow the pasted body, so left and right can't have changed places since it was seen.
      if (Math.sign(p.pts[24].x - p.pts[23].x) !== Math.sign(frames[a].pts[24].x - frames[a].pts[23].x)) for (const X of [p.pts, p.w]) for (let q = 11; q < 33; q += 2) [X[q], X[q + 1]] = [X[q + 1], X[q]];
      p.pts[11].v = p.pts[12].v = 0; // the shoulders are from another moment, so nothing may be measured on them
      if (!was || far < was.far) found.set(i, { pts: p.pts, w: p.w, far, s: best.s });
    }
    keep.close();
  }
  // Whatever is still unclear is left out, never guessed.
  for (const g of lost) for (let i = g.from; i <= g.to; i++) if (!good[i]) { const q = found.get(i); frames[i].pts = q?.pts ?? null; frames[i].w = q?.w ?? null; frames[i].refilled = !!q; }
  return found.size;
}
