// The music keeper: one small object on Cloudflare that looks at the speakers every few seconds and, while Permuta isn't open, tells the page what's playing and keeps the
// music lights in step. It needs no page open. When Permuta is back it goes quiet by itself. What to do is decided in src/lib/engine.ts; this file only does the asking.
import jpeg from "jpeg-js";
import { alive, controlCall, covers, lightsRow, lightsStep, musicRow, nextLook, parseLrc, pickPlayer, settingsFrom, songId, spotifyId, type Driving, type House, type Modes, type Player, type Song } from "../src/lib/engine";
import { call, musicHouse } from "../src/lib/ha";
import { colors, fallback, hex, shrink } from "../src/lib/palette";
import { readAll } from "../src/lib/supabase";

type Store = { get<T>(k: string): Promise<T | undefined>; put(k: string, v: unknown): Promise<void>; delete(k: string): Promise<boolean>; setAlarm(t: number): Promise<void> };
type Ctx = { storage: Store; blockConcurrencyWhile(f: () => Promise<void>): void };
type Saved = { modes: Modes; prefer: string[]; driving: Driving; wasOn: boolean };

const PLAN = "script.permuta_music_lights_plan";
const get = (url: string, ms = 4000) => fetch(url, { signal: AbortSignal.timeout(ms), headers: { "User-Agent": "Dashboard/2.0" } });

export class MusicKeeper {
  private pin = "";                                       // the dashboard PIN a screen unlocked with: it's what lets this read Permuta's saved rows. Kept here only, forgotten if it stops working
  private s: Saved = { modes: [], prefer: [], driving: null, wasOn: false };
  private song: Song | null = null;
  private tries = 0;
  private house: House | null = null;
  private player: Player | null = null;
  private seen = 0;                                       // when Permuta last reported
  private readAt = 0;
  private lookedAt = 0;
  private watchedAt = 0;
  private looking: Promise<void> | null = null;

  constructor(private ctx: Ctx) {
    ctx.blockConcurrencyWhile(async () => {
      this.pin = (await ctx.storage.get<string>("pin")) ?? "";
      this.s = (await ctx.storage.get<Saved>("state")) ?? this.s;
      this.song = (await ctx.storage.get<Song>("song")) ?? null;
    });
  }

  async alarm() {
    try { await this.look(); } catch (e) { console.error("music keeper", String(e).slice(0, 200)); }
    await this.schedule();
  }

  /** Only this Worker can call it (it has no address of its own). The routes check the PIN first. */
  async fetch(req: Request): Promise<Response> {
    const b = (await req.json()) as { pin: string; kv?: Record<string, { v: unknown }>; cmd?: Record<string, unknown>; soon?: boolean };
    if (b.pin && b.pin !== this.pin) { this.pin = b.pin; await this.ctx.storage.put("pin", b.pin); }
    if (b.kv) await this.learn(b.kv);
    if (b.cmd) return Response.json({ handled: await this.control(b.cmd) });
    if (b.soon) { this.lookedAt = 0; await this.at(Date.now() + 700); return Response.json({}); }          // a switch was just pressed
    const now = Date.now();
    if (alive(this.seen, now)) { if (now - this.lookedAt > 120_000) await this.at(now + 1000); return Response.json({ alive: true }); }
    this.watchedAt = now;
    if (now - this.lookedAt > 4000) { await this.look(); await this.schedule(); }
    else if (now + this.wait(now) < this.nextAt) await this.schedule();          // it was resting because nobody was looking
    const hexes = (this.song?.palette ?? []).map(hex);
    return Response.json({
      music: this.player ? musicRow(this.player, this.song, hexes, Date.now()) : null,
      lights: this.house && this.s.modes.length ? lightsRow(this.house.lightsOn, this.s.modes, this.house.colourLights, hexes) : null,
      lyrics: this.song?.lyrics ?? null,
      reachable: !!this.house,
    });
  }

  private nextAt = 0;
  private at(t: number) { this.nextAt = t; return this.ctx.storage.setAlarm(t); }
  private wait(now: number) { return this.house ? nextLook({ alive: alive(this.seen, now), player: this.player, lightsOn: this.house.lightsOn, watched: now - this.watchedAt < 60_000, now }) : 30_000; }
  private schedule() { const now = Date.now(); return this.at(now + this.wait(now)); }

  private async learn(kv: Record<string, { v: unknown }>) {
    const n = settingsFrom(kv);
    this.seen = Math.max(this.seen, n.seen); this.readAt = Date.now();
    const modes = n.modes.length ? n.modes : this.s.modes;                    // Permuta saves no lights while nothing plays: keep the last ones it named
    if (JSON.stringify([modes, n.prefer]) !== JSON.stringify([this.s.modes, this.s.prefer])) { this.s = { ...this.s, modes, prefer: n.prefer }; await this.save(); }
  }
  private save() { return this.ctx.storage.put("state", this.s); }

  /** Reads Permuta's rows again. False when that isn't possible, and then nothing is done to the lights. */
  private async refresh(maxAge: number): Promise<boolean> {
    if (Date.now() - this.readAt < maxAge) return true;
    if (!this.pin) return false;
    try { await this.learn(await readAll(this.pin)); return true; }
    catch (e) { if (/ (400|401|403)$/.test((e as Error).message)) { this.pin = ""; await this.ctx.storage.delete("pin"); } return false; }          // the PIN was changed: never guess again, the next screen that opens brings the new one
  }

  private look(): Promise<void> { return (this.looking ??= this.lookNow().finally(() => { this.looking = null; })); }

  private async lookNow() {
    this.lookedAt = Date.now();
    this.house = await musicHouse();
    if (!this.house) { this.player = null; return; }
    this.player = pickPlayer(this.house.players, this.s.prefer);
    const p = this.player, now = Date.now();
    if (p && (this.house.lightsOn || now - this.watchedAt < 60_000) && !alive(this.seen, now)) await this.loadSong(p);
    await this.lights();
    if (p && this.song && !this.song.lyrics && this.song.id === songId(p) && Date.now() - this.watchedAt < 60_000) await this.loadLyrics(p);
  }

  private async lights() {
    const house = this.house!, now = Date.now();
    const step = lightsStep({ house, modes: this.s.modes, player: this.player, palette: this.song?.palette ?? [], driving: this.s.driving, wasOn: this.s.wasOn, now });
    if (Object.keys(step.do).length) {
      if (alive(this.seen, now)) { await this.rest(); return; }
      if (!(await this.refresh(5000))) return;                                // can't tell whether Permuta is there: leave the lights alone
      if (alive(this.seen, Date.now())) { await this.rest(); return; }        // it came back: they're its lights
      if (step.do.cancel) await call("script", "turn_off", { entity_id: PLAN });
      if (step.do.white?.length) await call("light", "turn_on", { entity_id: step.do.white, color_temp_kelvin: 4000, brightness_pct: 100 });
      if (step.do.run) { const ok = await call("script", "turn_on", { entity_id: PLAN, variables: { steps: step.do.run } }); if (!ok) return; }          // refused: tried again at the next look
    }
    if (step.driving !== this.s.driving || step.wasOn !== this.s.wasOn) { this.s = { ...this.s, driving: step.driving, wasOn: step.wasOn }; await this.save(); }
  }
  private async rest() { if (this.s.driving || this.s.wasOn) { this.s = { ...this.s, driving: null, wasOn: false }; await this.save(); } }

  /** The cover and its colours, once a song. */
  private async loadSong(p: Player) {
    const id = songId(p);
    if (this.song?.id === id && (this.song.art || this.tries >= 3)) return;
    this.tries = this.song?.id === id ? this.tries + 1 : 1;
    let c = covers(p.art), px: Uint8Array | null = null;
    try {
      if (!c.small && spotifyId(p.content)) { const r = await get(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${spotifyId(p.content)}`)}`); if (r.ok) c = covers(((await r.json()) as { thumbnail_url?: string }).thumbnail_url ?? ""); }
      if (c.small) { const r = await get(c.small); if (r.ok) { const d = jpeg.decode(new Uint8Array(await r.arrayBuffer()), { useTArray: true, maxResolutionInMP: 1, maxMemoryUsageInMB: 32 }); px = shrink(d.data, d.width, d.height); } }
    } catch (e) { console.warn("cover", String(e).slice(0, 120)); }
    this.song = { id, palette: px ? colors(px, id) : fallback(id), art: c.big, lyrics: this.song?.id === id ? this.song.lyrics : null };
    await this.ctx.storage.put("song", this.song);
  }

  private async loadLyrics(p: Player) {
    const id = songId(p), q = (o: Record<string, string>) => new URLSearchParams(o).toString();
    let lines: [number, string][] = [], answered = false;
    try {
      const one = await get(`https://lrclib.net/api/get?${q({ artist_name: p.artist, track_name: p.title, album_name: p.album, duration: String(Math.round(p.duration)) })}`, 6000);
      answered = one.ok || one.status === 404;
      if (one.ok) lines = parseLrc(((await one.json()) as { syncedLyrics?: string }).syncedLyrics ?? "");
      if (!lines.length) { const r = await get(`https://lrclib.net/api/search?${q({ artist_name: p.artist, track_name: p.title })}`, 6000); if (r.ok) for (const h of (await r.json()) as { syncedLyrics?: string }[]) { lines = parseLrc(h.syncedLyrics ?? ""); if (lines.length) break; } }
    } catch {}
    if (this.song?.id !== id || !answered) return;
    this.song = { ...this.song, lyrics: { id, lines } };                      // none found is remembered too, so it's asked once a song
    await this.ctx.storage.put("song", this.song);
  }

  /** A music button on the page. Only when Permuta is closed; otherwise Permuta does it, as always. */
  private async control(cmd: Record<string, unknown>): Promise<boolean> {
    if (alive(this.seen, Date.now()) || !(await this.refresh(20_000)) || alive(this.seen, Date.now())) return false;
    if (Date.now() - this.lookedAt > 10_000) await this.look();
    const c = controlCall(cmd, this.player);
    if (!c || !(await call("media_player", c.service, c.data))) return false;
    this.lookedAt = 0; await this.at(Date.now() + 1200);
    return true;
  }
}
