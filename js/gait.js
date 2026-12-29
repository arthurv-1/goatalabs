// Splits every step into its phases, counted from the moment the foot lands.

export const PHASES = [
  { id: 'land', name: 'Landing' },
  { id: 'load', name: 'Loaded' },
  { id: 'push', name: 'Push-off' },
  { id: 'flick', name: 'Heel flick' },
  { id: 'reach', name: 'Reach' },
];

export function findPhases({ landings, step }, n) {
  if (landings.length < 2) return [];
  // Extend two steps beyond each end so partly filmed steps still count.
  const other = f => f === 'L' ? 'R' : 'L', all = [...landings];
  for (let k = 0; k < 2; k++) all.unshift({ i: all[0].i - step, foot: other(all[0].foot), guess: true });
  for (let k = 0; k < 2; k++) all.push({ i: all.at(-1).i + step, foot: other(all.at(-1).foot), guess: true });
  const out = [];
  all.forEach((a, k) => {
    const opp = all[k + 1] ?? { i: a.i + step }, next = all[k + 2] ?? { i: a.i + 2 * step };
    const stride = next.i - a.i, off = opp.i + 0.1 * stride;
    const cuts = [a.i, a.i + 0.12 * stride, a.i + 0.34 * stride, off, off + 0.2 * stride, next.i];
    PHASES.forEach((p, q) => {
      const from = Math.max(0, Math.round(cuts[q])), to = Math.min(n - 1, Math.round(cuts[q + 1]) - 1);
      const full = Math.round(cuts[q + 1]) - Math.round(cuts[q]);
      if (to - from + 1 >= Math.max(2, full * 0.5)) out.push({ foot: a.foot, phase: p.id, from, to, step: k });
    });
  });
  // Number each foot's steps from 1 in the order they appear.
  for (const f of ['L', 'R']) {
    const ids = [...new Set(out.filter(s => s.foot === f).map(s => s.step))].sort((a, b) => a - b);
    out.filter(s => s.foot === f).forEach(s => { s.num = ids.indexOf(s.step) + 1; });
  }
  return out.sort((a, b) => a.from - b.from);
}
