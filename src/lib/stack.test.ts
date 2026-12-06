import test from "node:test";
import assert from "node:assert/strict";
import { changeLength, changeSteps, CHANGE, stackCards, stackPlace } from "./stack.ts";

test("the queue fills the stack, the playing song and repeats left out", () => {
  const s = stackCards({ trackId: "a", track: "A", queue: [{ id: "a", track: "A" }, { id: "b", track: "B", artist: "x" }, { id: "b", track: "B" }, { id: "c", track: "C" }] });
  assert.deepEqual(s.map((x) => x.id), ["b", "c"]);
  assert.equal(s[0].artist, "x");
});

test("without a queue the next song stands alone; nothing known, an empty stack", () => {
  assert.deepEqual(stackCards({ trackId: "a", next: { id: "n", track: "N" } }).map((x) => x.track), ["N"]);
  assert.deepEqual(stackCards(null), []);
});

test("the front card stands alone; the rest shrink and tuck tightly behind; far ones fade", () => {
  const f = stackPlace(0, 100), one = stackPlace(1, 100), two = stackPlace(2, 100), three = stackPlace(3, 100), far = stackPlace(6, 100);
  assert.equal(f.x, 0); assert.equal(f.scale, 1);
  assert.ok(one.scale < 1 && one.z < f.z);
  assert.ok(three.x - two.x < one.x / 2);
  assert.equal(far.opacity, 0);
  assert.ok(stackPlace(-1, 100).x < 0 && stackPlace(-1, 100).opacity === 1);
});

test("a song change scrolls as many cards as the new song was from the front; an unknown song is a jump", () => {
  const before = [{ id: "b", track: "B", artist: "" }, { id: "c", track: "C", artist: "" }];
  assert.equal(changeSteps(before, "b"), 0);
  assert.equal(changeSteps(before, "c"), 1);
  assert.equal(changeSteps(before, "z"), -1);
});

test("the change is timed to overlap: the cover opens while the stack finishes scrolling, the words come in as it lands", () => {
  assert.ok(CHANGE.genieAt < CHANGE.scroll && CHANGE.genieAt > CHANGE.heroOut);
  assert.ok(CHANGE.metaAt > CHANGE.genieAt && CHANGE.metaAt + CHANGE.meta <= changeLength() + 100);
  assert.ok(changeLength() <= 1600);
});
