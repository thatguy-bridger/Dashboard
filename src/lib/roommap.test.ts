import test from "node:test";
import assert from "node:assert/strict";
import { dotsOf, drawAt, feet, landing, placeNames, placesOf, standingOn, type Tag } from "./roommap.ts";
import type { RoomSound } from "./console.ts";

const room: RoomSound = { w: 4.6, d: 3.4, cols: 1, rows: 1, speakers: ["A"], at: [], pin: { x: 0, y: 0 }, grid: [{ master: 0.3, cells: [[0.3]] }],
  markers: [{ name: "Bed", kind: "bed", x: 2.1, y: 0.5 }, { name: "Chair 1", kind: "chair", x: 4.4, y: 1.5 }],
  spots: [{ name: "Bed", x: 2, y: 0.15 }, { name: "Open floor", x: 4.45, y: 1.55 }, { name: "Window", x: 1, y: 3 }] };

test("places: markers, and saved spots only when they aren't at one already", () => {
  assert.deepEqual(placesOf(room).map((p) => [p.name, p.kind, p.tuned]), [["Bed", "bed", true], ["Chair 1", "chair", true], ["Window", "other", true]]);
});
test("the pin: pulled onto a place when close, wider for a tap, never through a wall", () => {
  const ps = placesOf(room);
  assert.deepEqual(landing(room, ps, 4.3, 1.45), { x: 4.4, y: 1.5, on: ps[1] }); assert.equal(landing(room, ps, 4.1, 1.5).on, null); assert.equal(landing(room, ps, 4.1, 1.5, 0.35).on, ps[1]);
  assert.deepEqual(landing(room, [], 9, -2), { x: 4.6, y: 0, on: null }); assert.equal(standingOn(ps, { x: 1, y: 3 })?.name, "Window"); assert.equal(standingOn(ps, { x: 1.1, y: 3 }), null);
});
test("names: under the icon, moved when something is in the way, always inside the walls", () => {
  const box = (t: Tag, s: { x: number; y: number }) => ({ l: s.x - t.w / 2, r: s.x + t.w / 2, t: s.y - t.h / 2, b: s.y + t.h / 2 });
  const tags: Tag[] = [{ key: "spk", x: 33, y: 3.8, r: 2.1, w: 11, h: 2 }, { key: "bed", x: 33, y: 8.4, r: 1.7, w: 4, h: 2 }, { key: "corner", x: 1, y: 49, r: 1.7, w: 9, h: 2 }];
  const at = placeNames(tags, 70, 50), bs = tags.map((t) => box(t, at[t.key]));
  bs.forEach((b, i) => { assert.ok(b.l >= 0 && b.r <= 70 && b.t >= 0 && b.b <= 50, tags[i].key); tags.forEach((o) => assert.ok(b.r <= o.x - o.r || b.l >= o.x + o.r || b.b <= o.y - o.r || b.t >= o.y + o.r, `${tags[i].key} on ${o.key}`)); });
  assert.equal(at.bed.y > 8.4, true); assert.notEqual(at.spk.x, 33);
});
test("icons: inside the walls, and a speaker by the desk moves over a little so both show", () => {
  const r = { speaker: 2.15, place: 1.65 }, d = drawAt([{ x: 50, y: 45.3 }, { x: 0, y: 20 }], [{ x: 47, y: 45 }, { x: 65, y: 0 }], 65, 47, r);
  assert.ok(Math.abs(d.speakers[1].x - 2.45) < 1e-9 && d.speakers[1].y === 20); assert.ok(Math.abs(d.places[1].x - 63.05) < 1e-9 && Math.abs(d.places[1].y - 1.95) < 1e-9);
  assert.ok(Math.hypot(d.speakers[0].x - d.places[0].x, d.speakers[0].y - d.places[0].y) >= 3.8); assert.ok(Math.hypot(d.speakers[0].x - 50, d.speakers[0].y - 45.3) < 2);
});
test("dots: 22 across in the room's own ratio, none under a name", () => {
  assert.equal(dotsOf(4.4, 3.4, []).length, 22 * 17); assert.ok(dotsOf(4.4, 3.4, [{ l: 0, r: 2.2, t: 0, b: 3.4 }]).every((p) => p.x > 2.2));
});
test("lengths in feet and inches", () => { assert.equal(feet(4.6266), "15 ft 2 in"); assert.equal(feet(3.048), "10 ft"); });

test("names: a speaker in a corner with a chair above it puts its name off to one side, not over the chair", () => {
  const n = placeNames([{ key: "s", x: 46, y: 38.5, r: 2.15, w: 10.4, h: 1.9, low: true }, { key: "c", x: 43.6, y: 35.2, r: 1.65, w: 6, h: 1.9 }], 57, 41);
  const clear = Math.abs(n.s.x - 43.6) >= 5.2 + 1.65 || Math.abs(n.s.y - 35.2) >= 0.95 + 1.65;
  assert.ok(clear, `${n.s.x} ${n.s.y}`); assert.ok(n.s.x - 5.2 >= 0 && n.s.x + 5.2 <= 57 && n.s.y + 0.95 <= 41);
});
