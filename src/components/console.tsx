"use client";
// The controller console, at the top of the Home page: what you usually do about now (learned from Home Assistant's history), the music
// with every speaker's volume, and the rooms as bars of their own light. Everything here is optimistic, like the tiles below it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Device } from "@/lib/ha";
import { suggest, type Habits, type Routine } from "@/lib/habits";
import { currentOf, glowOf, masterOf, MOODS, moodColor, moodNow, moodOps, parseRoom, planOf, roomLevels, speakerList, spread, stepWords, whenWords, type RoomSound } from "@/lib/console";
import { mockHabits } from "@/lib/mock";
import { dragValue } from "@/lib/tile";
import { rgbVar } from "@/lib/color";
import { fmtTime } from "@/lib/format";
import type { Rect } from "@/lib/popover";
import type { Call } from "@/lib/useApi";
import type { SceneProps } from "@/scenes/types";
import { Icon } from "./Icon";
import { ArtTile, Transport } from "./widgets";
import { PlayEntry } from "./playpanel";

const MOCK = process.env.NEXT_PUBLIC_DASH_MOCK === "1";
type Act = (body: Record<string, unknown>, final?: boolean) => void;
type Hold = (anchor: Rect) => void;
const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

/** The compact history, fetched on open and every half hour (the server keeps it an hour). */
function useHabits(call: Call, speakers: string[], now: number): Habits | null | undefined {
  const [h, setH] = useState<Habits | null | undefined>(undefined);
  const key = speakers.join(",");
  useEffect(() => {
    if (MOCK) return;
    let dead = false;
    const load = async () => { try { const r = await call(`/api/habits?speakers=${encodeURIComponent(key)}`); if (!dead) setH(r.ok ? await r.json() : null); } catch { if (!dead) setH(null); } };
    load(); const t = setInterval(load, 30 * 60e3); return () => { dead = true; clearInterval(t); };
  }, [call, key]);
  const hour = Math.floor(now / 3600e3);
  return useMemo(() => (MOCK ? mockHabits(hour * 3600e3 + 1) : h), [h, hour]);   // eslint-disable-line react-hooks/exhaustive-deps
}

const SKIP = "dash-routine-skip";
const skipKey = (r: Routine) => `${r.title}@${Math.round(r.at / 600e3)}`;

export function Console(p: SceneProps & { devices: Device[]; lights: Device[]; act: Act; roomNames: string[]; onRoom: (room: string, a: Rect) => void; onAll: Hold }) {
  const { devices, lights, act } = p;
  const room = useMemo(() => parseRoom(p.ctx?.extra?.roomsound), [p.ctx?.extra?.roomsound]);
  const speakers = useMemo(() => speakerList(p.home?.devices ?? devices, devices.filter((d) => d.kind === "media"), room?.speakers ?? []), [p.home?.devices, devices, room]);
  const habits = useHabits(p.call, speakers.map((s) => s.id).sort(), p.now);
  const minute = Math.floor(p.now / 60e3);
  const cur = useMemo(() => currentOf(devices), [devices]);
  const routine = useMemo(() => suggest(habits, minute * 60e3, cur), [habits, minute, cur]);
  return (
    <section className="console">
      <div className="ccol">
        <NextUp r={routine} habits={habits} now={p.now} devices={devices} musicPlaying={!!p.music?.playing} act={act} control={p.control} />
        <MusicDeck {...p} speakers={speakers} grouped={!!room?.speakers.length} />
        {room && <RoomMap room={room} speakers={speakers} act={act} />}
      </div>
      <div className="ccol">
        <Quick home={p.home} act={act} control={p.control} playing={!!p.music?.playing} />
        <LightsBoard lights={lights} fans={devices.filter((d) => d.kind === "fan")} rooms={p.roomNames} act={act} onRoom={p.onRoom} onAll={p.onAll} />
      </div>
    </section>
  );
}

// ---------- Next up: the suggested routine ----------
function NextUp({ r, habits, now, devices, musicPlaying, act, control }: { r: Routine | null; habits: Habits | null | undefined; now: number; devices: Device[]; musicPlaying: boolean; act: Act; control: SceneProps["control"] }) {
  const [skip, setSkip] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(SKIP) ?? "[]"); } catch { return []; } });
  const [done, setDone] = useState<string | null>(null);
  const hide = (k: string) => { const n = [...skip.filter((x) => x !== k).slice(-20), k]; setSkip(n); try { localStorage.setItem(SKIP, JSON.stringify(n)); } catch {} };
  const shown = r && !skip.includes(skipKey(r)) && !skip.includes(`done:${skipKey(r)}`) ? r : null;
  if (!shown) {
    const words = habits === undefined ? "Reading your routine…" : habits === null ? "Home Assistant's history isn't answering right now." : r ? (skip.includes(`done:${skipKey(r)}`) ? `${r.title} is done. Nothing else usual for the next few hours.` : "Skipped. Nothing else usual for the next few hours.") : "Nothing usual for the next few hours.";
    void words; return null;   // nothing due: the card steps aside instead of saying so
  }
  const k = skipKey(shown), words = stepWords(shown, devices), when = whenWords(shown.at, now);
  const run = () => {
    for (const op of planOf(shown, devices, musicPlaying)) { if (op.kind === "act") act(op.body); else control(op.cmd); }
    setDone(k); setTimeout(() => { hide(`done:${k}`); setDone(null); }, 1400);
  };
  const pct = Math.round(shown.p * 100);
  return (
    <div className={`card nextup ${shown.later ? "later" : ""} ${done === k ? "done" : ""}`}>
      <div className="nu-main">
        <div className="nu-top">
          <span className="nu-icon"><Icon name={shown.icon} /></span>
          <div className="nu-head"><div className="cap">{shown.later ? `Later · ${fmtTime(shown.at)}` : "Next up"}</div><div className="nu-title fit">{shown.title}</div></div>
        </div>
        <div className="nu-steps">{words.map((w) => <span key={w} className="nu-step">{w}</span>)}</div>
        <div className="nu-why"><span className="nu-meter" aria-hidden><i style={{ width: `${pct}%` }} /></span><span>{shown.days} of the last {shown.of} days · around {fmtTime(shown.at)}</span></div>
      </div>
      <div className="nu-side">
        <span className="nu-when">{when}</span>
        <button className="chip ghost" onClick={() => hide(k)}>Not now</button>
      </div>
      <button className="nu-go" onClick={run}>{done === k ? <><Icon name="check" /><span>Done</span></> : <><Icon name="check" /><span>Do it</span></>}</button>
    </div>
  );
}

// ---------- the music, and every speaker's volume ----------
function MusicDeck(p: SceneProps & { speakers: Device[]; act: Act; grouped?: boolean }) {
  const [open, setOpen] = useState(false);
  const m = p.music, live = p.speakers.filter((s) => s.on);
  const levels = live.map((s) => s.volume ?? 0);
  const [pal0, pal1] = m?.palette ?? [];
  const tint = pal0 ?? p.theme.accent;
  const setAll = (v: number, final: boolean) => { const next = spread(levels, v); live.forEach((s, i) => p.act({ op: "volume", id: s.id, level: next[i] }, final)); };
  return (
    <div className="card deck" style={{ ["--tint" as string]: tint, ["--tint-rgb" as string]: rgbVar(tint), ["--tint2" as string]: pal1 ?? tint, ["--art" as string]: p.art ? `url("${p.art}")` : "none" }}>
      <div className="deck-bg" aria-hidden />
      {m ? (
        <div className="deck-now">
          <ArtTile src={p.art} className="deck-art" />
          <div className="deck-meta">
            <div className="cap fit">{m.playing ? "Playing" : "Paused"}{m.device ? ` · ${m.device}` : ""}</div>
            <button className="deck-title fit linkish" onClick={() => p.go?.("music")} aria-label="Open the Music page">{m.track}</button>
            <div className="small fit">{m.artist}</div>
          </div>
          <Transport m={m} control={p.control} />
        </div>
      ) : (
        <div className="deck-now empty"><span className="deck-disc"><Icon name="disc" /></span><div className="deck-meta"><div className="cap">Music</div><div className="deck-title">Nothing playing</div></div><PlayEntry data={p.data} control={p.control} /></div>
      )}
      <div className="mixer">
        {live.length > 1 && !p.grouped && <Groove label="All speakers" icon="speaker" value={masterOf(levels)} onChange={setAll} master />}
        {p.speakers.map((s, i) => {
          const head = p.grouped && i === 0, member = p.grouped && i > 0;
          if (member && !open) return null;
          if (!s.on) return member ? null : <div key={s.id} className="offline small"><Icon name="speaker" />{s.name} · off</div>;
          const g = <Groove key={s.id} label={s.name} icon="speaker" master={head} value={s.volume ?? 0} onChange={(v, f) => p.act({ op: "volume", id: s.id, level: Math.round(v * 100) / 100 }, f)} />;
          return head ? <div key={s.id} className="gstack">{g}<button className={`gopen ${open ? "on" : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? "Hide the speakers in the group" : "Show the speakers in the group"}>{p.speakers.length - 1}<span className="gchev" /></button></div> : <div key={s.id} className="gmember">{g}</div>;
        })}
        {open && p.speakers.slice(1).some((s) => !s.on) && <div className="offline small gmember"><Icon name="speaker" />{p.speakers.slice(1).filter((s) => !s.on).map((s) => s.name).join(", ")} · off</div>}
        {!p.speakers.length && <div className="small">No speakers chosen for Home. Pick them in Permuta → Home → Speakers.</div>}
      </div>
    </div>
  );
}

/** A volume fader: drag sideways to change it (relative to where it was, so a tap never jumps it loud); arrow keys step 2%. */
function Groove({ label, icon, value, onChange, master }: { label: string; icon: "speaker" | "fan"; value: number; onChange: (v: number, final: boolean) => void; master?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), from = useRef<{ x: number; v: number } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const v = drag ?? value;
  const move = useCallback((x: number, final: boolean) => {
    if (!from.current || !ref.current) return;
    const n = dragValue(from.current.v, from.current.x, x, ref.current.clientWidth);
    setDrag(final ? null : n); onChange(n, final);
  }, [onChange]);
  return (
    <div className={`groove ${master ? "master" : ""} ${drag != null ? "dragging" : ""}`}>
      <div ref={ref} className="gtrack" role="slider" tabIndex={0} aria-label={`${label} volume`} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}
        onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} from.current = { x: e.clientX, v: value }; }}
        onPointerMove={(e) => { if (from.current && Math.abs(e.clientX - from.current.x) > 3) move(e.clientX, false); }}
        onPointerUp={(e) => { if (from.current && Math.abs(e.clientX - from.current.x) > 3) move(e.clientX, true); from.current = null; setDrag(null); }}
        onPointerCancel={() => { from.current = null; setDrag(null); }}
        onKeyDown={(e) => { const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.02 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.02 : 0; if (d) { e.preventDefault(); onChange(Math.max(0, Math.min(1, value + d)), true); } }}>
        <i className="gfill" style={{ width: `${v * 100}%` }} />
        <span className="glabel"><Icon name={icon} />{label}</span><span className="gval">{Math.round(v * 100)}</span>
      </div>
    </div>
  );
}

// ---------- the rooms, as bars of their own light ----------
function LightsBoard({ lights, fans, rooms, act, onRoom, onAll }: { lights: Device[]; fans: Device[]; rooms: string[]; act: Act; onRoom: (room: string, a: Rect) => void; onAll: Hold }) {
  const mood = moodNow(lights);
  const withLights = rooms.filter((r) => lights.some((l) => l.room === r));
  const bulbs = lights.filter((l) => l.kind === "light"), plugs = lights.filter((l) => l.kind === "plug");
  const one = withLights.length <= 1;
  return (
    <div className="card board">
      <div className="board-h"><div className="cap">Lights</div><span style={{ flex: 1 }} /><button className="chip ghost" onClick={(e) => onAll(rectOf(e.currentTarget))}>All lights</button></div>
      {one
        ? <div className="bars">{bulbs.map((l) => <RoomBar key={l.id} room={l.name} lights={[l]} act={act} onHold={(a) => onRoom(l.room, a)} />)}</div>
        : <div className="bars">{withLights.map((room) => <RoomBar key={room} room={room} lights={bulbs.filter((l) => l.room === room)} act={act} onHold={(a) => onRoom(room, a)} />)}</div>}
      <div className="moods">
        {MOODS.map((m) => (
          <button key={m.id} className={`mood ${mood === m.id ? "on" : ""}`} onClick={() => moodOps(m.id, lights).forEach((b) => act(b))} style={{ ["--mc" as string]: moodColor(m.k), ["--mo" as string]: String(0.25 + m.pct / 133) }}>
            <span className="mood-dot" />{m.label}
          </button>
        ))}
      </div>
      {fans.length > 0 && <>
        <div className="cap board-sub">Fan</div>
        {fans.map((f) => {
          const steps = f.speedCount && f.speedCount > 1 ? f.speedCount : 0;
          const set = (v: number, fin: boolean) => act({ op: "fan", id: f.id, pct: Math.round((steps ? Math.round(v * steps) / steps : v) * 100) }, fin);
          return <div key={f.id} className="gstack">
            <Groove label={f.name} icon="fan" value={f.on ? f.percentage ?? 1 : 0} onChange={set} />
            <button className={`gopen ${f.on ? "on" : ""}`} onClick={() => act({ op: "toggle", id: f.id, on: !f.on })}>{f.on ? "On" : "Off"}</button>
          </div>;
        })}
      </>}
      {plugs.length > 0 && <>
        <div className="cap board-sub">Plugs</div>
        <div className="plugs">{plugs.map((d) => <button key={d.id} className={`plug ${d.on ? "on" : ""}`} onClick={() => act({ op: "toggle", id: d.id, on: !d.on })}><Icon name="bolt" /><span className="pname">{d.name}</span><span className="small">{d.on ? "On" : "Off"}</span></button>)}</div>
      </>}
    </div>
  );
}

/** One room: its lit lights glow across the bar; tap switches the room, drag sets its brightness, hold opens warmth and colour. */
function RoomBar({ room, lights, act, onHold }: { room: string; lights: Device[]; act: Act; onHold: Hold }) {
  const ref = useRef<HTMLDivElement>(null), st = useRef<{ x: number; y: number; v: number; t: number; mode: "down" | "drag" | "held" | "scroll" } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [local, setLocal] = useState<number | null>(null);
  const on = lights.filter((l) => l.on), dim = lights.filter((l) => l.dimmable);
  const level = on.filter((l) => l.dimmable).reduce((s, l, _, a) => s + (l.brightness ?? 1) / a.length, 0) || (on.length ? 1 : 0);
  const glow = glowOf(lights), shown = local ?? level;
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => clear, []);
  return (
    <div ref={ref} className={`rbar ${on.length ? "lit" : ""} ${local != null ? "dragging" : ""}`} role="button" tabIndex={0} aria-label={`${room}, ${on.length} of ${lights.length} on`}
      style={{ ["--glow" as string]: glow ?? "none", ["--lv" as string]: String(shown) }}
      onPointerDown={(e) => { if (e.button > 0) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} st.current = { x: e.clientX, y: e.clientY, v: level, t: Date.now(), mode: "down" }; clear(); timer.current = setTimeout(() => { if (st.current?.mode === "down" && ref.current) { st.current.mode = "held"; onHold(rectOf(ref.current)); } }, 420); }}
      onPointerMove={(e) => {
        const s = st.current; if (!s || s.mode === "held" || s.mode === "scroll") return;
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (s.mode === "down") { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s.mode = "scroll"; clear(); return; } if (Math.abs(dx) > 12 && dim.length) { s.mode = "drag"; clear(); } else return; }
        const v = dragValue(s.v, s.x, e.clientX, ref.current?.clientWidth ?? 300); setLocal(v); act({ op: "brightness", ids: dim.map((l) => l.id), pct: Math.max(1, v * 100) }, false);
      }}
      onPointerUp={() => {
        const s = st.current; clear(); st.current = null;
        if (s?.mode === "down") act({ op: "many", ids: lights.map((l) => l.id), on: on.length === 0 });
        if (s?.mode === "drag" && local != null) act({ op: "brightness", ids: dim.map((l) => l.id), pct: Math.max(1, local * 100) }, true);
        setLocal(null);
      }}
      onPointerCancel={() => { clear(); st.current = null; setLocal(null); }} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") act({ op: "many", ids: lights.map((l) => l.id), on: on.length === 0 }); }}>
      <i className="rglow" style={{ width: `${Math.max(on.length ? 8 : 0, shown * 100)}%` }} />
      <span className="rname">{room}</span>
      <span className="rsub">{on.length ? `${lights.length === 1 ? "On" : on.length === lights.length ? "All on" : `${on.length} of ${lights.length} on`}${dim.length ? ` · ${Math.round(shown * 100)}%` : ""}` : "Off"}</span>
    </div>
  );
}

// ---------- Night, leaving and music lights, small ----------
/** "I'm back" also gets the music going on Bridger's Speakers (Permuta picks up where Spotify left off), unless something is already playing. */
export const BACK_SPEAKER = "Bridger's Speakers";
function Quick({ home, act, control, playing }: { home: SceneProps["home"]; act: Act; control: SceneProps["control"]; playing: boolean }) {
  if (!home) return null;
  const away = home.away;
  return (
    <div className="quick">
      <button className="qbtn" onClick={() => act({ op: "scene", name: "night" })}><Icon name="moon" /><span>Night</span></button>
      <button className={`qbtn ${away ? "on" : ""}`} onClick={() => { act({ op: "scene", name: away ? "returning" : "leaving" }); if (away && !playing) control({ action: "resume", speaker: BACK_SPEAKER }); }}><Icon name={away ? "home" : "walk"} /><span>{away ? "I'm back" : "I'm leaving"}</span></button>
      <button className={`qbtn ${home.musicLights ? "on" : ""}`} onClick={() => act({ op: "musicLights", on: !home.musicLights })}><Icon name="note" /><span>Music lights</span></button>
    </div>
  );
}


// ---------- the room sound map: drag the pin to where you are, and the speakers even out around it ----------
function RoomMap({ room, speakers, act }: { room: RoomSound; speakers: Device[]; act: Act }) {
  const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, "");
  const ent = useMemo(() => new Map(room.speakers.map((n) => [n, speakers.find((d) => norm(d.name) === norm(n) || norm(d.name) === norm(n) + "2")])), [room, speakers]);
  const live = [...ent.values()].filter((d): d is Device => !!d && d.on);
  const master = live.length ? live.reduce((a, d) => a + (d.volume ?? 0), 0) / live.length : 0;
  const [pin, setPin] = useState(room.pin);
  useEffect(() => { setPin(room.pin); }, [room.pin.x, room.pin.y]);   // eslint-disable-line react-hooks/exhaustive-deps
  const box = useRef<HTMLDivElement>(null), dragging = useRef(false), last = useRef(0);
  const send = (x: number, y: number, final: boolean) => {
    const t = Date.now(); if (!final && t - last.current < 250) return; last.current = t;
    const lv = roomLevels(room, x, y, master);
    for (const [n, v] of Object.entries(lv)) { const d = ent.get(n); if (d?.on) act({ op: "volume", id: d.id, level: v }, final); }
  };
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(room.w, ((e.clientX - r.left) / r.width) * room.w)), y: Math.max(0, Math.min(room.d, ((e.clientY - r.top) / r.height) * room.d)) }; };
  // kept inside the walls: an icon never pokes out, it sits against the inmost edge instead
  const pct = (x: number, y: number, r = "1.8") => ({ left: `clamp(calc(${r} * var(--u)), ${(x / room.w) * 100}%, calc(100% - ${r} * var(--u)))`, top: `clamp(calc(${r} * var(--u)), ${(y / room.d) * 100}%, calc(100% - ${r} * var(--u)))` });
  const ready = live.length > 0;
  return (
    <div className="card roommap">
      <div className="rm-side">
        <div className="cap">Room sound</div>
        <div className="small rm-hint">{ready ? "Drag the pin to where you are" : "Play music to balance"}</div>
        {room.spots.length > 0 && <div className="rm-spots">{room.spots.map((s) => {
          const num = s.name.match(/\d+/)?.[0] ?? "", words = s.name.replace(/\d+/g, "").trim().split(/\s+/), kind = /chair/i.test(s.name) ? "chair" : /bed/i.test(s.name) ? "bed" : "spot";
          return <button key={s.name} className="rm-spot" disabled={!ready} title={s.name} onClick={() => { setPin({ x: s.x, y: s.y }); send(s.x, s.y, true); }}>
            <span className="rm-spot-i">{kind === "chair" ? <Chair n={num} /> : kind === "bed" ? <Bed /> : <Icon name="pin" />}</span>
            <span className="rm-spot-t">{words[words.length - 1] || s.name}</span>
          </button>;
        })}</div>}
      </div>
      <div ref={box} className={`rm-box ${ready ? "" : "off"}`}
        onPointerDown={(e) => { if (!ready) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} dragging.current = true; const p = at(e); setPin(p); send(p.x, p.y, false); }}
        onPointerMove={(e) => { if (!dragging.current) return; const p = at(e); setPin(p); send(p.x, p.y, false); }}
        onPointerUp={(e) => { if (!dragging.current) return; dragging.current = false; const p = at(e); setPin(p); send(p.x, p.y, true); }}
        onPointerCancel={() => { dragging.current = false; }}>
        {room.markers.filter((m) => m.kind === "chair").map((m) => <span key={m.name} className="rm-chair" style={pct(m.x, m.y, "2.4")} title={m.name}><Chair n={m.name.match(/\d+/)?.[0] ?? ""} /></span>)}
        {room.at.filter((s) => ent.get(s.name)).map((s) => <span key={s.name} className={`rm-spk ${ent.get(s.name)?.on ? "on" : ""}`} style={pct(s.x, s.y, "1.7")} title={s.name}><Icon name="speaker" /></span>)}
        <span className="rm-pin" style={pct(pin.x, pin.y, "1.4")} />
      </div>
    </div>
  );
}

/** A chair seen from the side, with its number on the seat back. */
function Chair({ n }: { n: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden>
      <path d="M6 2.5h9.5a1.5 1.5 0 0 1 1.5 1.5v9H6z" fill="currentColor" opacity=".9" />
      <path d="M5 13h14v2.5H5z" fill="currentColor" />
      <path d="M6.5 15.5v6M17.5 15.5v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      {n && <text x="11.5" y="10.6" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="var(--bg, #15151a)" style={{ fontFamily: "var(--font-num)" }}>{n}</text>}
    </svg>
  );
}

function Bed() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden>
      <path d="M3 5v15M21 12v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <rect x="3" y="12" width="18" height="4" rx="1" fill="currentColor" />
      <rect x="5" y="8.5" width="5" height="3" rx="1.2" fill="currentColor" opacity=".8" />
    </svg>
  );
}
