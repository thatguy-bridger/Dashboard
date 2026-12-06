import test from "node:test";
import assert from "node:assert/strict";
import { homeSpeaker, pickOutput, visibleSpeaker } from "./speakers.ts";

test("no list shows everything; a list shows only those, ignoring case and punctuation", () => {
  assert.equal(visibleSpeaker("Bedroom", undefined), true);
  assert.equal(visibleSpeaker("Bedroom", []), true);
  assert.equal(visibleSpeaker("Bridger's Speakers", ["bridgers speakers"]), true);
  assert.equal(visibleSpeaker("Nest Mini", ["Bridger's Speakers"]), false);
});
test("the output is the one playing, else the preferred, else the first you use", () => {
  assert.equal(pickOutput("Kitchen", "Bridger's Speakers", ["Bridger's Speakers"]), "Kitchen");
  assert.equal(pickOutput(null, "Bridger's Speakers", ["Bridger's Speakers", "Bedroom"]), "Bridger's Speakers");
  assert.equal(pickOutput(null, "Gone", ["Bedroom"]), "Bedroom");
  assert.equal(pickOutput(undefined, undefined, []), "Bridger's Speakers");
});

test("home speakers follow the music list until Permuta sends a pick of its own", () => {
  assert.equal(homeSpeaker("media_player.den", "Den", null, ["Den"]), true);
  assert.equal(homeSpeaker("media_player.k", "Kitchen", undefined, ["Den"]), false);
  assert.equal(homeSpeaker("media_player.k", "Kitchen", ["kitchen"], ["Den"]), true);
  assert.equal(homeSpeaker("media_player.den", "Den", [], ["Den"]), false);
});

test("two speakers with one name are picked by their entity", () => {
  assert.equal(homeSpeaker("media_player.bedroom", "Bedroom speaker", ["media_player.bedroom"]), true);
  assert.equal(homeSpeaker("media_player.bedroom_2", "Bedroom speaker", ["media_player.bedroom"]), false);
});
