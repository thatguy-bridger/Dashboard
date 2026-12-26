import test from "node:test";
import assert from "node:assert/strict";
import { alike, heldBy, holdStacks, matchAll, matchWords, runningScene, stackLights, stackName } from "./lightstacks.ts";
import { applyHome, overridesFor, setOpt } from "./predict.ts";
import type { Device, Home } from "./ha.ts";

const L = (id: string, x: Partial<Device> = {}): Device => ({ id: `light.${id}`, name: id, kind: "light", room: "Den", on: true, dimmable: true, brightness: 0.6, ...x });
const ids = (s: Device[][]) => s.map((g) => g.map((l) => l.name).join("+"));
const white = (k: number, x: Partial<Device> = {}) => ({ kelvin: k, kelvinRange: [2200, 6500] as [number, number], ...x });
const color = (h: number, s: number, x: Partial<Device> = {}) => ({ color: [h, s] as [number, number], supportsColor: true, ...x });

test("stacks: the same color and brightness stack; another brightness, color or off stands apart", () => {
  const all = [L("a", white(2700)), L("b", white(2700)), L("c", white(2700, { brightness: 0.7 })), L("d", white(4000)), L("e", color(24, 80)), L("f", { on: false }), L("g", white(2700, { on: false }))];
  assert.deepEqual(ids(stackLights(all)), ["a+b", "c", "d", "e", "f+g"]);
});
test("stacks: small differences in what lamps report still count as the same", () => {
  assert.ok(alike(L("a", white(2700, { brightness: 153 / 255 })), L("b", white(2732, { brightness: 0.61 }))));
  assert.ok(alike(L("a", color(359, 100)), L("b", color(3, 97))), "red either side of 0 degrees");
  assert.ok(alike(L("a", color(0, 2)), L("b", color(200, 3))), "nearly white: the hue doesn't matter");
  assert.ok(!alike(L("a", color(24, 90)), L("b", color(40, 85))), "orange and amber");
  assert.ok(!alike(L("a", white(2700)), L("b", white(3000))));
  assert.ok(!alike(L("a", { brightness: 0.5 }), L("b", { brightness: 0.55 })));
});
test("stacks: a warm white mixed from colors matches the same warm white from a white lamp", () => {
  assert.ok(alike(L("a", white(2700)), L("b", color(28.4, 65.7)))); assert.ok(!alike(L("a", white(2700)), L("b", color(28, 95))));
});
test("stacks: a plain dimmer and an on/off lamp never pass for a light whose color is known, or for each other", () => {
  assert.ok(!alike(L("a"), L("b", white(2700)))); assert.ok(alike(L("a"), L("b"))); assert.ok(!alike(L("a", { dimmable: false, brightness: undefined }), L("b", { brightness: 1 })));
});
test("stacks: a chain of small steps doesn't pull in lights that differ", () => {
  assert.deepEqual(ids(stackLights([L("a", { brightness: 0.5 }), L("b", { brightness: 0.525 }), L("c", { brightness: 0.55 })])), ["a+b", "c"]);
});
test("stacks: once together, a wobble at the edge doesn't part them, but a real change does", () => {
  const at = (b: number) => [L("a", { brightness: 0.5 }), L("b", { brightness: b })], was = [["light.a", "light.b"]];
  assert.deepEqual(ids(stackLights(at(0.54))), ["a", "b"]); assert.deepEqual(ids(stackLights(at(0.54), was)), ["a+b"]); assert.deepEqual(ids(stackLights(at(0.56), was)), ["a", "b"]);
});
test("stacks: held while a slider moves, with new values, and new or missing lights handled", () => {
  const now = [L("a", { brightness: 0.1 }), L("b"), L("new")];
  assert.deepEqual(ids(holdStacks(now, [["light.a", "light.b"], ["light.gone"]])), ["a+b", "new"]); assert.equal(holdStacks(now, [["light.a", "light.b"]])[0][0].brightness, 0.1);
});
test("stack names: one light, a pair, a whole room, everything", () => {
  const a = L("a"), b = L("b"), c = L("c", { room: "Hall" }), d = L("d", { room: "Hall" }), e = L("e"), all = [a, b, c, d, e];
  assert.deepEqual([[a], [a, c], [c, d], [a, b, c], all].map((s) => stackName(s, all)), ["a", "a + c", "Hall", "3 lights", "All lights"]);
});
test("set all: color and brightness together, only to lights that can show it, and then they stack", () => {
  const from = L("from", color(24.26, 80, { brightness: 0.45 })), all = [from, L("on", color(200, 90)), L("off", color(1, 1, { on: false })), L("lamp", white(2700)), L("dimmer")];
  const m = matchAll(from, all)!;
  assert.deepEqual(m, { ops: [{ op: "match", ids: ["light.on", "light.off"], h: 24.3, s: 80, pct: 45 }], cannot: ["lamp", "dimmer"], nearly: [] });
  assert.equal(matchWords(m), "lamp and dimmer can't show this color, so they stay as they are.");
  const home = { configured: true, reachable: true, away: false, musicLights: false, rooms: [], devices: all } as Home;
  const after = applyHome(home, setOpt({}, overridesFor(m.ops[0], home), 0))!;
  assert.deepEqual(ids(stackLights(after.devices)), ["from+on+off", "lamp", "dimmer"]);
});
test("set all from a white: color lights mix it, white lights stop at their own limit, and an old color doesn't linger", () => {
  const from = L("from", white(2200, { brightness: 1 })), all = [from, L("bar", color(200, 90)), L("cool", { kelvin: 4000, kelvinRange: [3000, 6500] }), L("plain")];
  const m = matchAll(from, all)!;
  assert.deepEqual(m.ops, [{ op: "match", ids: ["light.bar"], k: 2200, pct: 100 }, { op: "match", ids: ["light.cool"], k: 3000, pct: 100 }]); assert.deepEqual([m.cannot, m.nearly], [["plain"], ["cool"]]);
  const home = { configured: true, reachable: true, away: false, musicLights: false, rooms: [], devices: all } as Home;
  assert.deepEqual(ids(stackLights(applyHome(home, setOpt({}, overridesFor(m.ops[0], home), 0))!.devices)), ["from+bar", "cool", "plain"]);
});
test("set all: a light that is off or doesn't say its color has nothing to copy", () => {
  assert.equal(matchAll(L("a"), [L("a"), L("b")]), null); assert.equal(matchAll(L("a", white(2700, { on: false })), []), null);
});
test("running: music lights hold only the lights they follow, and only while a song plays; a running script holds them all", () => {
  const on = { musicLights: true }, st = { on: true, lights: [{ id: "light.a", name: "a", mode: "art" }, { id: "light.b", name: "b", mode: "leave" }] };
  const r = runningScene(on, st, true); assert.equal(r?.title, "Music lights are running"); assert.deepEqual([heldBy(r, "light.a"), heldBy(r, "light.b"), heldBy(r, "light.c")], [true, false, false]); assert.deepEqual(r?.stop, { op: "musicLights", on: false });
  assert.equal(runningScene(on, st, false), null); assert.equal(runningScene({ musicLights: false }, st, true), null); assert.ok(heldBy(runningScene(on, null, true), "light.c"));
  const n = runningScene({ musicLights: false, running: ["night"] }, null, false); assert.equal(n?.title, "Night is running"); assert.ok(heldBy(n, "light.b")); assert.deepEqual(n?.stop, { op: "stopScene", name: "night" });
});
