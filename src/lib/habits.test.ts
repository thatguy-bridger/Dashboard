import test from "node:test";
import assert from "node:assert/strict";
import { compactHistory, suggest, NIGHT, type Habits } from "./habits.ts";

// four weeks of a made-up life: music at about 5:30 PM at 35%, the lamp on at 7 PM, Night at about 10:40 PM; weekends sleep in
const at = (daysAgo: number, h: number, m: number, base: Date) => { const d = new Date(base); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return Math.round(d.getTime() / 1000); };
function life(base: Date, days = 28): Habits {
  const ids = ["light.lamp", "light.ceiling", "media_player.speakers", NIGHT];
  const ev: [number, number, number, number][] = [];
  for (let k = 1; k <= days; k++) {
    const jitter = (k * 7) % 11 - 5;
    ev.push([2, at(k, 17, 30 + jitter, base), 1, 35]);
    ev.push([0, at(k, 19, 0 + jitter, base), 1, -1]);
    ev.push([1, at(k, 19, 2 + jitter, base), 1, -1]);
    if (k % 7 !== 3) ev.push([3, at(k, 22, 40 + jitter, base), 1, -1], [0, at(k, 22, 41 + jitter, base), 0, -1], [1, at(k, 22, 41 + jitter, base), 0, -1], [2, at(k, 22, 41 + jitter, base), 0, -1]);
  }
  ev.sort((a, b) => a[1] - b[1]);
  return { ids, from: at(days + 1, 0, 0, base), to: Math.round(base.getTime() / 1000), ev };
}
const base = (h: number, m: number) => { const d = new Date(2026, 11, 16, h, m, 0, 0); return d; };
const cur = (o: Partial<Record<string, { on: boolean; level?: number }>> = {}) => ({ "light.lamp": { on: false }, "light.ceiling": { on: false }, "media_player.speakers": { on: false, level: 0.2 }, ...o }) as Record<string, { on: boolean; level?: number }>;

test("habits: 10:30 PM with the lights on suggests Night, around 10:40, most days", () => {
  const now = base(22, 30), r = suggest(life(now), now.getTime(), cur({ "light.lamp": { on: true }, "light.ceiling": { on: true } }));
  assert.ok(r); assert.equal(r!.title, "Night"); assert.deepEqual(r!.steps.map((s) => s.id), [NIGHT]);
  const d = new Date(r!.at); assert.equal(d.getHours(), 22); assert.ok(Math.abs(d.getMinutes() - 40) <= 3, String(d.getMinutes()));
  assert.ok(r!.days >= 20 && r!.of >= 25, `${r!.days}/${r!.of}`); assert.equal(r!.later, false);
});
test("habits: 5:20 PM suggests the music at its usual volume", () => {
  const now = base(17, 20), r = suggest(life(now), now.getTime(), cur());
  assert.ok(r); assert.equal(r!.title, "Music"); assert.equal(r!.steps[0].id, "media_player.speakers"); assert.equal(r!.steps[0].level, 0.35);
});
test("habits: what's already the case is never suggested", () => {
  const now = base(17, 20), r = suggest(life(now), now.getTime(), cur({ "media_player.speakers": { on: true, level: 0.36 } }));
  assert.ok(!r || r.title !== "Music" || r.later, JSON.stringify(r));
});
test("habits: 6:45 PM suggests the evening lights", () => {
  const now = base(18, 45), r = suggest(life(now), now.getTime(), cur({ "media_player.speakers": { on: true, level: 0.35 } }));
  assert.ok(r); assert.equal(r!.title, "Evening"); assert.deepEqual(r!.steps.map((s) => s.id).sort(), ["light.ceiling", "light.lamp"]);
});
test("habits: a quiet stretch looks ahead and marks it later", () => {
  const now = base(15, 0), r = suggest(life(now), now.getTime(), cur());
  assert.ok(r); assert.equal(r!.title, "Music"); assert.equal(r!.later, true);
});
test("habits: under a week of history makes no guesses", () => {
  const now = base(22, 30), r = suggest(life(now, 4), now.getTime(), cur({ "light.lamp": { on: true } }));
  assert.equal(r, null);
});
test("habits: compact history keeps real changes, drops repeats and the music brain's light changes", () => {
  const iso = (s: number) => new Date(s * 1000).toISOString();
  const h = compactHistory([
    [{ entity_id: "input_boolean.home_base_music_lights", state: "off", last_changed: iso(1000) }, { state: "on", last_changed: iso(2000) }, { state: "off", last_changed: iso(3000) }],
    [{ entity_id: "light.lamp", state: "off", last_changed: iso(1100) }, { state: "on", last_changed: iso(1200) }, { state: "on", last_changed: iso(1300) }, { state: "off", last_changed: iso(2500) }, { state: "unavailable", last_changed: iso(2600) }, { state: "on", last_changed: iso(4000) }],
  ], 1000, 5000, [[{ entity_id: "media_player.sp", state: "playing", last_changed: iso(1500), attributes: { volume_level: 0.3 } }, { entity_id: "media_player.sp", state: "playing", last_changed: iso(1600), attributes: { volume_level: 0.305 } }, { entity_id: "media_player.sp", state: "playing", last_changed: iso(1700), attributes: { volume_level: 0.5 } }]]);
  assert.deepEqual(h.ids, ["light.lamp", "media_player.sp"]);
  assert.deepEqual(h.ev, [[0, 1100, 0, -1], [0, 1200, 1, -1], [1, 1500, 1, 30], [1, 1700, 1, 50], [0, 4000, 1, -1]]);
});
test("habits: the first change counts, so lights that go on at 7 and off at 7:45 still suggest Morning at 6:50", () => {
  const now = base(6, 50), ids = ["light.kitchen"], ev: [number, number, number, number][] = [];
  for (let k = 1; k <= 28; k++) ev.push([0, at(k, 7, 0, now), 1, -1], [0, at(k, 7, 45, now), 0, -1]);
  const r = suggest({ ids, from: at(29, 0, 0, now), to: Math.round(now.getTime() / 1000), ev }, now.getTime(), { "light.kitchen": { on: false } });
  assert.ok(r); assert.equal(r!.title, "Morning"); assert.equal(new Date(r!.at).getHours(), 7);
});
