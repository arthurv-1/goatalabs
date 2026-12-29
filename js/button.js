// Finds a play button that shows up halfway up the video for a moment. Everything else in a scene moves, gets hidden bit by
// bit or stays for good. Only something laid on top keeps perfectly still, is the same above and below its middle, and then
// goes away at once.
const SIDE = 60, SHARE = 0.32, STRONG = 40, INNER = 11, OUTER = 14, ASIDE = 15, MIRROR = 0.75; // cells, and the part of the video they cover

export function watchButton(video) {
  const W = video.videoWidth, H = video.videoHeight, size = SHARE * Math.min(W, H), unit = size / SIDE, X = (W - size) / 2, Y = (H - size) / 2;
  const g = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true }), looks = [], half = (SIDE - 1) / 2, col = i => i % SIDE - half, row = i => Math.floor(i / SIDE) - half;
  const same = (a, b) => { const d = Math.abs(a - b); return a && b && (d < 2 || d > 14); };
  return {
    // Takes a look at the picture the video shows right now, which is number `at`. It keeps which way every sharp edge faces.
    look(at) {
      g.drawImage(video, X, Y, size, size, 0, 0, SIDE, SIDE); const { data: d } = g.getImageData(0, 0, SIDE, SIDE), way = new Uint8Array(SIDE * SIDE), lum = i => 0.3 * d[4 * i] + 0.6 * d[4 * i + 1] + 0.1 * d[4 * i + 2];
      for (let y = 1; y < SIDE - 1; y++) for (let x = 1; x < SIDE - 1; x++) { const i = y * SIDE + x, a = lum(i + 1) - lum(i - 1), b = lum(i + SIDE) - lum(i - SIDE); if (Math.hypot(a, b) > STRONG) way[i] = 1 + Math.round((Math.atan2(b, a) + Math.PI) / (Math.PI / 8)) % 16; }
      looks.push({ at, way });
    },
    // -> [{ x, y, r, b, from, to }] in video pixels and picture numbers
    find(fps) {
      looks.sort((a, b) => a.at - b.at); const n = looks.length; let best = null;
      for (let s = 0; s < n; s++) {
        const first = looks[s].way; let on = []; for (let i = 0; i < first.length; i++) if (first[i]) on.push(i);
        for (let e = s + 1; e < n; e++) {
          const now = looks[e].way; on = on.filter(i => same(first[i], now[i])); if (on.length < 24) break; const long = (looks[e].at - looks[s].at) / fps; if (long > 3) break; if (e - s < 3 || long < 0.25) continue;
          // The edges that kept still from look s to look e, and that hardly ever show outside of it.
          const rest = looks.filter((_, k) => k < s - 3 || k > e + 3); if (rest.length < 4) continue;
          const brief = on.filter(i => { let m = 0; for (const l of rest) if (same(first[i], l.way[i])) m++; return m <= 0.25 * rest.length; }); if (brief.length < 24) continue;
          for (let c = -ASIDE; c <= ASIDE; c++) {
            const mid = new Set(); let round = 0, wide = 0, tall = 0; for (const i of brief) { const r = Math.hypot(col(i) - c, row(i)); if (r <= INNER) { mid.add(i); wide = Math.max(wide, Math.abs(col(i) - c)); tall = Math.max(tall, Math.abs(row(i))); } else if (r > OUTER) round++; }
            const m = mid.size, v = (m - round) * (e - s + 1); if (m < 24 || round > 0.5 * m || best && v <= best.v) continue;
            const twin = [...mid].filter(i => { const k = (SIDE - 1 - Math.floor(i / SIDE)) * SIDE + i % SIDE; return [0, 1, -1, SIDE, -SIDE].some(q => mid.has(k + q)); }).length / m; if (twin < MIRROR) continue;
            best = { v, s, e, c, w: Math.max(wide, tall) };
          }
        }
      }
      if (!best) return [];
      const x = W / 2 + best.c * unit, r = Math.min(INNER + 3, 2 * best.w) * unit, fade = 0.05 * fps; // while it fades, the shoe already shows through
      return [{ x: x - r, y: H / 2 - r, r: x + r, b: H / 2 + r, from: looks[best.s].at - fade, to: looks[best.e].at + fade }];
    },
  };
}
