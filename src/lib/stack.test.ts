import test from "node:test";
import assert from "node:assert/strict";
import { stackCards } from "./stack.ts";

test("the queue fills the stack, the playing song and repeats left out", () => {
  const s = stackCards({ trackId: "a", track: "A", queue: [{ id: "a", track: "A" }, { id: "b", track: "B", artist: "x" }, { id: "b", track: "B" }, { id: "c", track: "C" }] });
  assert.deepEqual(s.map((x) => x.id), ["b", "c"]);
  assert.equal(s[0].artist, "x");
});

test("without a queue the next song stands alone; nothing known, an empty stack", () => {
  assert.deepEqual(stackCards({ trackId: "a", next: { id: "n", track: "N" } }).map((x) => x.track), ["N"]);
  assert.deepEqual(stackCards(null), []);
});
