// The controller console's plain logic (kept apart from the components so it can be tested): the master volume that keeps the balance,
// what a suggested routine actually sends, how its steps read, and the glow of a room.
import type { Device } from "./ha.ts";
import { NIGHT, type Current, type Routine } from "./habits.ts";
import { kelvinToHex, tintFor } from "./color.ts";
import { isMain, MAIN_SPEAKER, norm } from "./speakers.ts";

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** One master level for several speakers: the loudest one follows the master, the others keep their share of it. */
export function masterOf(levels: number[]): number { return levels.length ? Math.max(...levels) : 0; }
export function spread(levels: number[], master: number): number[] {
  const top = masterOf(levels);
  if (top < 0.01) return levels.map(() => clamp(master));                              // all silent: no balance to keep
  return levels.map((l) => Math.round(clamp((l / top) * master) * 100) / 100);
}

/** How things are right now, in the form the habits engine compares against. */
export function currentOf(devices: Device[]): Current {
  const c: Current = {};
  for (const d of devices) {
    if (d.kind === "light" || d.kind === "plug") c[d.id] = { on: d.on };
    else if (d.kind === "media") c[d.id] = { on: !!d.playing, level: d.volume };
  }
  return c;
}

export type Op = { kind: "act"; body: Record<string, unknown> } | { kind: "music"; cmd: Record<string, unknown> };
/** What "Do it" sends: Night as the Night script; lights grouped into one on and one off call; music started or paused once through Permuta
 *  (it owns Spotify), then each speaker's usual volume. */
export function planOf(r: Routine, devices: Device[], musicPlaying: boolean): Op[] {
  const ops: Op[] = [];
  if (r.steps.some((s) => s.id === NIGHT)) ops.push({ kind: "act", body: { op: "scene", name: "night" } });
  const known = new Set(devices.map((d) => d.id));
  const lights = r.steps.filter((s) => /^(light|switch)\./.test(s.id) && known.has(s.id));
  const on = lights.filter((s) => s.on).map((s) => s.id), off = lights.filter((s) => !s.on).map((s) => s.id);
  if (on.length) ops.push({ kind: "act", body: { op: "many", ids: on, on: true } });
  if (off.length) ops.push({ kind: "act", body: { op: "many", ids: off, on: false } });
  const sp = r.steps.filter((s) => s.id.startsWith("media_player.") && known.has(s.id));
  if (sp.some((s) => s.on) && !musicPlaying) ops.push({ kind: "music", cmd: { action: "play" } });
  if (sp.length && sp.every((s) => !s.on) && musicPlaying) ops.push({ kind: "music", cmd: { action: "pause" } });
  for (const s of sp) if (s.on && s.level != null) ops.push({ kind: "act", body: { op: "volume", id: s.id, level: Math.round(s.level * 100) / 100 } });
  return ops;
}

/** The steps as a few short phrases: "Night", "Lamp off", "3 lights off", "Speakers 35%". */
export function stepWords(r: Routine, devices: Device[]): string[] {
  const name = (id: string) => devices.find((d) => d.id === id)?.name ?? id.split(".")[1].replace(/_/g, " ");
  const out: string[] = [];
  if (r.steps.some((s) => s.id === NIGHT)) out.push("Night: lights off, speakers low");
  for (const on of [true, false]) {
    const ls = r.steps.filter((s) => /^(light|switch)\./.test(s.id) && s.on === on);
    if (ls.length > 2) out.push(`${ls.length} lights ${on ? "on" : "off"}`);
    else for (const s of ls) out.push(`${name(s.id)} ${on ? "on" : "off"}`);
  }
  for (const s of r.steps.filter((x) => x.id.startsWith("media_player."))) out.push(s.on ? (s.level != null ? `${name(s.id)} ${Math.round(s.level * 100)}%` : `Play on ${name(s.id)}`) : `${name(s.id)} off`);
  return out;
}

/** "Now", "In 12 min", "In 2 h", "Usually by now" for how far away a routine's usual time is. */
export function whenWords(at: number, now: number): string {
  const m = Math.round((at - now) / 60000);
  if (m <= 3 && m >= -15) return "Now";
  if (m < -15) return "Usually by now";
  if (m < 60) return `In ${m} min`;
  const h = Math.round(m / 30) / 2; return `In ${h % 1 ? h.toFixed(1) : h} h`;
}

/** A room's glow: its lit lights' colours side by side (a single light glows on its own); null when the room is dark. */
export function glowOf(lights: Device[]): string | null {
  const lit = lights.filter((l) => l.on);
  if (!lit.length) return null;
  const cs = lit.map((l) => (l.kind === "plug" ? "#ffd9a0" : tintFor(l)));
  return cs.length === 1 ? `linear-gradient(90deg, ${cs[0]}, ${cs[0]})` : `linear-gradient(90deg, ${cs.join(", ")})`;
}

/** The four moods for every light: brightness, and warmth where a light has it. Off leaves the always-on LED strips alone. */
export const MOODS = [
  { id: "bright", label: "Bright", pct: 100, k: 4200 },
  { id: "warm", label: "Warm", pct: 60, k: 2700 },
  { id: "dim", label: "Dim", pct: 15, k: 2200 },
  { id: "off", label: "Off", pct: 0, k: 0 },
] as const;
export const moodColor = (k: number) => (k ? kelvinToHex(k) : "#3a3840");
export function moodOps(id: (typeof MOODS)[number]["id"], all: Device[]): Record<string, unknown>[] {
  const lights = all.filter((l) => l.kind === "light" || l.kind === "plug"), m = MOODS.find((x) => x.id === id)!;
  if (m.pct === 0) { const ids = lights.filter((l) => l.on && !/\bled\b/i.test(l.name)).map((l) => l.id); return ids.length ? [{ op: "many", ids, on: false }] : []; }
  const dim = lights.filter((l) => l.kind === "light" && l.dimmable).map((l) => l.id), warm = lights.filter((l) => l.kind === "light" && l.kelvinRange).map((l) => l.id);
  const plain = lights.filter((l) => !l.dimmable && !l.on).map((l) => l.id);
  return [
    ...(dim.length ? [{ op: "brightness", ids: dim, pct: m.pct }] : []),
    ...(warm.length ? [{ op: "kelvin", ids: warm, k: m.k }] : []),
    ...(plain.length ? [{ op: "many", ids: plain, on: true }] : []),
  ];
}
/** Which mood the lights are in now, if any (so its button shows as chosen). */
export function moodNow(lights: Device[]): string | null {
  const lit = lights.filter((l) => l.on && l.kind === "light");
  if (!lights.some((l) => l.on)) return "off";
  if (!lit.length) return null;
  const b = lit.reduce((s, l) => s + (l.brightness ?? 1), 0) / lit.length;
  const ks = lit.filter((l) => l.kelvin && !l.color).map((l) => l.kelvin!), k = ks.length ? ks.reduce((a, x) => a + x, 0) / ks.length : null;
  for (const m of MOODS) if (m.pct && Math.abs(b * 100 - m.pct) <= 8 && (k == null || Math.abs(k - m.k) <= 400)) return m.id;
  return null;
}


/** The speakers to show. `main` is Bridger's Speakers, the group, whatever order Home Assistant lists them in and whether or not it was picked ("Bedroom" sorts before it, and
 *  used to be taken for the group because it came first). `members` are the speakers in it, `others` any other speaker picked for Home. Each speaker once:
 *  Home Assistant can list one twice (a soundbar as both Cast and its own integration, "Bedroom" and "Bedroom 2"); then it's the one the music is on
 *  (both can report a volume, but moving the idle one doesn't hold), else the one with a song, else the one that answers with a volume. */
export type Speakers = { main: Device | null; members: Device[]; others: Device[] };
export function speakerRows(all: Device[], picked: Device[], members: string[]): Speakers {
  const media = all.filter((d) => d.kind === "media"), main = media.find((d) => d.id === MAIN_SPEAKER.id) ?? media.find(isMain) ?? null;
  const pick = (name: string): Device | undefined => {
    const same = media.filter((d) => norm(d.name) === norm(name) || norm(d.name) === norm(name) + "2");
    const rank = (d: Device) => (d.volume != null ? 1 : 0) + (d.volume != null && d.title ? 2 : 0) + (d.volume != null && d.playing ? 4 : 0);
    return same.sort((a, b) => rank(b) - rank(a) || a.id.length - b.id.length)[0];
  };
  const seen = new Set<string>(main ? [norm(main.name), main.id] : []);
  const once = (ds: (Device | undefined)[]) => ds.filter((d): d is Device => { if (!d) return false; const k = norm(d.name).replace(/2$/, ""); if (seen.has(k) || seen.has(d.id)) return false; seen.add(k); seen.add(d.id); return true; });
  const inGroup = once(members.map(pick));
  return { main, members: inGroup, others: once(picked.map((d) => pick(d.name) ?? d)) };
}

export type RoomSound = { w: number; d: number; cols: number; rows: number; speakers: string[]; cap?: number;
  at: { name: string; x: number; y: number }[]; markers: { name: string; kind: string; x: number; y: number }[];
  spots: { name: string; x: number; y: number }[]; pin: { x: number; y: number }; grid: { master: number; cells: number[][] }[] };

export function parseRoom(v: unknown): RoomSound | null {
  const r = v as RoomSound | null;
  if (!r || typeof r.w !== "number" || typeof r.d !== "number" || !Array.isArray(r.speakers) || !Array.isArray(r.grid) || !r.grid.length) return null;
  if (r.grid.some((g) => !Array.isArray(g.cells) || g.cells.length !== r.cols * r.rows)) return null;
  return { ...r, at: r.at ?? [], markers: r.markers ?? [], spots: r.spots ?? [] };
}

/** The balanced level of each room speaker with the pin at (x, y) metres and this master (the average level):
 *  the nearest grid cell, between the two masters Permuta worked it out for. */
export function roomLevels(r: RoomSound, x: number, y: number, master: number): Record<string, number> {
  const i = Math.min(r.cols - 1, Math.max(0, Math.floor((x / r.w) * r.cols))), j = Math.min(r.rows - 1, Math.max(0, Math.floor((y / r.d) * r.rows)));
  const c = j * r.cols + i, g = [...r.grid].sort((a, b) => a.master - b.master);
  const m = Math.max(0, Math.min(r.cap ?? 0.7, master));
  let lo = g[0], hi = g[g.length - 1];
  for (let k = 0; k < g.length - 1; k++) if (m >= g[k].master && m <= g[k + 1].master) { lo = g[k]; hi = g[k + 1]; }
  const t = hi.master === lo.master ? 0 : (m - lo.master) / (hi.master - lo.master);
  const out: Record<string, number> = {};
  r.speakers.forEach((n, s) => {
    const a = lo.cells[c][s], b = hi.cells[c][s];
    let v = a + (b - a) * t;
    if (m < g[0].master) v = a * (m / g[0].master); else if (m > g[g.length - 1].master) v = b * (m / g[g.length - 1].master);
    out[n] = Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
  });
  return out;
}

/** The same, for the speakers that are on, at the loudness they have now (`loud`: their average). With one away, the others would otherwise come out a little louder or
 *  quieter at every spot, and creep up or down as the pin moves around. */
export function roomBalance(r: RoomSound, x: number, y: number, loud: number, on: string[]): Record<string, number> {
  const pick = (m: number) => { const all = roomLevels(r, x, y, m), l = on.map((n) => all[n] ?? 0); return { l, mean: l.reduce((a, v) => a + v, 0) / Math.max(1, l.length) }; };
  let m = loud, now = pick(m);
  for (let i = 0; i < 6 && now.mean > 0.005 && Math.abs(now.mean - loud) > 0.004; i++) { m = Math.min(1, (m * loud) / now.mean); now = pick(m); }
  return Object.fromEntries(on.map((n, i) => [n, now.l[i]]));
}

/** A device's name without the serial number in it: "Outdoor Plug 7C78B27301C2 Plug 4" is "Outdoor Plug 4". */
export function plainName(name: string): string {
  const w = name.split(/\s+/).filter((x) => !(/^[0-9A-F]{8,}$/i.test(x) && /\d/.test(x)));
  return w.filter((x, i) => i === 0 || x.toLowerCase() !== w[i - 1].toLowerCase()).join(" ") || name;
}
