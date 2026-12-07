import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeAt, sweepPlan } from "./sweep.ts";

const peek = { x: 1500, y: 380, w: 180, h: 180 };
const hero = { x: 100, y: 200, w: 600, h: 600 };
const text = { left: 760, width: 640 };

test("the cover starts at the peek and lands exactly on the big cover", () => {
  const p = sweepPlan(peek, hero, text);
  assert.deepEqual(p.card[0], { x: 1500, y: 380, scale: 0.3 });
  assert.deepEqual(p.card[2], { x: 100, y: 200, scale: 1 });
});

test("it keeps its size while crossing the text, at the big cover's middle", () => {
  const p = sweepPlan(peek, hero, text);
  assert.equal(p.card[1].scale, p.card[0].scale);
  assert.equal(p.card[1].y + 180 / 2, hero.y + hero.h / 2);
});

test("the wipe line rides on the cover's leading edge", () => {
  for (const f of [0, 48]) {
    const p = sweepPlan(peek, hero, text, f);
    // same offsets and easing, both linear between keyframes: equal at the keyframes means equal all the way
    assert.equal(edgeAt(text, p.shift[0], f), p.card[0].x);
    assert.equal(edgeAt(text, p.shift[1], f), p.card[1].x);
  }
});

test("with a soft edge, no part of the new text is left faded once the cover has crossed", () => {
  const p = sweepPlan(peek, hero, text, 48);
  assert.ok(p.shift[1] + 48 <= 0);
  assert.ok(p.shift[2] + 48 <= 0);
});

test("the wipe has finished by the time the cover reaches the text's left side", () => {
  const p = sweepPlan(peek, hero, text);
  assert.ok(p.shift[0] >= text.width);
  assert.ok(p.shift[1] <= 0);
  assert.ok(p.shift[2] <= 0);
  const f = sweepPlan(peek, hero, text, 48);
  assert.ok(f.shift[0] >= text.width);
});
