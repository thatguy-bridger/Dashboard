// What you usually do at this time of day, learned from Home Assistant's own history (the last four weeks).
// The server sends a compact list of real changes (/api/habits); the screen works out the suggestion itself, in its own time zone,
// against how things are right now, so it never suggests something that is already the case.

/** A compact history: entity ids, then changes as [id index, unix seconds, on (0/1), level 0–100 or -1]. "On" means on for lights, plugs, switches
 *  and scripts, and playing for speakers; level is a speaker's volume. */
export type Habits = { ids: string[]; from: number; to: number; ev: [number, number, number, number][] };
export type Current = Record<string, { on: boolean; level?: number }>;
export type Step = { id: string; on: boolean; level?: number; p: number; usual: number };          // usual: minutes after midnight
export type Routine = { title: string; icon: "moon" | "sun" | "note" | "bulb" | "walk" | "sparkle"; at: number; steps: Step[]; days: number; of: number; p: number; later: boolean };

const DAY = 86400e3, MIN = 60e3;
const DAYS = 28, HALF_LIFE = 14, BEFORE = 15, AFTER = 60;
export const NIGHT = "script.home_base_night";
const dom = (id: string) => id.split(".")[0];
const isLight = (id: string) => dom(id) === "light" || dom(id) === "switch";
const isSpeaker = (id: string) => dom(id) === "media_player";
const midnight = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const weekend = (ms: number) => { const g = new Date(ms).getDay(); return g === 0 || g === 6; };
const minuteOf = (ms: number) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };

function wMedian(xs: { v: number; w: number }[]): number {
  const s = [...xs].sort((a, b) => a.v - b.v), tot = s.reduce((a, x) => a + x.w, 0);
  let acc = 0; for (const x of s) { acc += x.w; if (acc >= tot / 2) return x.v; }
  return s.length ? s[s.length - 1].v : 0;
}
/** Minutes after midnight, averaged on the clock face (so 23:50 and 00:10 average to midnight, not noon). */
function clockMedian(xs: { v: number; w: number }[]): number {
  if (!xs.length) return 0;
  const anchor = xs[0].v, d = xs.map((x) => ({ v: ((x.v - anchor + 720 + 1440) % 1440) - 720, w: x.w }));
  return ((Math.round(anchor + wMedian(d)) % 1440) + 1440) % 1440;
}

/** What happened in one window of time-of-day across the past days, for one possible suggestion time. */
function windowAt(h: Habits, now: number, at: number, cur: Current): Routine | null {
  const tod = minuteOf(at), dayAt = weekend(at);
  type Acc = { on: number; off: number; minutes: { v: number; w: number }[]; levels: { v: number; w: number }[] };
  const per = new Map<number, Acc>(); let W = 0, of = 0;
  const dayHits: Map<number, { on: boolean; level?: number }>[] = [], dayW: number[] = [];
  const byTime = h.ev;                                                                    // sorted by time (compactHistory sorts)
  for (let k = 1; k <= DAYS; k++) {
    const start = midnight(at - k * DAY) + (tod - BEFORE) * MIN, end = start + (BEFORE + AFTER) * MIN;
    if (start < h.from * 1000 || end > now) continue;
    const w = Math.pow(0.5, k / HALF_LIFE) * (weekend(start + BEFORE * MIN) === dayAt ? 1 : 0.55);
    W += w; of++;
    const last = new Map<number, { on: boolean; level?: number; t: number }>();
    let lo = 0, hi = byTime.length; while (lo < hi) { const m = (lo + hi) >> 1; if (byTime[m][1] * 1000 < start) lo = m + 1; else hi = m; }
    for (let i = lo; i < byTime.length && byTime[i][1] * 1000 < end; i++) {
      const [ix, t, on, lv] = byTime[i]; const p = last.get(ix);
      if (!p) last.set(ix, { on: on === 1, level: lv >= 0 ? lv / 100 : undefined, t: t * 1000 });          // the FIRST change is what you do next
      else if (p.on && on === 1 && p.level == null && lv >= 0) p.level = lv / 100;                          // a speaker's volume set just after it starts
    }
    const hits = new Map<number, { on: boolean; level?: number }>();
    for (const [ix, s] of last) {
      const a = per.get(ix) ?? { on: 0, off: 0, minutes: [], levels: [] };
      if (s.on) a.on += w; else a.off += w;
      a.minutes.push({ v: minuteOf(s.t), w });
      if (s.on && s.level != null) a.levels.push({ v: s.level, w });
      per.set(ix, a); hits.set(ix, s);
    }
    dayHits.push(hits); dayW.push(w);
  }
  if (of < 6 || W < 2) return null;                                                     // under a week of history: no guesses
  let steps: Step[] = [];
  for (const [ix, a] of per) {
    const id = h.ids[ix]; if (!id) continue;
    const c = cur[id], pOn = a.on / W, pOff = a.off / W, usual = clockMedian(a.minutes);
    if (c === undefined && !(dom(id) === "script")) continue;                         // a device that's gone isn't suggested
    if (pOn >= 0.5 && (dom(id) === "script" || !c?.on)) steps.push({ id, on: true, p: pOn, usual, ...(isSpeaker(id) && a.levels.length ? { level: wMedian(a.levels) } : {}) });
    else if (pOff >= 0.5 && c?.on && dom(id) !== "script") steps.push({ id, on: false, p: pOff, usual });
    else if (isSpeaker(id) && c?.on && pOn >= 0.5 && a.levels.length >= 3) {          // already playing: maybe the usual volume for now differs
      const lv = wMedian(a.levels); if (c.level != null && Math.abs(c.level - lv) > 0.08) steps.push({ id, on: true, level: lv, p: pOn, usual });
    }
  }
  if (!steps.length) return null;
  if (steps.some((s) => s.id === NIGHT)) steps = steps.filter((s) => s.id === NIGHT || (s.on && !isSpeaker(s.id)));        // Night already turns the lights off and the speakers down
  steps.sort((a, b) => a.usual - b.usual || a.id.localeCompare(b.id));
  const need = Math.max(1, Math.ceil(steps.length / 2));
  let days = 0, pw = 0;
  dayHits.forEach((hits, i) => { const n = steps.filter((s) => { const x = hits.get(h.ids.indexOf(s.id)); return x && x.on === s.on; }).length; if (n >= need) { days++; pw += dayW[i]; } });
  const usual = clockMedian(steps.map((s) => ({ v: s.usual, w: s.p })));
  const atMs = midnight(at) + usual * MIN + (usual < tod - 720 ? DAY : 0);
  return { ...name(steps, usual), at: atMs, steps, days, of, p: pw / W, later: atMs - now > 50 * MIN };
}

function name(steps: Step[], minute: number): Pick<Routine, "title" | "icon"> {
  const h = minute / 60, lights = steps.filter((s) => isLight(s.id)), music = steps.filter((s) => isSpeaker(s.id));
  if (steps.some((s) => s.id === NIGHT)) return { title: "Night", icon: "moon" };
  if (music.some((s) => s.on) && !lights.length) return { title: "Music", icon: "note" };
  if (lights.length && lights.every((s) => !s.on) && !music.some((s) => s.on)) return h >= 21 || h < 4 ? { title: "Lights out", icon: "moon" } : { title: "Lights off", icon: "walk" };
  if (lights.length && lights.every((s) => s.on)) return h >= 4 && h < 11 ? { title: "Morning", icon: "sun" } : h >= 17 || h < 4 ? { title: "Evening", icon: "bulb" } : { title: "Lights on", icon: "bulb" };
  if (!lights.length && music.length && music.every((s) => s.on)) return { title: "Usual volume", icon: "note" };
  return { title: "Your usual", icon: "sparkle" };
}

/** The best suggestion: what you usually do in the next hour, else the next thing within four hours (marked later). Null when nothing is usual. */
export function suggest(given: Habits | null | undefined, now: number, cur: Current): Routine | null {
  if (!given || !given.ev?.length) return null;
  const h = given.ev.some((e, i) => i > 0 && e[1] < given.ev[i - 1][1]) ? { ...given, ev: [...given.ev].sort((a, b) => a[1] - b[1]) } : given;     // the search below needs time order
  for (const off of [0, 30, 60, 90, 120, 180, 240]) { const r = windowAt(h, now, now + off * MIN, cur); if (r) return r; }
  return null;
}

/** One line for the card: "On 17 of the last 21 days, around 10:40 PM". */
export function evidence(r: Routine, fmt: (ms: number) => string): string {
  return `${r.days} of the last ${r.of} days, around ${fmt(r.at)}`;
}

// ---------- server side: Home Assistant history → the compact form ----------
type Row = { entity_id?: string; state: string; last_changed?: string; last_updated?: string; attributes?: Record<string, unknown> };
const onOf = (id: string, state: string): number | null => {
  if (state === "unavailable" || state === "unknown" || state === "") return null;
  if (isSpeaker(id)) return state === "playing" ? 1 : 0;
  return state === "on" ? 1 : state === "off" ? 0 : null;
};
const MUSIC_LIGHTS = "input_boolean.home_base_music_lights";

/** Turns /api/history/period answers (one list per entity; the first row names it) into the compact form.
 *  Light changes while music lights were on are dropped: those are the music brain, not you. */
export function compactHistory(lists: Row[][], from: number, to: number, volume: Row[][] = []): Habits {
  const ids: string[] = [], ev: [number, number, number, number][] = [];
  const idx = (id: string) => { let i = ids.indexOf(id); if (i < 0) { i = ids.length; ids.push(id); } return i; };
  const t = (r: Row) => Math.round(Date.parse(r.last_changed ?? r.last_updated ?? "") / 1000);
  const busy: [number, number][] = [];                                                 // music-lights on intervals (+90 s after)
  for (const list of lists) {
    const id = list[0]?.entity_id; if (!id || id !== MUSIC_LIGHTS) continue;
    let since: number | null = null;
    for (const r of list) { const x = t(r); if (!Number.isFinite(x)) continue; if (r.state === "on" && since == null) since = x; if (r.state !== "on" && since != null) { busy.push([since, x + 90]); since = null; } }
    if (since != null) busy.push([since, to]);
  }
  const quiet = (x: number) => !busy.some(([a, b]) => x >= a && x <= b);
  for (const list of lists) {
    const id = list[0]?.entity_id; if (!id || id === MUSIC_LIGHTS) continue;
    let prev: number | null = null; const i = idx(id);
    for (const r of list) {
      const x = t(r), on = onOf(id, r.state); if (!Number.isFinite(x) || on == null || x < from) { if (on != null) prev = on; continue; }
      if (on === prev && dom(id) !== "script") continue; prev = on;
      if (dom(id) === "light" && !quiet(x)) continue;
      ev.push([i, x, on, -1]);
    }
  }
  for (const list of volume) {
    const id = list[0]?.entity_id; if (!id || !isSpeaker(id)) continue;
    let last = -1; const i = idx(id);
    for (const r of list) {
      const v = Number(r.attributes?.volume_level), x = t(r), on = onOf(id, r.state);
      if (!Number.isFinite(v) || !Number.isFinite(x) || on !== 1) continue;
      const lv = Math.round(v * 100); if (Math.abs(lv - last) < 2) continue; last = lv;
      ev.push([i, x, 1, lv]);
    }
  }
  ev.sort((a, b) => a[1] - b[1]);
  return { ids, from, to, ev };
}
