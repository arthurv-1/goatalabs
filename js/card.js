// Draws the result as one picture to keep or share. It is made on this device and saved as a file.
import { TRAITS, traitScore } from './score.js';
import { LABEL, RIVAL, SITE, SIDE, PHASE, say, both, lower, out, versus } from './words.js';
import { S } from './state.js';
import { NOTE, result } from './report.js';
import { tint, drawBar, place } from './spectrum.js';
import { example } from './guides.js';
import { SIGN, TEXT, box, wrap } from './callout.js';

const W = 1080, PAD = 64, PIC = 464;

export async function saveCard(shotFor) {
  await Promise.all([document.fonts?.load(`600 40px ${SIGN}`), document.fonts?.load(`500 40px ${TEXT}`)]);
  const { A } = S, v = result(), pics = [];
  // One telling moment per foot: the heel flick when it counts, otherwise the foot line, otherwise the knee.
  for (const f of ['L', 'R']) { const s = ['flick', 'foot', 'knee'].map(t => A.sides[t + f]).find(x => x.readings.length && Number.isFinite(x.score)); if (s) { const r = example(s); pics.push({ r, img: await shotFor(r, PIC) }); } }
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = `400 26px ${TEXT}`; const small = wrap(g, NOTE, W - 2 * PAD), rows = TRAITS.map(t => ({ t, score: traitScore(A.sides, t) })).filter(x => Number.isFinite(x.score));
  const top = Number.isFinite(v.score) ? 556 : 300, picH = pics.length ? PIC + 120 : 0; c.width = W; c.height = top + picH + rows.length * 164 + 150 + small.length * 38 + PAD;
  const text = (s, x, y, px, weight, color, font = SIGN, right = false) => { g.font = `${weight} ${px}px ${font}`; g.letterSpacing = font === SIGN ? `${-0.04 * px}px` : '0px'; g.fillStyle = color; g.textAlign = right ? 'right' : 'left'; g.fillText(s, x, y); const w = g.measureText(s).width; g.textAlign = 'left'; g.letterSpacing = '0px'; return w; };
  g.fillStyle = '#050506'; g.fillRect(0, 0, W, c.height);
  const n = text('goata', PAD, 96, 42, 500, '#fff'); text('LABS', PAD + n, 96, 42, 700, '#fff');
  if (Number.isFinite(v.score)) { const w = text(out(v.score), PAD - 8, 336, 260, 600, tint(v.score)); text('out of 10', PAD + w + 18, 336, 44, 500, '#a3a3ab'); }
  text(LABEL[v.id], PAD, Number.isFinite(v.score) ? 436 : 236, 76, 600, '#fff');
  if (Number.isFinite(v.score)) { const w = text(`${versus(v.score)}.`, PAD, 502, 36, 600, '#fff', TEXT); text(`His clip scored ${out(RIVAL.score)}.`, PAD + w + 12, 502, 36, 400, '#a3a3ab', TEXT); }
  let y = top;
  pics.forEach(({ r, img }, k) => {
    const x = PAD + k * (PIC + 24); g.save(); box(g, x, y, PIC, PIC, 28); g.clip(); g.drawImage(img, x, y, PIC, PIC); g.restore();
    const w = text(`${SIDE[r.foot]} ${r.trait === 'knee' ? 'knee' : lower(PHASE[r.phase])}`, x, y + PIC + 48, 32, 600, '#fff', TEXT); text(out(r.score), x + w + 14, y + PIC + 48, 32, 700, tint(r.score), TEXT);
  });
  y += picH;
  for (const { t, score } of rows) {
    const said = (t.both ? ['B'] : ['L', 'R']).map(f => A.sides[t.id + f]).filter(s => !s.reason), words = t.both ? say(t.id, said[0].v) : both(t.id, said);
    const w = text(t.name, PAD, y + 36, 34, 600, '#fff', TEXT); text(words, PAD + w + 20, y + 36, 27, 400, '#a3a3ab', TEXT); text(out(score), W - PAD, y + 40, 48, 600, tint(score), SIGN, true);
    drawBar(g, PAD, y + 98, W - 2 * PAD, 14, said.map(s => ({ at: place(s.score), name: t.both ? '' : s.foot })), { font: TEXT }); y += 164;
  }
  y += 54; { const w = text('Score your own walk', PAD, y, 40, 600, '#fff'); text(SITE, PAD + w + 20, y, 34, 500, '#d2d2d7', TEXT); }
  y += 76; for (const l of small) { text(l, PAD, y, 26, 400, '#a3a3ab', TEXT); y += 38; }

  const blob = await new Promise(done => c.toBlob(done, 'image/png'));
  return saveFile(new File([blob], 'goatalabs-result.png', { type: 'image/png' }));
}

// An iPhone puts downloads in Files, where nobody looks. Its share sheet can save to Photos or send the file on.
export const hasSheet = file => /^Apple/.test(navigator.vendor) && matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] });
// Says whether it was saved. Closing the sheet, or tapping again while it is still opening, saves nothing.
export async function saveFile(file) {
  if (hasSheet(file)) {
    try { await navigator.share({ files: [file] }); return true; } catch (err) { if (['AbortError', 'InvalidStateError'].includes(err.name)) return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
