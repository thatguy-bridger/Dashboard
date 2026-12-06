// The album stack on the TV's Music screen: the songs coming up as covers, the next one in front and the rest tucked behind it to the side.
// When the song changes, the stack scrolls the new song out toward the big cover and it opens up into it (src/components/albumstack.tsx).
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

/** Where card `d` sits (0 = in front, 1, 2… tucked behind to the right, -1 = scrolled out toward the big cover). */
export function stackPlace(d: number, spacing: number) {
  if (d < 0) return { x: d * spacing * 1.15, scale: 1.06, opacity: d < -1.5 ? 0 : 1, z: 60, dim: 0 };
  const x = d <= 1 ? d * spacing : spacing + (d - 1) * spacing * 0.3;
  const scale = 1 - Math.min(d, 1) * 0.24 - Math.max(0, Math.min(d, 5) - 1) * 0.05;
  const opacity = d <= 4 ? 1 : Math.max(0, 1 - (d - 4));
  return { x, scale, opacity, z: 50 - Math.round(d), dim: Math.min(d, 3) * 0.12 };
}

/** How many cards the stack scrolls when the song changes: the new song's place in the old stack, or -1 when it wasn't there (a jump, not a step). */
export function changeSteps(before: StackCard[], newId: string): number {
  return before.findIndex((c) => c.id === newId);
}

/** The timing of a song change, in ms from the moment it's seen. */
export const CHANGE = { heroOut: 420, scroll: 700, genieAt: 560, genie: 950, metaAt: 1150, meta: 450 } as const;
export const changeLength = () => CHANGE.genieAt + CHANGE.genie;
