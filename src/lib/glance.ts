// The glance screen: what to wear today, and which events to show (today, or tomorrow once the evening comes).
// Pure: no React, no I/O, so it can be unit-tested (node --test src/lib/glance.test.ts).
import type { Ev } from "./scenes.ts";

export type Hour = { t: number; temp: number; code: number; pop: number; wind: number; precip: number };

const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const STORM = new Set([95, 96, 99]);
const hourOf = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric" }).replace(":00", "");

export type Wear = { headline: string; detail: string; tags: string[]; low: number; high: number };

/** What to wear for the hours you're out (from `from` until `until`, default 9 PM): the coldest hour decides the layer, rain or snow add to it. */
export function wearHint(hours: Hour[], from: number, until?: number, label = "today"): Wear | null {
  const end = until ?? (() => { const d = new Date(from); d.setHours(21, 0, 0, 0); return d.getTime() > from + 3 * 3600000 ? d.getTime() : from + 12 * 3600000; })();
  const span = hours.filter((h) => h.t > from - 3600000 && h.t <= end && Number.isFinite(h.temp));
  if (!span.length) return null;
  const temps = span.map((h) => h.temp);
  const low = Math.min(...temps), high = Math.max(...temps);
  const cold = low;
  const headline = cold < 25 ? "Heavy coat, hat and gloves" : cold < 38 ? "Winter coat" : cold < 50 ? "Jacket" : cold < 60 ? "Hoodie or light jacket" : cold < 70 ? "Long sleeves" : high >= 80 ? "Shorts weather" : "T-shirt weather";
  const tags: string[] = [];
  const wet = span.find((h) => h.pop >= 50 || h.precip >= 0.02);
  const snow = span.find((h) => SNOW.has(h.code) && (h.pop >= 30 || h.precip > 0));
  const storm = span.find((h) => STORM.has(h.code));
  const windy = span.find((h) => h.wind >= 20);
  if (snow) tags.push("boots");
  else if (wet) tags.push("umbrella");
  if (storm) tags.push("storms");
  if (windy) tags.push("windy");
  const parts: string[] = [];
  const hottest = span.find((h) => h.temp === high)!;
  const coldest = span.find((h) => h.temp === low)!;
  if (high - low >= 15) parts.push(coldest.t <= hottest.t ? `${Math.round(low)}° ${label === "today" ? "now" : "early"}, ${Math.round(high)}° by ${hourOf(hottest.t)}: layers` : `${Math.round(high)}° now, down to ${Math.round(low)}° by ${hourOf(coldest.t)}`);
  else parts.push(`${Math.round(low)}° to ${Math.round(high)}° ${label}`);
  if (snow) parts.push(snow.t <= from ? "snowing now" : `snow from ${hourOf(snow.t)}`);
  else if (wet) parts.push(wet.t <= from ? `wet now, ${Math.round(wet.pop)}%` : `rain from ${hourOf(wet.t)}`);
  if (windy && !snow && !wet) parts.push(`gusty around ${hourOf(windy.t)}`);
  return { headline: headline + (tags.includes("boots") ? " and boots" : tags.includes("umbrella") ? " and an umbrella" : ""), detail: parts.join(" · "), tags, low, high };
}

/** A few hours to draw as a strip: every `step` hours from the current hour, `count` of them. */
export function hourStrip<T extends { t: number }>(hours: T[], now: number, count = 7, step = 2): T[] {
  const start = hours.findIndex((h) => h.t > now - 3600000);
  if (start < 0) return [];
  const out: T[] = [];
  for (let i = start; i < hours.length && out.length < count; i += step) out.push(hours[i]);
  return out;
}

const dayStart = (t: number, plus = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime(); };

/** Events still ahead (or happening) today, and tomorrow's. */
export function splitDays(events: Ev[], now: number) {
  const t0 = dayStart(now, 1), t1 = dayStart(now, 2);
  const today = events.filter((e) => e.end * 1000 > now && e.start * 1000 < t0);
  const tomorrow = events.filter((e) => e.start * 1000 >= t0 && e.start * 1000 < t1);
  return { today, tomorrow };
}

/** The evening turns the screen toward tomorrow: after `fromHour` (default 6 PM), or earlier once nothing timed is left today. */
export function lookingAhead(events: Ev[], now: number, fromHour = 18): boolean {
  const h = new Date(now).getHours();
  const { today } = splitDays(events, now);
  const timedLeft = today.filter((e) => !e.allDay).length;
  return h >= fromHour ? timedLeft <= 1 : h >= 15 && timedLeft === 0;
}
