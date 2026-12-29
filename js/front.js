// The man on the first screen. He walks out of the light trail, changes his walk when the headline changes its word,
// and as the page scrolls the camera swings in behind him and closes in on his feet, where the example picks up.
import { getMan, camera, drawFloor } from './man.js';
import { mix, glide } from './callout.js';

const canvas = document.getElementById('front'), g = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
const CYCLE = 1.2, SWITCH = 0.9; // seconds for two steps, and for changing from one walk to the other
let man = null, paint = null, seen = true, raf = 0, last = 0, phase = 0.06, woata = 0, goal = 0, near = 0;

// Halfway between his two walks, so he changes over without a jump. Both walks land the same foot at the same time.
function pose(k) {
  const a = man.pose('goata', phase); if (!k) return a;
  const b = man.pose('woata', phase); return { m: a.m.map((v, i) => mix(v, b.m[i], k)) };
}
// How far the first screen has been scrolled away, 0 to 1.
const gone = () => Math.min(1, Math.max(0, -canvas.getBoundingClientRect().top / (canvas.clientHeight * 0.8)));

function draw() {
  const W = canvas.clientWidth, H = canvas.clientHeight; if (!man || !W) return;
  const dpr = Math.min(2, devicePixelRatio || 1, Math.sqrt(2.6e6 / (W * H))), w = Math.round(W * dpr), h = Math.round(H * dpr); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const z = still.matches ? 0 : near, phone = innerWidth <= 900, eye = { y: mix(2.4, 1.7, z), back: 5.2, down: mix(0.28, 0.2, z), turn: mix(-28, 0, z) }; // from this high up, his far hand never shows between his legs
  // He stands on the same floor as the trail, and the camera moves in on that spot.
  const one = camera(1, 0, 0, eye), foot = one([0, 0, 0]), tall = foot.y - one([0, 1.86, 0]).y, f = H * (phone ? 0.78 : 0.8) / tall * mix(1, 1.9, z), cam = camera(f, W * (phone ? 0.66 : 0.5) - foot.x * f, H * (phone ? 0.85 : 0.9) - foot.y * f, eye);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  drawFloor(g, cam, phase * man.info.step, 0.9, { gap: man.info.step / 4, from: -1.6, to: 3 });
  const him = paint(pose(glide(woata)), cam, W, H, dpr); if (him) g.drawImage(him, 0, 0, W, H);
}
function tick(now) {
  raf = 0; if (!seen || document.hidden || still.matches || !canvas.clientWidth) return;
  if (now - last < 12) { raf = requestAnimationFrame(tick); return; } // fast screens don't need every frame
  const dt = Math.min(0.05, (now - last) / 1000); last = now; phase += dt / CYCLE; near += (glide(gone()) - near) * Math.min(1, dt * 9);
  woata += Math.sign(goal - woata) * Math.min(Math.abs(goal - woata), dt / SWITCH); draw(); raf = requestAnimationFrame(tick);
}
const wake = () => { if (man && !raf && seen && !document.hidden && !still.matches) { last = performance.now(); raf = requestAnimationFrame(tick); } };

addEventListener('walkword', e => { goal = e.detail === 'WOATA' ? 1 : 0; });
getMan().then(m => {
  man = m; paint = m.painter(); draw(); canvas.classList.add('in'); wake();
  new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; wake(); }).observe(canvas); new ResizeObserver(() => { draw(); wake(); }).observe(canvas); document.addEventListener('visibilitychange', wake);
}).catch(() => { canvas.hidden = true; });
