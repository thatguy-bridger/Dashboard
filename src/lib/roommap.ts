// The room map's plain logic, matching Permuta's Music → Room (RoomSoundView.swift): what stands where, where a tap or a drag puts the pin, and where the names go so they
// don't cover anything. Places are in meters from the top left corner. Tested in roommap.test.ts.
import type { RoomSound } from "./console.ts";

export type Place = { name: string; kind: string; x: number; y: number; tuned: boolean };
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** The bed, desk and chairs, plus the saved spots that aren't one of them. A spot saved at a marker (or under its name, before the marker was nudged) is a badge on it, not a second one. */
export function placesOf(r: RoomSound): Place[] {
  const out: Place[] = r.markers.map((m) => ({ name: m.name, kind: m.kind, x: m.x, y: m.y, tuned: false }));
  for (const s of r.spots) {
    const m = out.filter((p) => far(p, s) < 0.1 || (p.name === s.name && far(p, s) < 0.6)).sort((a, b) => far(a, s) - far(b, s))[0];
    if (m) m.tuned = true; else out.push({ name: s.name, kind: "other", x: s.x, y: s.y, tuned: true });
  }
  return out;
}

export const REACH = 0.16;                                                   // meters: how close a dragged pin is pulled onto a place (Permuta's number)
/** Where the pin lands: inside the walls, and on a place when it's within `reach`. */
export function landing(r: RoomSound, places: Place[], x: number, y: number, reach = REACH): { x: number; y: number; on: Place | null } {
  const q = { x: Math.max(0, Math.min(r.w, x)), y: Math.max(0, Math.min(r.d, y)) };
  const near = [...places].sort((a, b) => far(a, q) - far(b, q))[0];
  return near && far(near, q) <= reach ? { x: near.x, y: near.y, on: near } : { ...q, on: null };
}
export const standingOn = (places: Place[], p: { x: number; y: number }) => places.find((m) => far(m, p) < 0.02) ?? null;

/** Something drawn at (x, y) with radius r, and its name w wide and h high. All in one unit. `low`: the name goes above it first. */
export type Tag = { key: string; x: number; y: number; r: number; w: number; h: number; low?: boolean };
export type Spot = { x: number; y: number };                                 // the middle of the name
type Box = { l: number; t: number; r: number; b: number };
const over = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
/** A place for every name: under its icon, else above, right, left, or off to one side, wherever it covers no icon and no other name; always inside the walls. */
export function placeNames(tags: Tag[], W: number, H: number, gap = 0.4): Record<string, Spot> {
  const icons = tags.map((t) => ({ l: t.x - t.r, t: t.y - t.r, r: t.x + t.r, b: t.y + t.r })), put: Box[] = [], out: Record<string, Spot> = {};
  tags.forEach((t) => {
    const inX = (x: number) => Math.max(t.w / 2 + gap, Math.min(W - t.w / 2 - gap, x)), dy = t.r + gap + t.h / 2, dx = t.r + gap + t.w / 2;
    const under = { x: inX(t.x), y: t.y + dy }, above = { x: inX(t.x), y: t.y - dy };
    const tries: Spot[] = [...(t.low ? [above, under] : [under, above]), { x: t.x + dx, y: t.y }, { x: t.x - dx, y: t.y },
      ...[above.y, under.y].flatMap((y) => [1, -1].map((side) => ({ x: inX(t.x + (side * t.w) / 2), y })))];
    let best = tries[0], least = Infinity;
    for (const s of tries) {
      const b = { l: s.x - t.w / 2, t: s.y - t.h / 2, r: s.x + t.w / 2, b: s.y + t.h / 2 };
      const out2 = t.w * t.h - over(b, { l: 0, t: 0, r: W, b: H });
      const cost = out2 * 4 + icons.reduce((n, o) => n + 2 * over(b, o), 0) + put.reduce((n, o) => n + over(b, o), 0);
      if (cost < least - 1e-6) { least = cost; best = s; }
    }
    out[t.key] = best; put.push({ l: best.x - t.w / 2, t: best.y - t.h / 2, r: best.x + t.w / 2, b: best.y + t.h / 2 });
  });
  return out;
}

/** Where the icons are drawn: never through a wall, and a speaker standing right by a chair or the desk moves over just enough for both to be seen. Same unit as `r`. */
export function drawAt(speakers: Spot[], places: Spot[], W: number, H: number, r: { speaker: number; place: number }): { speakers: Spot[]; places: Spot[] } {
  const inside = (p: Spot, m: number): Spot => ({ x: Math.max(m, Math.min(W - m, p.x)), y: Math.max(m, Math.min(H - m, p.y)) });
  const ps = places.map((p) => inside(p, r.place + 0.3)), need = r.speaker + r.place + 0.2;
  const sp = speakers.map((s) => {
    let q = inside(s, r.speaker + 0.3);
    for (let i = 0; i < 12; i++) {
      const hit = ps.map((p) => ({ p, d: Math.hypot(q.x - p.x, q.y - p.y) })).sort((a, b) => a.d - b.d)[0];
      if (!hit || hit.d >= need) break;
      const ux = hit.d > 0.01 ? (q.x - hit.p.x) / hit.d : 1, uy = hit.d > 0.01 ? (q.y - hit.p.y) / hit.d : 0;
      q = inside({ x: hit.p.x + ux * need, y: hit.p.y + uy * need }, r.speaker + 0.3);
    }
    return Math.hypot(q.x - s.x, q.y - s.y) > 4 ? inside(s, r.speaker + 0.3) : q;         // too crowded to move a little: it stays where it is
  });
  return { speakers: sp, places: ps };
}

/** The faint grid on the floor, 22 across like Permuta's, leaving out dots that would run through an icon or a name. */
export function dotsOf(w: number, d: number, taken: Box[]): Spot[] {
  const cols = 22, rows = Math.max(6, Math.round((cols * d) / w)), out: Spot[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = (w * (i + 0.5)) / cols, y = (d * (j + 0.5)) / rows; if (!taken.some((b) => x > b.l && x < b.r && y > b.t && y < b.b)) out.push({ x, y }); }
  return out;
}

/** "15 ft 2 in", as Permuta writes it. */
export function feet(m: number): string { const i = Math.round(m / 0.0254); return i % 12 ? `${Math.floor(i / 12)} ft ${i % 12} in` : `${i / 12} ft`; }
