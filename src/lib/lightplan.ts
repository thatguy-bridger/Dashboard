// What the lights do during a song: the same plan Permuta makes (MusicLightsPlanner in Sources/Permuta/MusicLights.swift; keep the two in step), for when Permuta isn't open.
// Home Assistant plays the plan out (script.permuta_music_lights_plan waits for each step), so this only has to be right once a song.
import { correct, type HS } from "./palette.ts";

export type Cmd = { e: string; d: Record<string, unknown> };
export type Step = { at: number; cmds: Cmd[] };            // `at`: seconds from now

const MIN_GAP = 10, DIP = 5, LIGHTEN = 2;

/** Close enough that changing between them isn't worth a command (the bulbs dip and flare when they get one). */
export function similar(a: HS, b: HS): boolean {
  const d = Math.abs(a.h - b.h) % 360;
  return Math.min(d, 360 - d) < 24 && Math.abs(a.s - b.s) < 25;
}
export const similarSets = (a: HS[], b: HS[]) => a.length > 0 && b.length > 0 && a.every((x) => b.some((y) => similar(x, y))) && b.every((y) => a.some((x) => similar(y, x)));
export const interval = (duration: number) => (duration > 0 ? Math.max(30, duration / 6) : 60);
export const colourIndex = (duration: number, position: number) => Math.floor(position / interval(duration));

export type PlanInput = { duration: number; position: number; palette: HS[]; next?: HS[] | null; lights: string[]; afterChange: boolean; previous?: HS[] | null; lastColourIndex?: number | null };

/** The steps for what's left of this song. `lights` are the ones that follow the art. */
export function plan(o: PlanInput): Step[] {
  const art = [...o.lights].sort(), { duration, position, palette } = o;
  if (!art.length || !palette.length) return [];
  const hs = (i: number, k: number, pal: HS[]): [number, number] => { const c = pal[(i + k) % pal.length]; return [correct(c.h), c.s]; };
  const all = (f: (i: number) => Record<string, unknown>): Cmd[] => art.map((e, i) => ({ e, d: f(i) }));
  const steps: Step[] = [], gap = interval(duration), k0 = Math.floor(position / gap), left = duration - position;
  let shown: ([number, number] | null)[] = art.map(() => null);
  const changed = (k: number, pal: HS[]) => art.some((_, i) => { const c = hs(i, k, pal), s = shown[i]; return !(s && similar({ h: s[0], s: s[1] }, { h: c[0], s: c[1] })); });
  const remember = (k: number, pal: HS[]) => { shown = art.map((_, i) => hs(i, k, pal)); };

  // right now: the colour this part of the song should have
  const calm = o.previous ? similarSets(o.previous, palette) : false;
  if (o.lastColourIndex != null && !o.afterChange && o.lastColourIndex === k0) { /* the same step: the lights are already right */ }
  else if (o.afterChange && !calm) {
    steps.push({ at: 0, cmds: all((i) => ({ hs_color: hs(i, k0, palette), brightness_pct: 20 })) });
    steps.push({ at: 0.6, cmds: all(() => ({ brightness_pct: 100 })) });
  } else steps.push({ at: 0, cmds: all((i) => ({ hs_color: hs(i, k0, palette), brightness_pct: 100 })) });
  remember(k0, palette);

  // inside the song: all lights change colour together
  let last = 0;
  if (duration > 0) {
    for (let k = 1; k * gap < duration - 12; k++) {
      const at = k * gap - position;
      if (at > 1 && at - last >= MIN_GAP && changed(k, palette)) { steps.push({ at, cmds: all((i) => ({ hs_color: hs(i, k, palette), brightness_pct: 100 })) }); last = at; remember(k, palette); }
    }
  } else for (let k = 1; k <= 20; k++) if (changed(k0 + k, palette)) { steps.push({ at: k * 60, cmds: all((i) => ({ hs_color: hs(i, k0 + k, palette), brightness_pct: 100 })) }); remember(k0 + k, palette); }

  // between songs: a dim in steps, the new colour at the bottom, then back up
  const next = o.next;
  if (duration > 0 && next?.length && left > 3 && !similarSets(palette, next)) {
    [80, 60, 40, 30, 20].forEach((b, i) => { const at = left - DIP + i; if (at > 0.5 && !steps.some((s) => Math.abs(s.at - at) < 0.001)) steps.push({ at, cmds: all(() => ({ brightness_pct: b })) }); });
    steps.push({ at: left - 0.45, cmds: all((i) => ({ hs_color: hs(i, 0, next), brightness_pct: 20 })) });
    [50, 75, 100].forEach((b, i) => steps.push({ at: left + 0.5 + i * LIGHTEN / 2, cmds: all(() => ({ brightness_pct: b })) }));
  }
  return steps.sort((a, b) => a.at - b.at);
}

/** What the script takes. `lead`: how long the command needs to reach Home Assistant. */
export const payload = (steps: Step[], lead: number) => steps.map((s) => ({ in: Math.max(0, Math.round((s.at - lead) * 100) / 100), cmds: s.cmds }));
