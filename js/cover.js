// Finds what is stuck on top of a video: captions, buttons and black bars. While the camera moves, everything in the scene
// moves with it, so an edge that never moves isn't part of the scene. A foot behind a caption can't be measured.
const LONG = 256, STRONG = 60, STEADY = 42; // pixels along the longer side, and how sharp an edge is

export function watchCover(video) {
  const W = video.videoWidth, H = video.videoHeight, k = LONG / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), n = w * h;
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }), weakest = new Float32Array(n).fill(Infinity), way = new Float32Array(6 * n), sum = new Float32Array(n), bright = new Uint8Array(n); let seen = 0, usual = 0;
  return {
    // Takes one more look at the picture the video shows right now.
    look() {
      g.drawImage(video, 0, 0, w, h); const { data: d } = g.getImageData(0, 0, w, h); seen++;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, q = 4 * i; bright[i] = Math.max(bright[i], d[q], d[q + 1], d[q + 2]);
        if (x < 1 || y < 1 || x > w - 2 || y > h - 2) { weakest[i] = 0; continue; }
        let e = 0, m = 0; for (let c = 0; c < 3; c++) { const a = d[q + 4 + c] - d[q - 4 + c], b = d[q + 4 * w + c] - d[q - 4 * w + c]; e = Math.max(e, Math.abs(a) + Math.abs(b)); m += a * a + b * b; way[6 * i + c] += a; way[6 * i + 3 + c] += b; } sum[i] += Math.sqrt(m);
        if (e < weakest[i]) weakest[i] = e; if (e > STRONG) usual++;
      }
    },
    // -> { view: the part of the video inside the black bars, boxes: what lies on top of it }, in video pixels
    find() {
      const lit = (a, b, at) => { let m = 0; for (let j = a; j < b; j++) if (bright[at(j)] > 24) m++; return m > 0.02 * (b - a); };
      let l = 0, r = w - 1, t = 0, b = h - 1; while (l < r && !lit(0, h, y => y * w + l)) l++; while (r > l && !lit(0, h, y => y * w + r)) r--; while (t < b && !lit(0, w, x => t * w + x)) t++; while (b > t && !lit(0, w, x => b * w + x)) b--;
      const px = W / w, py = H / h, view = { x: l ? (l + 1) * px : 0, y: t ? (t + 1) * py : 0, r: r < w - 1 ? r * px : W, b: b < h - 1 ? b * py : H }, still = [];
      for (let y = t + 3; y < b - 2; y++) for (let x = l + 3; x < r - 2; x++) { const i = y * w + x; if (weakest[i] > STEADY && Math.hypot(...way.subarray(6 * i, 6 * i + 6)) > 0.93 * sum[i]) still.push(i); } // always sharp, and always facing the same way
      // Too few looks, or a camera on a stand: then the whole scene keeps still, and nothing can be told apart.
      if (seen < 8 || still.length > 0.3 * usual / seen) return { view, boxes: [] };
      const left = new Set(still), boxes = [];
      for (const s of still) {
        if (!left.delete(s)) continue; const todo = [s]; let m = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
        while (todo.length) { const i = todo.pop(), x = i % w, y = (i - x) / w; m++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const j = i + dy * w + dx; if (left.delete(j)) todo.push(j); } }
        if (m > 14) boxes.push({ x: (x0 - 0.5) * px, y: (y0 - 0.5) * py, r: (x1 + 1.5) * px, b: (y1 + 1.5) * py });
      }
      return { view, boxes };
    },
  };
}
// Some things only stay on top for a while. This leaves out the ones that aren't there in picture number `at`.
export const during = (cover, at) => cover.boxes.some(q => at < q.from || at > q.to) ? { ...cover, boxes: cover.boxes.filter(q => !(at < q.from || at > q.to)) } : cover;
export const covered = ({ boxes }, x, y, by = 0) => boxes.some(q => x > q.x - by && x < q.r + by && y > q.y - by && y < q.b + by);
// Can this point be seen at all? `by` keeps it away from the bottom edge and from anything on top.
export const shows = (cover, { x, y }, by = 0) => x > cover.view.x && x < cover.view.r && y > cover.view.y && y < cover.view.b - by && !covered(cover, x, y, by / 2);
