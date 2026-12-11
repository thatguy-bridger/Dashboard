// The songs coming up, as cards (the TV's Music screen shows the next one peeking in at the right edge: src/components/nextsweep.tsx).
// Pure, tested in stack.test.ts.
import type { NextTrack } from "./types.ts";

export type StackCard = { id: string; track: string; artist: string; art?: string };

/** The next few songs: Permuta's queue when it sends one, otherwise just the next song. Never the one playing, never twice. */
export function stackCards(m: { trackId?: string; track?: string; next?: NextTrack; queue?: NextTrack[] } | null, max = 6): StackCard[] {
  if (!m) return [];
  const list = m.queue && m.queue.length ? m.queue : m.next ? [m.next] : [];
  const seen = new Set<string>([m.trackId ?? `t:${m.track ?? ""}`]);
  const out: StackCard[] = [];
  for (const q of list) {
    if (!q?.track) continue;
    const id = q.id ?? `t:${q.track}|${q.artist ?? ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, track: q.track, artist: q.artist ?? "", art: q.art });
    if (out.length >= max) break;
  }
  return out;
}

/** Where card `slot` of the up-next column sits, in units of the front card's size (1 = its width).
 *  Slot 0 is the next song, in front and full size; the ones after it are tucked behind and below it, each a little smaller,
 *  with a strip of each cover showing under the one in front. A negative slot is a card on its way out (the one flying across). */
export type UpPlace = { x: number; y: number; scale: number; opacity: number; z: number };
export const UP = { shown: 6, shrink: [1, 0.9, 0.82, 0.75, 0.69, 0.64], strip: 0.5 } as const;

export function upPlace(slot: number): UpPlace {
  if (slot < 0) return { x: 0, y: 0, scale: 1, opacity: 0, z: 60 };
  const i = Math.min(slot, UP.shown);                         // past the last one: hidden behind it, ready to come in
  let bottom = 1;                                             // the front card's bottom edge
  for (let k = 1; k <= Math.min(i, UP.shown - 1); k++) bottom += (UP.shrink[k] ?? 0.5) * UP.strip;
  const scale = i === 0 ? 1 : (UP.shrink[Math.min(i, UP.shown - 1)] ?? 0.5);
  const y = i === 0 ? 0 : bottom - scale;                     // its bottom edge sits a strip below the card in front's
  const opacity = i >= UP.shown ? 0 : 1;                       // every cover shown is solid; they just overlap
  return { x: (1 - scale) / 2, y, scale, opacity, z: 50 - i };
}

/** How tall the whole column of covers is, in front-card units. */
export const upHeight = (n: number) => (n <= 0 ? 0 : upPlace(Math.min(n, UP.shown) - 1).y + upPlace(Math.min(n, UP.shown) - 1).scale);
