// The colours of a cover, for the music lights and the page. The same rules as Permuta's AlbumPalette (Sources/Permuta/MusicLights.swift): keep the two in step.

export type HS = { h: number; s: number };                // hue 0–360, saturation 0–100
export const SIDE = 48;

/** The bulbs render some hues off (the Tuya ones show yellow as green), so nudge them. */
const CORRECTION: [number, number, number][] = [[48, 78, -10], [79, 110, -6]];
export function correct(h: number): number {
  let out = h;
  for (const [a, b, d] of CORRECTION) if (h >= a && h <= b) out += d;
  return (out + 360) % 360;
}

/** A colour for covers with no colour in them: from the song's id, never white. */
export function fallback(seed: string): HS[] {
  let h = 5381;
  for (const b of new TextEncoder().encode(seed)) h = (Math.imul(h, 33) + b) >>> 0;
  return [{ h: h % 360, s: 100 }];
}

export function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  return [h, mx === 0 ? 0 : d / mx, mx];
}

function collect(px: ArrayLike<number>, minS: number, minV: number) {
  const weight = new Array<number>(12).fill(0), hue = new Array<number>(12).fill(0), sat = new Array<number>(12).fill(0);
  let hits = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [h, s, v] = hsv(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255);
    if (s < minS || v < minV) continue;
    const b = Math.min(11, Math.floor(h / 30)), w = s * v;
    weight[b] += w; hue[b] += h * w; sat[b] += s * w; hits++;
  }
  return { weight, hue, sat, hits };
}

/** Averages a picture down to 48 × 48, the size the rules are made for. */
export function shrink(src: ArrayLike<number>, w: number, h: number, side = SIDE): Uint8Array {
  const out = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const x0 = Math.floor(x * w / side), x1 = Math.max(x0 + 1, Math.ceil((x + 1) * w / side)), y0 = Math.floor(y * h / side), y1 = Math.max(y0 + 1, Math.ceil((y + 1) * h / side));
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y0; yy < Math.min(h, y1); yy++) for (let xx = x0; xx < Math.min(w, x1); xx++) { const i = (yy * w + xx) * 4; r += src[i]; g += src[i + 1]; b += src[i + 2]; n++; }
    const o = (y * side + x) * 4;
    if (n) { out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n); }
    out[o + 3] = 255;
  }
  return out;
}

/** Up to four clearly coloured, clearly lit shades. `px` is 48 × 48 RGBA, or null when the cover couldn't be read. */
export function colors(px: ArrayLike<number> | null, seed: string): HS[] {
  if (!px) return fallback(seed);
  const n = px.length / 4;
  let c = collect(px, 0.35, 0.35), muted = false;
  if (c.hits < n * 3 / 100) {                              // almost nothing vivid: read the soft tints instead of a few stray specks
    const loose = collect(px, 0.12, 0.3);
    if (loose.hits >= n / 50) { c = loose; muted = true; }
  }
  const total = c.weight.reduce((a, b) => a + b, 0);
  if (!(total > 4 || (muted && total > 1))) return fallback(seed);
  const picks = c.weight.map((w, i) => [w, i] as const).filter(([w]) => w > total * 0.06).sort((a, b) => b[0] - a[0]).slice(0, 4);
  if (!picks.length) return fallback(seed);
  return picks.map(([w, i]) => { const sat = c.sat[i] / w * 100; return { h: c.hue[i] / w, s: muted ? Math.max(45, Math.min(80, sat * 1.9)) : Math.max(80, Math.min(100, sat)) }; });
}

export function hex(c: HS): string {
  const s = Math.min(c.s, 100) / 100, f = (n: number) => { const k = (n + c.h / 60) % 6; return Math.round((1 - s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, "0").toUpperCase(); };
  return `#${f(5)}${f(3)}${f(1)}`;
}
