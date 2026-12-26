// Home never scrolls: it lays itself out in the space there is, and if that still isn't enough everything on it gets a little smaller, together.

/** The largest scale (1 at most, `min` at least) at which it fits. `fits` tries one; the last one tried is always the answer. */
export function largestFit(fits: (scale: number) => boolean, min = 0.5, tries = 6): number {
  if (fits(1)) return 1;
  let lo = min, hi = 1, last = 1;
  for (let i = 0; i < tries; i++) { const mid = (lo + hi) / 2; last = mid; if (fits(mid)) lo = mid; else hi = mid; }
  if (last !== lo) fits(lo);
  return lo;
}

/** The biggest floor of this shape (width / depth) that fits in a box. */
export function contain(w: number, h: number, ratio: number): { w: number; h: number } {
  if (w <= 0 || h <= 0 || ratio <= 0) return { w: 0, h: 0 };
  return w / h > ratio ? { w: h * ratio, h } : { w, h: w / ratio };
}
