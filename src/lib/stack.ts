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
