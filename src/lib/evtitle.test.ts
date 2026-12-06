import test from "node:test";
import assert from "node:assert/strict";
import { splitTag } from "./evtitle.ts";

test("a leading (tag) moves out of the name", () => {
  assert.deepEqual(splitTag("(Crescent 1st Ward) Church - First Sunday"), { name: "Church - First Sunday", tags: ["Crescent 1st Ward"] });
});
test("several tags, and a dash left behind, are taken", () => {
  assert.deepEqual(splitTag("(Sandy Creek Ward) (YM) - Activity"), { name: "Activity", tags: ["Sandy Creek Ward", "YM"] });
});
test("titles without a leading tag stay as they are", () => {
  assert.deepEqual(splitTag("Chemistry"), { name: "Chemistry", tags: [] });
  assert.deepEqual(splitTag("Lunch (with Sam)"), { name: "Lunch (with Sam)", tags: [] });
  assert.deepEqual(splitTag(undefined), { name: "", tags: [] });
});
test("a title that is only a tag keeps it as the name", () => {
  assert.deepEqual(splitTag("(Crescent 1st Ward)"), { name: "(Crescent 1st Ward)", tags: [] });
});
