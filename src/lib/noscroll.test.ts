import test from "node:test";
import assert from "node:assert/strict";
import { contain, largestFit } from "./noscroll.ts";

test("largest fit: full size when it fits, else the largest that does, and the last one tried is the answer", () => {
  assert.equal(largestFit(() => true), 1);
  let last = 0; const k = largestFit((s) => { last = s; return s <= 0.8; });
  assert.ok(k <= 0.8 && k > 0.78, `${k}`); assert.equal(last, k);
  last = 0; assert.equal(largestFit((s) => { last = s; return false; }, 0.5), 0.5); assert.equal(last, 0.5);
});
test("contain: the room keeps its shape, limited by width or by height", () => {
  assert.deepEqual(contain(100, 100, 2), { w: 100, h: 50 }); assert.deepEqual(contain(100, 20, 2), { w: 40, h: 20 }); assert.deepEqual(contain(0, 10, 2), { w: 0, h: 0 });
});
