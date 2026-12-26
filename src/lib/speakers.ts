// Which speakers the page shows. Permuta sends the ones you actually use (config:screen.visibleSpeakers; state:speakers is the same list);
// with no list at all everything shows (old behaviour). Names are compared without case, spaces or punctuation.
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The speaker that comes first everywhere: the group with all of them in it. By its Home Assistant id, or by name if that ever changes. */
export const MAIN_SPEAKER = { id: "media_player.bridger_s_speakers", name: "Bridger's Speakers" };
export const isMain = (s: { id: string; name: string }) => s.id === MAIN_SPEAKER.id || norm(s.name) === norm(MAIN_SPEAKER.name);

export function visibleSpeaker(name: string, visible?: string[] | null): boolean {
  if (!visible || visible.length === 0) return true;
  const n = norm(name);
  return visible.some((v) => norm(v) === n);
}

/** Home controls: your own pick from Permuta when there is one (an empty pick shows none), otherwise the music ones.
 *  The pick holds Home Assistant entity ids, so two speakers sharing a name stay apart; older picks of names still match by name. */
export function homeSpeaker(id: string, name: string, home: string[] | null | undefined, visible?: string[] | null): boolean {
  if (Array.isArray(home)) { const n = norm(name); return home.some((v) => v === id || (!v.startsWith("media_player.") && norm(v) === n)); }
  return visibleSpeaker(name, visible);
}

/** The output to start music on: the one already playing, else the preferred one, else the first you use. */
export function pickOutput(playingOn: string | null | undefined, preferred: string | undefined, available: string[]): string {
  if (playingOn && playingOn.trim()) return playingOn;
  if (preferred && (available.length === 0 || available.some((a) => norm(a) === norm(preferred)))) return preferred;
  return available[0] ?? preferred ?? MAIN_SPEAKER.name;
}
