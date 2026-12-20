import { test } from "node:test";
import assert from "node:assert/strict";
import { alive, controlCall, covers, followers, lightsRow, lightsStep, musicRow, nextLook, parseLrc, pickPlayer, positionNow, settingsFrom, songId, type House, type Modes, type Player } from "./engine.ts";
import { plan, payload } from "./lightplan.ts";
import { colors, correct, fallback, hex, shrink } from "./palette.ts";
import { decide } from "./scenes.ts";

const T = 1_800_000_000_000;
const P = (o: Partial<Player> = {}): Player => ({ id: "media_player.group", name: "Big Speaker", state: "playing", title: "Song A", artist: "Singer", album: "Album", app: "Spotify", type: "music", content: "spotify:track:4EchqUKQ3qAQuRNKmeIpnf", art: "", duration: 200, position: 10, positionAt: T / 1000, volume: 0.3, ...o });
const modes: Modes = [{ id: "light.b", name: "B", mode: "art" }, { id: "light.a", name: "A", mode: "art" }, { id: "light.w", name: "W", mode: "white" }];
const house = (o: Partial<House> = {}): House => ({ lightsOn: true, players: [], litLights: ["light.a", "light.w"], colourLights: ["light.a", "light.b"], ...o });
const red = [{ h: 0, s: 100 }], blue = [{ h: 240, s: 100 }];
const step = (o: Partial<Parameters<typeof lightsStep>[0]> = {}) => lightsStep({ house: house(), modes, player: P(), palette: red, driving: null, wasOn: true, now: T, ...o });

test("Permuta counts as open for a minute after its last word", () => { assert.equal(alive(T - 59_000, T), true); assert.equal(alive(T - 61_000, T), false); assert.equal(alive(0, T), false); });
test("the speaker to follow: playing before paused, then your order, never a film", () => {
  const one = P({ id: "media_player.one", name: "One" }), grp = P(), film = P({ id: "media_player.tv", name: "TV", app: "Netflix", type: "tvshow" }), video = P({ id: "media_player.tv", app: "YouTube" });
  assert.equal(pickPlayer([one, film, grp], ["Big Speaker", "One"])?.id, grp.id);
  assert.equal(pickPlayer([one, { ...grp, state: "paused" }], ["Big Speaker", "One"])?.id, one.id);
  assert.equal(pickPlayer([film, video, P({ title: "" }), P({ state: "idle" })], []), null);
});
test("a song keeps one name, with or without Spotify's", () => { assert.equal(songId(P()), "4EchqUKQ3qAQuRNKmeIpnf"); assert.equal(songId(P({ content: "x" })), "song:song a|singer"); });
test("the position runs with the clock, stops when paused, never passes the end", () => {
  assert.equal(positionNow(P(), T + 5000), 15); assert.equal(positionNow(P({ state: "paused" }), T + 5000), 10); assert.equal(positionNow(P(), T + 900_000), 200);
});
test("only Spotify's picture servers are asked for covers, and the small one gives the colours", () => {
  const c = covers("https://i.scdn.co/image/ab67616d0000b273cbd2ee7dff77bfb2cbd2ee7d");
  assert.ok(c.small.includes("ab67616d00004851cbd2") && c.big.includes("ab67616d0000b273cbd2"));
  for (const u of ["https://evil.example/ab", "http://i.scdn.co/image/x", "/api/media_player_proxy/x", "https://scdn.co.evil.example/x", "https://notscdn.co/x"]) assert.equal(covers(u).small, "", u);
});
test("starting on a song: the plan runs once, and the lights set to white go white", () => {
  const a = step(); assert.ok(a.do.run?.length && a.driving?.song === songId(P())); assert.deepEqual(a.do.white, ["light.w"]); assert.equal(a.do.run![0].cmds[0].d.brightness_pct, 100);
  const b = step({ driving: a.driving, now: T + 5000 }); assert.deepEqual(b.do, {}); assert.equal(b.driving, a.driving);
});
test("a new song dips into its own colour; one that looks the same doesn't", () => {
  const a = step(), n = P({ title: "Song B", content: "", position: 0, positionAt: (T + 190_000) / 1000 });
  const b = step({ driving: a.driving, player: n, palette: blue, now: T + 190_000 }); assert.equal(b.do.run![0].cmds[0].d.brightness_pct, 20); assert.equal(b.do.white, undefined);
  const c = step({ driving: a.driving, player: n, palette: red, now: T + 190_000 }); assert.equal(c.do.run![0].cmds[0].d.brightness_pct, 100);
});
test("a wobble is ignored, a skip inside the song plans again", () => {
  const a = step(); assert.deepEqual(step({ driving: a.driving, player: P({ position: 13 }) }).do, {}); assert.ok(step({ driving: a.driving, player: P({ position: 90 }), palette: [...red, ...blue, { h: 120, s: 100 }] }).do.run);
});
test("paused: the plan stops and the lights stay as they are", () => {
  const a = step(); assert.deepEqual(step({ driving: a.driving, player: P({ state: "paused" }) }).do, { cancel: true }); assert.deepEqual(step({ player: null }).do, {});
});
test("switched off: white light stays behind, but a light that's off is never turned on", () => {
  assert.deepEqual(step({ house: house({ lightsOn: false }) }).do, { cancel: true, white: ["light.a", "light.w"] });
  assert.deepEqual(step({ house: house({ lightsOn: false, litLights: [] }) }).do, { cancel: true, white: [] });
  assert.deepEqual(step({ house: house({ lightsOn: false }), wasOn: false }).do, {});
});
test("only colour lights you chose ever follow the music", () => {
  assert.deepEqual(followers(modes, ["light.a", "light.stranger"]), { art: ["light.a"], white: ["light.b", "light.w"] });
  const ids = new Set(step().do.run!.flatMap((s) => s.cmds.map((c) => c.e))); assert.deepEqual([...ids].sort(), ["light.a", "light.b"]);
  assert.equal(step({ modes: [] }).do.run, undefined);
});
test("looks are quick at the end of a song and rare when nothing needs them", () => {
  const o = { alive: false, player: P(), lightsOn: true, watched: false, now: T };
  assert.equal(nextLook(o), 5000); assert.equal(nextLook({ ...o, player: P({ position: 197 }) }), 1500); assert.equal(nextLook({ ...o, alive: true }), 30_000);
  assert.equal(nextLook({ ...o, player: null, lightsOn: false }), 30_000); assert.equal(nextLook({ ...o, lightsOn: false }), 30_000); assert.equal(nextLook({ ...o, player: null }), 15_000);
});
test("the page gets the same shape Permuta saves", () => {
  const r = musicRow(P({ artist: "One, Two" }), { id: songId(P()), palette: red, art: "x", lyrics: null }, ["#FF0000"], T);
  assert.deepEqual([r.track, r.progress, r.at, r.trackId, r.device, r.fromServer, r.palette], ["Song A", 10, T, songId(P()), "Big Speaker", true, ["#FF0000"]]); assert.deepEqual(r.artists, ["One", "Two"]);
  assert.equal(musicRow(P({ state: "paused" }), null, [], T + 60_000).at, T);
  assert.deepEqual(lightsRow(true, modes, ["light.a", "light.b"], ["#111111", "#222222"]).lights.map((l) => [l.id, l.mode, l.color]), [["light.b", "art", "#222222"], ["light.a", "art", "#111111"], ["light.w", "white", "#FFF4E0"]]);
});
test("Permuta's saved rows: the lights, the speakers in order, and when it last spoke", () => {
  const s = settingsFrom({ "state:lights": { v: { on: false, lights: [{ id: "light.a", name: "A", mode: "art" }, { id: "switch.x", mode: "art" }, { id: "light.c", mode: "leave" }] } }, "config:screen": { v: { defaultSpeaker: "Big", homeSpeakers: ["Big", "One"] } }, "state:status": { v: { at: T / 1000 } } });
  assert.deepEqual(s, { modes: [{ id: "light.a", name: "A", mode: "art" }], prefer: ["Big", "One"], seen: T }); assert.deepEqual(settingsFrom({}), { modes: [], prefer: [], seen: 0 });
});
test("timed words are read, anything else is skipped", () => assert.deepEqual(parseLrc("[ar:x]\n[00:10.50] second words\n[00:01.00]first words\nplain"), [[1, "first words"], [10.5, "second words"]]));
test("music buttons go to the speaker that's playing, and nothing else gets through", () => {
  assert.deepEqual(controlCall({ type: "music", action: "next" }, P()), { service: "media_next_track", data: { entity_id: "media_player.group" } });
  assert.equal(controlCall({ type: "music", action: "volume", level: 0.456 }, P())?.data.volume_level, 0.46);
  for (const c of [{ type: "music", action: "volume", level: 9 }, { type: "music", action: "start" }, { type: "other", action: "next" }]) assert.equal(controlCall(c, P()), null);
  assert.equal(controlCall({ type: "music", action: "next" }, null), null);
});
test("with Permuta closed the page believes live music, and still not an old report", () => {
  const now = new Date(2026, 4, 5, 13).getTime(), b = { now, events: [], away: false, statusAt: now / 1000 - 7200, apiOk: true, hasData: true };
  assert.equal(decide({ ...b, music: { playing: true, track: "x", at: now, live: true } }).scene, "music");
  assert.equal(decide({ ...b, music: { playing: true, track: "x", at: now } }).scene, "idle");
  assert.equal(decide({ ...b, apiOk: false, music: { playing: true, track: "x", at: now, live: true } }).scene, "idle");
});
test("the colours: a steady one for a grey cover, yellow nudged for the bulbs, a soft cover read softly", () => {
  assert.deepEqual(fallback("x"), fallback("x")); assert.ok(correct(60) < 60 && correct(200) === 200); assert.equal(hex({ h: 0, s: 100 }), "#FF0000"); assert.equal(hex({ h: 240, s: 50 }), "#8080FF");
  const px = new Uint8Array(48 * 48 * 4);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { let c = [36, 36, 38]; if (x > 12 && x < 36 && y > 14 && y < 34) c = [222, 182, 166]; if (x < 5 && y < 5) c = [80, 110, 60]; px.set([...c, 255], (y * 48 + x) * 4); }
  const p = colors(px, "x"); assert.ok(p[0].h >= 5 && p[0].h <= 40, JSON.stringify(p));
  assert.equal(shrink(new Uint8Array(64 * 64 * 4).fill(90), 64, 64).length, 48 * 48 * 4);
});
test("the change between songs: five steps down, the colour at the bottom, three steps up", () => {
  const s = plan({ duration: 200, position: 0, palette: [...red, { h: 120, s: 100 }, ...blue], next: [{ h: 300, s: 100 }], lights: ["light.b", "light.a"], afterChange: false });
  assert.deepEqual(s.filter((x) => x.at >= 195 && x.at < 199.5).map((x) => x.cmds[0].d.brightness_pct), [80, 60, 40, 30, 20]); assert.deepEqual(s.filter((x) => x.at > 200).map((x) => x.cmds[0].d.brightness_pct), [50, 75, 100]);
  assert.ok(payload(s, 0.4).every((x) => x.in >= 0));
});
