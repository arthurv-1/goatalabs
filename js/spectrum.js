// The two uses of colour on the site.
// A number or a line is coloured by how good its score is: soft red near 1, soft green near 10.
// A bar runs from 1 on the left to 10 on the right, and its colour says how unusual a score is: aquamarine in the
// middle, fading out through soft red at both ends. So a mark in the red on the right is rare and very good.
const RATING = [[1, '#ff6b66'], [3, '#ff8b76'], [5.5, '#f8da8e'], [10, '#6fdf98']], RARE = [[0, '#fb8780'], [0.26, '#fa9b8f'], [0.62, '#f3e0bd'], [1, '#84ecd4']];

// Colours are blended in OKLab so the steps between them look even and never go muddy.
const lin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4, gam = c => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
const lab = hex => {
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const rgb = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(c => Math.round(255 * Math.min(1, Math.max(0, gam(c)))));
};
const ramp = stops => {
  const labs = stops.map(([at, hex]) => [at, lab(hex)]);
  return at => { const s = Math.min(stops.at(-1)[0], Math.max(stops[0][0], at)), i = Math.max(1, labs.findIndex(([v]) => s <= v)), [a, x] = labs[i - 1], [b, y] = labs[i], k = (s - a) / (b - a); return rgb(x.map((v, n) => v + (y[n] - v) * k)).join(' '); };
};
const rating = ramp(RATING), rare = ramp(RARE);
const NONE = '#8e8e96';
export const tint = score => Number.isFinite(score) ? `rgb(${rating(score)})` : NONE;
// On the video a line is simply one or the other: green on the GOATA side of the middle, red on the WOATA side.
export const verdictColor = score => !Number.isFinite(score) ? 'rgb(255 255 255 / .75)' : score >= 5.5 ? '#3fe07f' : '#ff4b42';
// The bar's colour at 0 (left end) to 1 (right end).
const FADE = 0.15, shade = at => { const near = 1 - Math.abs(at * 2 - 1), a = Math.min(1, near / 2 / FADE); return `rgb(${rare(near)} / ${(a * a * (3 - 2 * a)).toFixed(3)})`; };
const STEPS = Array.from({ length: 33 }, (_, i) => i / 32);
document.documentElement.style.setProperty('--scale', `linear-gradient(90deg, ${STEPS.map(shade).join(', ')})`);

const ENDS = ['1 WOATA', 'GOATA 10'];
export const place = score => (score - 1) / 9; // where a score sits on a bar

// The bar on the page. `marks` is a list of { at, name }: L and R for feet, nothing for the whole body.
export function bar(marks = [], ends = ENDS) {
  const e = document.createElement('span'); e.className = 'spec'; e.setAttribute('aria-hidden', 'true');
  if (ends) { const n = document.createElement('span'); n.className = 'ends'; n.append(...ends.map(t => Object.assign(document.createElement('span'), { textContent: t }))); e.append(n); }
  setBar(e, marks); return e;
}
export function setBar(e, marks) {
  const old = [...e.querySelectorAll('.mk')];
  marks.forEach((m, i) => {
    const k = old[i] ?? document.createElement('i'), fresh = !old[i]; k.className = `mk mk-${m.name || 'B'}`; k.textContent = m.name ?? '';
    if (fresh) { k.style.setProperty('--at', 0.5); e.append(k); k.getBoundingClientRect(); }
    k.style.setProperty('--at', m.at);
  });
  old.slice(marks.length).forEach(k => k.remove()); e.classList.toggle('empty', !marks.length);
}

// The same bar drawn into the breakdown video and the saved picture.
export function drawBar(g, x, y, w, h, marks, { t = 1, font = 'sans-serif' } = {}) {
  const paint = g.createLinearGradient(x, 0, x + w, 0); for (const i of STEPS) paint.addColorStop(i, shade(i));
  g.save(); g.globalAlpha *= marks.length ? 1 : 0.22; g.fillStyle = paint; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill(); g.restore();
  for (const m of marks) {
    const at = x + Math.min(1, Math.max(0, 0.5 + (m.at - 0.5) * t)) * w, a = h * 0.42, b = h * 1.1, up = m.name !== 'R', down = m.name !== 'L';
    g.save(); g.beginPath(); g.roundRect(at - a, y - (up ? b : a), a * 2, h + (up ? b : a) + (down ? b : a), a); g.lineWidth = h * 0.56; g.strokeStyle = '#0a0a0c'; g.stroke(); g.fillStyle = '#fff'; g.fill();
    if (m.name) { g.font = `600 ${h * 1.7}px ${font}`; g.textAlign = 'center'; g.fillText(m.name, at, m.name === 'L' ? y - b - h * 0.7 : y + h + b + h * 1.9); } g.restore();
  }
}
