import test from "node:test";
import assert from "node:assert/strict";
import { UP, stackCards, upHeight, upPlace } from "./stack.ts";

test("the queue fills the stack, the playing song and repeats left out", () => {
  const s = stackCards({ trackId: "a", track: "A", queue: [{ id: "a", track: "A" }, { id: "b", track: "B", artist: "x" }, { id: "b", track: "B" }, { id: "c", track: "C" }] });
  assert.deepEqual(s.map((x) => x.id), ["b", "c"]);
  assert.equal(s[0].artist, "x");
});

test("without a queue the next song stands alone; nothing known, an empty stack", () => {
  assert.deepEqual(stackCards({ trackId: "a", next: { id: "n", track: "N" } }).map((x) => x.track), ["N"]);
  assert.deepEqual(stackCards(null), []);
});

test("the next song is in front and full size; the rest get smaller and sit behind, lower down", () => {
  assert.deepEqual(upPlace(0), { x: 0, y: 0, scale: 1, opacity: 1, z: 50 });
  for (let i = 1; i < UP.shown; i++) {
    const a = upPlace(i - 1), b = upPlace(i);
    assert.ok(b.scale < a.scale && b.z < a.z, `slot ${i} is smaller and behind`);
    assert.ok(b.y + b.scale > a.y + a.scale, `slot ${i} shows below the one in front`);
    assert.ok(b.y > a.y, `slot ${i} starts lower`);
    assert.ok(Math.abs(b.x + b.scale / 2 - 0.5) < 1e-9, `slot ${i} is centred under the front card`);
    assert.equal(b.opacity, 1, `slot ${i} is solid, not see-through`);
  }
});

test("each card behind shows a strip of its cover of the same share of its size", () => {
  for (let i = 1; i < UP.shown; i++) {
    const a = upPlace(i - 1), b = upPlace(i);
    assert.ok(Math.abs((b.y + b.scale) - (a.y + a.scale) - b.scale * UP.strip) < 1e-9);
  }
});

test("past the last slot a card waits hidden behind it; a card on its way out is hidden too", () => {
  const last = upPlace(UP.shown - 1), past = upPlace(UP.shown);
  assert.equal(past.opacity, 0);
  assert.equal(past.y + past.scale, last.y + last.scale);
  assert.equal(upPlace(-1).opacity, 0);
});

test("the column's height covers every shown card", () => {
  assert.equal(upHeight(0), 0);
  assert.equal(upHeight(1), 1);
  assert.ok(upHeight(6) > 2 && upHeight(6) < 3);
  assert.equal(upHeight(9), upHeight(6));
});
