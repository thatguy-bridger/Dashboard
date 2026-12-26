import test from "node:test";
import assert from "node:assert/strict";
import { spread, masterOf, planOf, stepWords, whenWords, glowOf, moodOps, moodNow, currentOf } from "./console.ts";
import { NIGHT, type Routine } from "./habits.ts";
import type { Device } from "./ha.ts";

const L = (id: string, name: string, on: boolean, extra: Partial<Device> = {}): Device => ({ id: `light.${id}`, name, kind: "light", room: "Bedroom", on, dimmable: true, brightness: 0.6, ...extra });
const S = (id: string, name: string, playing: boolean, volume: number): Device => ({ id: `media_player.${id}`, name, kind: "media", room: "Speakers", on: true, dimmable: false, playing, volume });
const devs = [L("lamp", "Lamp", true, { kelvinRange: [2200, 6500], kelvin: 2700 }), L("bar", "Light bar", true, { color: [24, 80] }), L("led", "LED strip", true, { dimmable: false }), S("audio", "Nest Audio", true, 0.4), S("mini", "Nest Mini", true, 0.2)];
const R = (steps: Routine["steps"]): Routine => ({ title: "x", icon: "sparkle", at: 0, steps, days: 10, of: 12, p: 0.8, later: false });

test("console: the master keeps the balance between speakers", () => {
  assert.equal(masterOf([0.4, 0.2]), 0.4); assert.deepEqual(spread([0.4, 0.2], 0.8), [0.8, 0.4]); assert.deepEqual(spread([0.4, 0.2], 0), [0, 0]);
  assert.deepEqual(spread([0, 0], 0.3), [0.3, 0.3]); assert.deepEqual(spread([0.5, 0.25], 1), [1, 0.5]); assert.deepEqual(spread([], 0.5), []);
});
test("console: Night goes out as the Night script and the lights it covers aren't sent again", () => {
  const ops = planOf(R([{ id: NIGHT, on: true, p: 0.9, usual: 1300 }]), devs, true);
  assert.deepEqual(ops, [{ kind: "act", body: { op: "scene", name: "night" } }]);
});
test("console: lights are grouped, music starts once through Permuta, then each speaker's volume", () => {
  const ops = planOf(R([{ id: "light.lamp", on: false, p: 0.8, usual: 1 }, { id: "light.bar", on: false, p: 0.8, usual: 1 }, { id: "media_player.audio", on: true, level: 0.35, p: 0.7, usual: 1 }, { id: "light.gone", on: true, p: 1, usual: 1 }]), devs, false);
  assert.deepEqual(ops, [{ kind: "act", body: { op: "many", ids: ["light.lamp", "light.bar"], on: false } }, { kind: "music", cmd: { action: "play" } }, { kind: "act", body: { op: "volume", id: "media_player.audio", level: 0.35 } }]);
});
test("console: steps read as short phrases", () => {
  assert.deepEqual(stepWords(R([{ id: "light.lamp", on: false, p: 1, usual: 1 }, { id: "media_player.audio", on: true, level: 0.35, p: 1, usual: 1 }]), devs), ["Lamp off", "Nest Audio 35%"]);
  assert.deepEqual(stepWords(R([{ id: "light.a", on: true, p: 1, usual: 1 }, { id: "light.b", on: true, p: 1, usual: 1 }, { id: "light.c", on: true, p: 1, usual: 1 }]), devs), ["3 lights on"]);
});
test("console: when words", () => {
  const n = 1e12; assert.equal(whenWords(n + 2 * 6e4, n), "Now"); assert.equal(whenWords(n + 12 * 6e4, n), "In 12 min"); assert.equal(whenWords(n + 150 * 6e4, n), "In 2.5 h"); assert.equal(whenWords(n - 40 * 6e4, n), "Usually by now");
});
test("console: a dark room has no glow; lit lights glow in their own colours", () => {
  assert.equal(glowOf([L("a", "A", false)]), null); assert.match(glowOf(devs.slice(0, 2))!, /^linear-gradient\(90deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
});
test("console: moods set brightness and warmth; Off leaves LED strips; the current mood is recognised", () => {
  assert.deepEqual(moodOps("off", devs), [{ op: "many", ids: ["light.lamp", "light.bar"], on: false }]);
  assert.deepEqual(moodOps("warm", devs), [{ op: "brightness", ids: ["light.lamp", "light.bar"], pct: 60 }, { op: "kelvin", ids: ["light.lamp"], k: 2700 }]);
  assert.equal(moodNow(devs.slice(0, 2)), "warm"); assert.equal(moodNow([L("a", "A", false)]), "off"); assert.equal(moodNow([L("a", "A", true, { brightness: 0.4 })]), null);
});
test("console: current state for the habits engine (speakers count as on only when playing)", () => {
  assert.deepEqual(currentOf(devs.slice(2)), { "light.led": { on: true }, "media_player.audio": { on: true, level: 0.4 }, "media_player.mini": { on: true, level: 0.2 } });
});

test("speakers: Bridger's Speakers is the main one though Bedroom sorts first, then its speakers once each (no second Bedroom)", async () => {
  const { speakerRows } = await import("./console.ts");
  const m = (id: string, name: string, volume?: number) => ({ id: `media_player.${id}`, name, kind: "media" as const, room: "Speakers", on: true, dimmable: false, volume });
  const all = [m("bedroom_2", "Bedroom"), m("bedroom", "Bedroom", 0.2), m("bridger_s_speakers", "Bridger's Speakers", 0.3), m("den_tv", "Den TV", 0.5), m("nest_audio_1", "Nest Audio 1", 0.3), m("nest_mini", "Nest Mini", 0.4)];
  const show = (s: ReturnType<typeof speakerRows>) => [s.main?.name, s.members.map((d) => d.id.slice(13)), s.others.map((d) => d.id.slice(13))];
  assert.deepEqual(show(speakerRows(all, all, ["Nest Audio 1", "Nest Mini", "Bedroom", "Nest Audio 2"])), ["Bridger's Speakers", ["nest_audio_1", "nest_mini", "bedroom"], ["den_tv"]]);
  assert.deepEqual(show(speakerRows(all, [all[0], all[1]], [])), ["Bridger's Speakers", [], ["bedroom"]], "the main one shows even when only Bedroom is picked");
  assert.deepEqual(show(speakerRows(all.slice(0, 2), all.slice(0, 2), ["Bedroom"])), [undefined, ["bedroom"], []], "Bedroom never stands in for the group");
});

test("speakers: of two Bedrooms that both report a volume, the one the music is on gets the slider", async () => {
  const { speakerRows } = await import("./console.ts");
  const m = (id: string, o: object) => ({ id: `media_player.${id}`, name: "Bedroom", kind: "media" as const, room: "Speakers", on: true, dimmable: false, ...o });
  const got = (...all: ReturnType<typeof m>[]) => speakerRows(all, all.slice(0, 1), ["Bedroom"]).members.map((d) => d.id.slice(13));
  assert.deepEqual(got(m("bedroom_2", { volume: 0.28, playing: false }), m("bedroom_3", { volume: 0.279, playing: true })), ["bedroom_3"]);
  assert.deepEqual(got(m("bedroom_2", { volume: 0.28 }), m("bedroom_3", { volume: 0.279, playing: false, title: "A song" })), ["bedroom_3"], "paused: still the one with the song");
  assert.deepEqual(got(m("bedroom_2", { volume: 0.28 }), m("bedroom_3", { playing: true })), ["bedroom_2"], "no volume to move: the other one");
});

test("room levels: nearest cell, between the masters", async () => {
  const { roomLevels } = await import("./console.ts");
  const r = { w: 2, d: 1, cols: 2, rows: 1, speakers: ["A", "B"], at: [], markers: [], spots: [], pin: { x: 0, y: 0 }, grid: [{ master: 0.2, cells: [[0.1, 0.3], [0.3, 0.1]] }, { master: 0.4, cells: [[0.2, 0.6], [0.6, 0.2]] }] };
  assert.deepEqual(roomLevels(r, 0.2, 0.5, 0.3), { A: 0.15, B: 0.45 });
  assert.deepEqual(roomLevels(r, 1.8, 0.5, 0.2), { A: 0.3, B: 0.1 });
});

test("room balance: with a speaker away the others keep their share and the loudness they had, wherever the pin goes", async () => {
  const { roomBalance } = await import("./console.ts");
  const cells = (m: number) => [[m, m * 1.5, m * 0.5], [m * 0.6, m * 0.9, m * 1.5]];
  const r = { w: 2, d: 1, cols: 2, rows: 1, speakers: ["A", "B", "C"], at: [], markers: [], spots: [], pin: { x: 0, y: 0 }, grid: [0.15, 0.3, 0.5].map((m) => ({ master: m, cells: cells(m) })) };
  assert.deepEqual(roomBalance(r, 0.2, 0.5, 0.3, ["A", "B", "C"]), { A: 0.3, B: 0.45, C: 0.15 });
  for (const x of [0.2, 1.8]) { const l = roomBalance(r, x, 0.5, 0.3, ["A", "B"]); assert.ok(Math.abs((l.A + l.B) / 2 - 0.3) <= 0.01, `${x}: ${l.A} ${l.B}`); assert.ok(Math.abs(l.B / l.A - 1.5) < 0.06); }
  assert.deepEqual(roomBalance(r, 0.2, 0.5, 0, ["A"]), { A: 0 });
});

test("plain name: the serial number goes, ordinary names stay", async () => {
  const { plainName } = await import("./console.ts");
  assert.equal(plainName("Outdoor Plug 7C78B27301C2 Plug 4"), "Outdoor Plug 4"); assert.equal(plainName("Plug 1"), "Plug 1"); assert.equal(plainName("Smart Ceiling Fan"), "Smart Ceiling Fan"); assert.equal(plainName("7C78B27301C2"), "7C78B27301C2");
});
