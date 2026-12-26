// Lights that look the same stack, the way the speakers do: one bar, one control. Anything that differs in color, brightness or on/off stands apart.
// Also what "Set all" sends, and which scene has hold of the lights. Plain logic, tested in lightstacks.test.ts.
import type { Device, Home } from "./ha.ts";
import type { LightsState } from "./types.ts";
import { hexToHs, kelvinToHex } from "./color.ts";

/** How close counts as the same. Lamps round what they're told (brightness to 1/255 or 1%, colors through their own color space), so equal settings come back a little apart.
 *  Once stacked, lights get a little more room (KEEP times as much) before they part, so a report that wobbles around the edge doesn't make a bar jump in and out. */
export const NEAR = { level: 0.03, mired: 15, color: 9 }, KEEP = 1.6;

type Tone = { hs: [number, number] } | { k: number } | null;                // null: this light doesn't say what color it is (a plain dimmer, an on/off lamp)
export const toneOf = (d: Device): Tone => (d.color ? { hs: d.color } : d.kelvin ? { k: d.kelvin } : null);
const hsOf = (t: NonNullable<Tone>): [number, number] => ("hs" in t ? t.hs : hexToHs(kelvinToHex(t.k)));
/** Distance on the color wheel (0 to 200): hue counts for little when a color is nearly white, as it does to the eye. */
const apart = (a: [number, number], b: [number, number]) => {
  const at = ([h, s]: [number, number]) => [s * Math.cos((h * Math.PI) / 180), s * Math.sin((h * Math.PI) / 180)], [ax, ay] = at(a), [bx, by] = at(b);
  return Math.hypot(ax - bx, ay - by);
};
const miredApart = (a: number, b: number) => Math.abs(1e6 / a - 1e6 / b);

export function alike(a: Device, b: Device, slack = 1): boolean {
  if (a.on !== b.on) return false;
  if (!a.on) return true;                                                   // off is off, whatever they were set to before
  if (a.dimmable !== b.dimmable) return false;                              // one slider can't move a light that has no dimmer
  if (a.dimmable && Math.abs((a.brightness ?? 1) - (b.brightness ?? 1)) > NEAR.level * slack + 1e-9) return false;
  const x = toneOf(a), y = toneOf(b);
  if (!x || !y) return !x && !y;
  if ("k" in x && "k" in y) return miredApart(x.k, y.k) <= NEAR.mired * slack;
  return apart(hsOf(x), hsOf(y)) <= NEAR.color * slack;
}

/** The stacks, lit ones first, each in the order the lights came. A light joins only when it matches every light in the stack. `before`: the stacks as they were. */
export function stackLights(lights: Device[], before: string[][] = []): Device[][] {
  const was = new Map<string, number>(); before.forEach((s, i) => s.forEach((id) => was.set(id, i)));
  const mates = (a: Device, b: Device) => was.has(a.id) && was.get(a.id) === was.get(b.id);
  const out: Device[][] = [];
  for (const l of [...lights.filter((x) => x.on), ...lights.filter((x) => !x.on)]) {
    const fits = out.filter((s) => s.every((m) => alike(m, l, mates(m, l) ? KEEP : 1)));
    const home = fits.find((s) => s.some((m) => mates(m, l))) ?? fits[0];
    if (home) home.push(l); else out.push([l]);
  }
  return out;
}
/** The same stacks with today's values, for while a slider is moving: nothing joins or leaves under a finger. */
export function holdStacks(lights: Device[], before: string[][]): Device[][] {
  const by = new Map(lights.map((l) => [l.id, l])), out: Device[][] = [];
  for (const s of before) { const here = s.map((id) => by.get(id)).filter((l): l is Device => !!l); here.forEach((l) => by.delete(l.id)); if (here.length) out.push(here); }
  for (const l of by.values()) out.push([l]);
  return out;
}

export function stackName(stack: Device[], all: Device[]): string {
  if (stack.length === 1) return stack[0].name;
  if (stack.length === all.length) return "All lights";
  const room = stack[0].room;
  if (room && stack.every((l) => l.room === room) && all.filter((l) => l.room === room).length === stack.length) return room;
  return stack.length === 2 ? `${stack[0].name} + ${stack[1].name}` : `${stack.length} lights`;
}

/** "Set all to this color": the color and the brightness of one light for every light that can show it, on or off (as Bright, Warm and Dim do), so they stack afterwards.
 *  `cannot`: lights that can't show it and are left as they are. `nearly`: white lights that don't go that warm or cool and get as close as they can. */
export type Match = { ops: Record<string, unknown>[]; cannot: string[]; nearly: string[] };
export function matchAll(from: Device, all: Device[]): Match | null {
  const tone = toneOf(from);
  if (!from.on || !tone) return null;                                       // it doesn't say what color it is: nothing to copy
  const pct = Math.max(1, Math.round((from.dimmable ? from.brightness ?? 1 : 1) * 100));
  const cannot: string[] = [], nearly: string[] = [], groups = new Map<string, { ids: string[]; tone: Record<string, number> }>();
  const add = (l: Device, t: Record<string, number>) => { const key = JSON.stringify(t), g = groups.get(key); if (g) g.ids.push(l.id); else groups.set(key, { ids: [l.id], tone: t }); };
  for (const l of all) {
    if (l.kind !== "light" || l.id === from.id || alike(l, from)) continue;
    if ("hs" in tone) { if (l.supportsColor) add(l, { h: Math.round(tone.hs[0] * 10) / 10, s: Math.round(tone.hs[1] * 10) / 10 }); else cannot.push(l.name); continue; }
    if (l.kelvinRange) { const k = Math.round(Math.max(l.kelvinRange[0], Math.min(l.kelvinRange[1], tone.k))); if (miredApart(k, tone.k) > NEAR.mired) nearly.push(l.name); add(l, { k }); }
    else if (l.supportsColor) add(l, { k: Math.round(tone.k) });            // Home Assistant mixes the white from its colors
    else cannot.push(l.name);
  }
  return { ops: [...groups.values()].map((g) => ({ op: "match", ids: g.ids, ...g.tone, pct })), cannot, nearly };
}
const list = (n: string[]) => (n.length > 3 ? `${n.length} lights` : n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}` : n[0]);
export function matchWords(m: Match): string {
  return [m.cannot.length ? `${list(m.cannot)} can't show this color, so ${m.cannot.length > 1 ? "they stay as they are" : "it stays as it is"}.` : "", m.nearly.length ? `${list(m.nearly)} ${m.nearly.length > 1 ? "get" : "gets"} as close as ${m.nearly.length > 1 ? "they" : "it"} can.` : ""].filter(Boolean).join(" ");
}

/** What has hold of the lights right now, if anything. `ids`: the lights it moves (null: all of them). Music lights only move the lights while a song plays; between songs and
 *  when paused they leave them alone, so the controls work then. */
export type Running = { title: string; why: string; ids: string[] | null; stop: Record<string, unknown> };
export const SCRIPTS: Record<string, string> = { night: "Night", leaving: "I'm leaving", returning: "I'm back" };
export function runningScene(home: Pick<Home, "musicLights" | "running"> | null, lights: LightsState | null | undefined, playing: boolean): Running | null {
  const script = home?.running?.find((n) => SCRIPTS[n]);
  if (script) return { title: `${SCRIPTS[script]} is running`, why: "It's setting the lights, so these are paused.", ids: null, stop: { op: "stopScene", name: script } };
  if (!home?.musicLights || !playing) return null;
  const ids = (lights?.lights ?? []).filter((l) => l.mode !== "leave").map((l) => l.id);
  return { title: "Music lights are running", why: "They follow the song, so these are paused.", ids: ids.length ? ids : null, stop: { op: "musicLights", on: false } };
}
export const heldBy = (r: Running | null, id: string) => !!r && (!r.ids || r.ids.includes(id));
