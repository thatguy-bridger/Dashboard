import test from "node:test";
import assert from "node:assert/strict";
import { hourStrip, lookingAhead, splitDays, wearHint, type Hour } from "./glance.ts";

const at = (hh: number, mm = 0) => new Date(2026, 11, 7, hh, mm).getTime();
const day = (temps: number[], over: (i: number) => Partial<Hour> = () => ({})): Hour[] =>
  temps.map((temp, i) => ({ t: at(0) + i * 3600000, temp, code: 0, pop: 0, wind: 5, precip: 0, ...over(i) }));
const ev = (title: string, start: number, mins = 50, extra: object = {}) => ({ title, start: start / 1000, end: start / 1000 + mins * 60, ...extra });

test("the coldest hour you're out decides the layer", () => {
  const cold = day(Array.from({ length: 24 }, (_, i) => (i < 7 ? 15 : i < 12 ? 30 : 34)));
  assert.equal(wearHint(cold, at(7))!.headline, "Winter coat");
  const mild = day(Array.from({ length: 24 }, () => 66));
  assert.equal(wearHint(mild, at(7))!.headline, "Long sleeves");
  const hot = day(Array.from({ length: 24 }, (_, i) => (i < 12 ? 72 : 88)));
  assert.equal(wearHint(hot, at(7))!.headline, "Shorts weather");
  assert.equal(wearHint(day(Array(24).fill(20)), at(7))!.headline, "Heavy coat, hat and gloves");
});

test("hours before you leave don't count; the night after 9 PM doesn't either", () => {
  const h = day(Array.from({ length: 24 }, (_, i) => (i < 6 || i > 21 ? 10 : 55)));
  assert.equal(wearHint(h, at(8))!.headline, "Hoodie or light jacket");
});

test("rain adds an umbrella, snow adds boots, and the time is named", () => {
  const rain = day(Array(24).fill(55), (i) => (i >= 16 ? { pop: 80 } : {}));
  const r = wearHint(rain, at(7))!;
  assert.match(r.headline, /umbrella/);
  assert.ok(r.tags.includes("umbrella"));
  assert.match(r.detail, /rain from 4/i);
  const snow = day(Array(24).fill(28), (i) => (i >= 10 ? { code: 73, pop: 70, precip: 0.1 } : {}));
  const s = wearHint(snow, at(7))!;
  assert.match(s.headline, /boots/);
  assert.ok(!s.tags.includes("umbrella"));
  assert.match(s.detail, /snow from 10/i);
});

test("a big swing says layers and when it warms up", () => {
  const h = day(Array.from({ length: 24 }, (_, i) => (i <= 8 ? 30 : i <= 14 ? 30 + (i - 8) * 4 : 54)));
  const w = wearHint(h, at(7))!;
  assert.match(w.detail, /30° now, 54° by 2/);
  assert.match(w.detail, /layers/);
});

test("no hours, no hint", () => { assert.equal(wearHint([], at(7)), null); });

test("the hour strip starts at the current hour and steps", () => {
  const h = day(Array.from({ length: 24 }, (_, i) => i));
  const s = hourStrip(h, at(7, 30), 4, 2);
  assert.deepEqual(s.map((x) => x.temp), [7, 9, 11, 13]);
});

test("today and tomorrow split at midnight; an event in progress counts as today", () => {
  const evs = [ev("Now", at(9, 30), 60), ev("Later", at(15)), ev("Tomorrow", at(9) + 864e5), ev("Next week", at(9) + 5 * 864e5)];
  const s = splitDays(evs, at(10));
  assert.deepEqual(s.today.map((e) => e.title), ["Now", "Later"]);
  assert.deepEqual(s.tomorrow.map((e) => e.title), ["Tomorrow"]);
});

test("the evening looks ahead to tomorrow", () => {
  assert.equal(lookingAhead([], at(19)), true);
  assert.equal(lookingAhead([ev("Dinner", at(19, 30)), ev("Game", at(20, 30))], at(19)), false);
  assert.equal(lookingAhead([], at(10)), false);
  assert.equal(lookingAhead([], at(16)), true);
});

test("tomorrow's hint says tomorrow", () => {
  assert.match(wearHint(day(Array(24).fill(40)), at(7), undefined, "tomorrow")!.detail, /tomorrow/);
});
