// Hands out the exact picture that was measured, for whenever the clip stands still. A phone can need seconds to jump to a
// moment in a big video, and until then it shows an older picture, with every line on it in the wrong place.
const KEEP = 3; // the latest pictures, so tapping back and forth is instant

// `pics` reads the file of the clip, `times` says when each frame is.
export function createStills(pics, times) {
  const kept = new Map(); let queue = Promise.resolve(), newest = 0, closed = false;
  // The picture of frame `i`, or null if it can't be read. `skip`: forget about it once a newer one is asked for the same way.
  const at = (i, skip = false) => {
    if (kept.has(i)) { const got = kept.get(i); kept.delete(i); kept.set(i, got); if (skip) newest++; return Promise.resolve(got); }
    const mine = skip ? ++newest : 0;
    const job = queue.then(async () => {
      if (closed || skip && mine !== newest) return null; if (kept.has(i)) return kept.get(i);
      const got = await pics.still(times[i]); if (!got) return null;
      kept.set(i, got); if (kept.size > KEEP) kept.delete(kept.keys().next().value); return got;
    }).catch(err => { console.warn(err); return null; });
    queue = job; return job;
  };
  return { at, get able() { return !closed && pics.straight; }, close() { closed = true; kept.clear(); pics.close(); } };
}
