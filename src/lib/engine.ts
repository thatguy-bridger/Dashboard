// Keeps the music and the music lights going while Permuta isn't open. The decisions live here (no I/O, so they can be tested); worker/music.ts runs them.
import { colourIndex, payload, plan, type Step } from "./lightplan.ts";
import type { HS } from "./palette.ts";

export type Player = { id: string; name: string; state: string; title: string; artist: string; album: string; app: string; type: string; content: string; art: string; duration: number; position: number; positionAt: number; volume: number | null };
export type House = { lightsOn: boolean; players: Player[]; litLights: string[]; colourLights: string[] };
export type Modes = { id: string; name: string; mode: "art" | "white" }[];

/** Permuta says it's there every 20 seconds. Quiet for this long means it's closed (or the Mac is asleep). */
export const QUIET_MS = 60_000;
export const alive = (seen: number, now: number) => now - seen < QUIET_MS;

/** Music, not a film or a video: it has a singer, and it comes from Spotify or calls itself music. */
export const isMusic = (p: Player) => !!p.title && !!p.artist && (/spotify/i.test(p.app) || (p.type === "music" && !/youtube(?! music)|netflix|hulu|disney|prime|plex/i.test(p.app)));

/** The speaker to follow: one that's playing before one that's paused, then the speakers in the order you prefer them (the group before its members). */
export function pickPlayer(players: Player[], preferred: string[]): Player | null {
  const rank = (p: Player) => { const i = preferred.findIndex((n) => n.toLowerCase() === p.name.toLowerCase()); return i < 0 ? preferred.length : i; };
  const live = (p: Player) => (p.state === "playing" || p.state === "buffering" ? 0 : 1);
  return players.filter((p) => isMusic(p) && ["playing", "buffering", "paused"].includes(p.state)).sort((a, b) => live(a) - live(b) || rank(a) - rank(b) || a.id.localeCompare(b.id))[0] ?? null;
}

export const spotifyId = (content: string) => /(?:spotify:track:|open\.spotify\.com\/track\/)([A-Za-z0-9]{22})/.exec(content)?.[1] ?? "";
/** One name per song: Spotify's when the speaker gives it, else the title and singer. */
export const songId = (p: Player) => spotifyId(p.content) || `song:${p.title}|${p.artist}`.toLowerCase();

/** Where the song is now: a speaker reports its place only now and then, the clock does the rest. */
export function positionNow(p: Player, now: number): number {
  const pos = p.position + (p.state === "playing" && p.positionAt > 0 ? Math.max(0, now / 1000 - p.positionAt) : 0);
  return Math.max(0, p.duration > 0 ? Math.min(pos, p.duration) : pos);
}

/** The small and the big version of a Spotify cover (the small one is plenty for the colours). Only Spotify's own picture servers are ever asked. */
export function covers(url: string): { small: string; big: string } {
  let host = ""; try { const u = new URL(url); if (u.protocol === "https:") host = u.hostname; } catch {}
  if (!/(^|\.)(scdn\.co|spotifycdn\.com)$/.test(host)) return { small: "", big: "" };
  const m = /^(.*\/ab67616d0000)(?:[0-9a-f]{4})([0-9a-f]{24,})$/.exec(url);
  return m ? { small: `${m[1]}4851${m[2]}`, big: `${m[1]}b273${m[2]}` } : { small: url, big: url };
}

/** Which lights follow the music, from what Permuta last saved. Never a light that can't show colours. */
export function followers(modes: Modes, colourLights: string[]): { art: string[]; white: string[] } {
  const art = modes.filter((m) => m.mode === "art" && colourLights.includes(m.id)).map((m) => m.id).sort();
  return { art, white: modes.filter((m) => m.mode === "white" || (m.mode === "art" && !art.includes(m.id))).map((m) => m.id).sort() };
}

// ----- the lights -----
export type Driving = { song: string; palette: HS[]; position: number; at: number; colour: number } | null;
export type LightsStep = { driving: Driving; wasOn: boolean; do: { run?: ReturnType<typeof payload>; cancel?: boolean; white?: string[] } };
const LEAD = 0.4;                                        // the way to Home Assistant is longer from here than from the Mac

/** What to do with the lights at this look. `palette` is the colours of the song playing now. */
export function lightsStep(o: { house: House; modes: Modes; player: Player | null; palette: HS[]; driving: Driving; wasOn: boolean; now: number }): LightsStep {
  const { house, driving, player, now } = o, f = followers(o.modes, house.colourLights);
  if (!house.lightsOn) {                                  // switched off: stop, and leave white light behind, but never turn on a light that's off
    if (!o.wasOn) return { driving: null, wasOn: false, do: {} };
    return { driving: null, wasOn: false, do: { cancel: true, white: [...f.art, ...f.white].filter((id) => house.litLights.includes(id)) } };
  }
  if (!player || player.state === "paused") return { driving: null, wasOn: true, do: driving ? { cancel: true } : {} };      // paused: stop, the lights stay as they are
  const song = songId(player), position = positionNow(player, now);
  const changed = !!driving && driving.song !== song;
  const drift = !!driving && !changed && Math.abs(driving.position + (now - driving.at) / 1000 - position) > 6;                // a skip inside the song, not the usual wobble
  if (driving && !changed && !drift) return { driving, wasOn: true, do: {} };
  const colour = colourIndex(player.duration, position);
  const steps: Step[] = plan({ duration: player.duration, position, palette: o.palette, lights: f.art, afterChange: changed, previous: driving?.palette, lastColourIndex: drift ? driving!.colour : null });
  const next = { song, palette: o.palette, position, at: now, colour };
  const white = driving ? [] : o.modes.filter((m) => m.mode === "white").map((m) => m.id).sort();          // starting: the lights you set to white go white
  return { driving: next, wasOn: true, do: { ...(steps.length ? { run: payload(steps, LEAD) } : drift || changed ? { cancel: true } : {}), ...(white.length ? { white } : {}) } };
}

/** How long until the next look, in ms: quick around the end of a song, calm in the middle, rare when nothing needs it. */
export function nextLook(o: { alive: boolean; player: Player | null; lightsOn: boolean; watched: boolean; now: number }): number {
  if (o.alive) return 30_000;                             // Permuta does it all; only notice when it goes quiet
  const playing = o.player && o.player.state !== "paused";
  if (!o.lightsOn && !o.watched) return 30_000;
  if (!playing) return 15_000;
  const left = o.player!.duration - positionNow(o.player!, o.now);
  if (o.player!.duration <= 0) return 5_000;
  return left < 6 ? 1_500 : Math.min(5_000, Math.max(1_500, (left - 5) * 1000));
}

// ----- what the page gets -----
export type Song = { id: string; palette: HS[]; art: string; lyrics: { id: string; lines: [number, string][] } | null };
/** The same shape Permuta saves, so the page needs to know nothing about who wrote it. */
export function musicRow(p: Player, song: Song | null, hexes: string[], now: number) {
  const id = songId(p);
  return {
    playing: p.state !== "paused", track: p.title, artist: p.artist, artists: p.artist.split(/,\s+/), album: p.album, art: song?.id === id ? song.art : "", progress: positionNow(p, now), duration: p.duration,
    at: p.state === "paused" && p.positionAt > 0 ? Math.round(p.positionAt * 1000) : now,          // paused: when it was paused, so the page can let it go after a while
    device: p.name, volume: p.volume ?? undefined, trackId: id, palette: song?.id === id ? hexes : [], fromServer: true,
  };
}
export function lightsRow(on: boolean, modes: Modes, colourLights: string[], hexes: string[]) {
  const f = followers(modes, colourLights);
  return { on, lights: modes.map((m) => { const i = f.art.indexOf(m.id); return { id: m.id, name: m.name, mode: i >= 0 ? "art" : "white", color: i < 0 ? "#FFF4E0" : hexes.length ? hexes[i % hexes.length] : undefined }; }) };
}
/** Permuta's saved rows → the lights and their jobs, and the speakers in the order you like them. */
export function settingsFrom(kv: Record<string, { v: unknown }>): { modes: Modes; prefer: string[]; seen: number } {
  const l = (kv["state:lights"]?.v as { lights?: unknown } | undefined)?.lights, c = kv["config:screen"]?.v as { defaultSpeaker?: string; homeSpeakers?: string[] | null } | undefined;
  const modes = (Array.isArray(l) ? l : []).filter((x) => x && /^light\.[a-z0-9_]{1,60}$/.test(x.id) && (x.mode === "art" || x.mode === "white")).map((x) => ({ id: x.id as string, name: String(x.name ?? x.id).slice(0, 40), mode: x.mode as "art" | "white" }));
  const s = (kv["state:status"]?.v as { at?: number } | undefined)?.at ?? 0, m = (kv["state:music"]?.v as { at?: number } | undefined)?.at ?? 0;
  return { modes, prefer: [...new Set([c?.defaultSpeaker, ...(c?.homeSpeakers ?? [])].filter((x): x is string => typeof x === "string" && !!x))], seen: Math.max(Number(s) * 1000 || 0, Number(m) || 0) };
}
/** Timed lyrics as lrclib.net sends them: "[01:02.30] words". */
export function parseLrc(lrc: string): [number, string][] {
  return lrc.split("\n").map((r) => /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(r.trim())).filter((m): m is RegExpExecArray => !!m).map((m) => [Number(m[1]) * 60 + Number(m[2]), m[3]] as [number, string]).sort((a, b) => a[0] - b[0]);
}
/** A music button pressed while Permuta is closed, as a Home Assistant call for the speaker that's playing. Null: not something the server can do. */
export function controlCall(cmd: Record<string, unknown>, player: Player | null): { service: string; data: Record<string, unknown> } | null {
  if (!player || cmd.type !== "music") return null;
  const service = { play: "media_play", pause: "media_pause", next: "media_next_track", previous: "media_previous_track" }[String(cmd.action)];
  if (service) return { service, data: { entity_id: player.id } };
  const level = cmd.level;
  if (cmd.action === "volume" && typeof level === "number" && level >= 0 && level <= 1) return { service: "volume_set", data: { entity_id: player.id, volume_level: Math.round(level * 100) / 100 } };
  return null;
}
