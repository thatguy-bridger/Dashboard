"use client";
// The controller console, at the top of the Home page: what you usually do about now (learned from Home Assistant's history), the music
// with every speaker's volume, the room, and the lights as bars of their own light. Everything here is optimistic, like the tiles below it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Device } from "@/lib/ha";
import { suggest, type Habits, type Routine } from "@/lib/habits";
import { currentOf, glowOf, masterOf, MOODS, moodColor, moodNow, moodOps, parseRoom, plainName, planOf, speakerRows, spread, stepWords, whenWords, type Speakers } from "@/lib/console";
import { heldBy, holdStacks, matchAll, matchWords, stackLights, stackName, type Match, type Running } from "@/lib/lightstacks";
import { MAIN_SPEAKER } from "@/lib/speakers";
import { mockHabits } from "@/lib/mock";
import { dragValue } from "@/lib/tile";
import { rgbVar, tintFor } from "@/lib/color";
import { fmtTime } from "@/lib/format";
import type { Rect } from "@/lib/popover";
import type { Call } from "@/lib/useApi";
import type { SceneProps } from "@/scenes/types";
import { Icon } from "./Icon";
import { ArtTile, Transport } from "./widgets";
import { PlayEntry } from "./playpanel";
import { RoomMap } from "./roommap";
import { useFitted } from "./fitted";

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

export function Console(p: SceneProps & { devices: Device[]; lights: Device[]; act: Act; running: Running | null; steady: boolean; onLights: (title: string, ids: string[], a: Rect) => void; onDevices: () => void }) {
  const { devices, lights, act } = p, box = useFitted<HTMLElement>();
  const room = useMemo(() => parseRoom(p.ctx?.extra?.roomsound), [p.ctx?.extra?.roomsound]);
  const speakers = useMemo(() => speakerRows(p.home?.devices ?? devices, devices.filter((d) => d.kind === "media"), room?.speakers ?? []), [p.home?.devices, devices, room]);
  const every = useMemo(() => [...(speakers.main ? [speakers.main] : []), ...speakers.members, ...speakers.others], [speakers]);
  const habits = useHabits(p.call, every.map((s) => s.id).sort(), p.now);
  const minute = Math.floor(p.now / 60e3);
  const cur = useMemo(() => currentOf(devices), [devices]);
  const routine = useMemo(() => suggest(habits, minute * 60e3, cur), [habits, minute, cur]);
  return (
    <section ref={box} className="console fitted">
      <div className="ccol" data-col>
        <NextUp r={routine} habits={habits} now={p.now} devices={devices} musicPlaying={!!p.music?.playing} act={act} control={p.control} />
        <MusicDeck {...p} speakers={speakers} />
        {room && <RoomMap room={room} speakers={every} act={act} />}
      </div>
      <div className="ccol" data-col>
        <Quick home={p.home} act={act} control={p.control} playing={!!p.music?.playing} />
        <LightsBoard lights={lights} fans={devices.filter((d) => d.kind === "fan")} act={act} running={p.running} steady={p.steady} onLights={p.onLights} onDevices={p.onDevices} />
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
        <div className="nu-why"><span className="nu-meter" aria-hidden><i style={{ width: `${pct}%` }} /></span><span className="fit">{shown.days} of the last {shown.of} days · around {fmtTime(shown.at)}</span></div>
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
function MusicDeck(p: SceneProps & { speakers: Speakers; act: Act }) {
  const [open, setOpen] = useState(false);
  const m = p.music, { main, members, others } = p.speakers, loose = main ? others : [...members, ...others], live = loose.filter((s) => s.on);
  const levels = live.map((s) => s.volume ?? 0);
  const [pal0, pal1] = m?.palette ?? [];
  const tint = pal0 ?? p.theme.accent;
  const setAll = (v: number, final: boolean) => { const next = spread(levels, v); live.forEach((s, i) => p.act({ op: "volume", id: s.id, level: next[i] }, final)); };
  const fader = (s: Device, head = false) => <Groove key={s.id} label={s.name} icon="speaker" master={head} value={s.volume ?? 0} onChange={(v, f) => p.act({ op: "volume", id: s.id, level: Math.round(v * 100) / 100 }, f)} />;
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
        {main && (
          <div className="gstack">
            {main.on ? fader(main, true) : <div className="offline small head"><Icon name="speaker" />{main.name} · off</div>}
            {members.length > 0 && <button className={`gopen ${open ? "on" : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? "Hide the speakers in the group" : "Show the speakers in the group"}>{members.length}<span className="gchev" /></button>}
          </div>
        )}
        {main && open && members.filter((s) => s.on).map((s) => <div key={s.id} className="gmember">{fader(s)}</div>)}
        {main && open && members.some((s) => !s.on) && <div className="offline small gmember"><Icon name="speaker" />{members.filter((s) => !s.on).map((s) => s.name).join(", ")} · off</div>}
        {!main && live.length > 1 && <Groove label="All speakers" icon="speaker" value={masterOf(levels)} onChange={setAll} master />}
        {loose.map((s) => (s.on ? fader(s) : <div key={s.id} className="offline small"><Icon name="speaker" />{s.name} · off</div>))}
        {!main && !loose.length && <div className="small">No speakers chosen for Home. Pick them in Permuta → Home → Speakers.</div>}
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
      <div ref={ref} className="gtrack" role="slider" tabIndex={0} aria-label={`${label} ${icon === "fan" ? "speed" : "volume"}`} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}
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

// ---------- the lights: the ones that look the same stack into one bar ----------
function LightsBoard({ lights, fans, act, running, steady, onLights, onDevices }: { lights: Device[]; fans: Device[]; act: Act; running: Running | null; steady: boolean; onLights: (title: string, ids: string[], a: Rect) => void; onDevices: () => void }) {
  const bulbs = useMemo(() => lights.filter((l) => l.kind === "light"), [lights]), plugs = lights.filter((l) => l.kind === "plug");
  const before = useRef<string[][]>([]);
  const stacks = useMemo(() => { const s = steady && before.current.length ? holdStacks(bulbs, before.current) : stackLights(bulbs, before.current); before.current = s.map((g) => g.map((l) => l.id)); return s; }, [bulbs, steady]);
  const [open, setOpen] = useState<string[]>([]);                              // the stacks showing their lights, by their first light
  const [said, setSaid] = useState<string | null>(null);                       // which lights "Set all" couldn't change
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 8000); return () => clearTimeout(t); }, [said]);
  const mood = running ? null : moodNow(lights);
  const setAll = (m: Match) => { m.ops.forEach((o) => act(o)); setSaid(matchWords(m) || null); };
  const bar = (ls: Device[], name: string) => <LightBar name={name} lights={ls} act={act} held={ls.some((l) => heldBy(running, l.id))} onHold={(a) => onLights(name, ls.map((l) => l.id), a)} />;
  const rows = stacks.reduce((n, s) => n + 1 + (s.length > 1 && open.includes(s[0].id) ? s.length : 0), 0);      // when the lights match there are only a few bars: everything grows so the card has no hole
  return (
    <div className={`card board ${rows <= 3 ? "few" : ""}`}>
      {running
        ? <div className="holding" role="status"><Icon name={running.stop.op === "musicLights" ? "note" : "moon"} /><div className="holding-t"><b className="fit">{running.title}</b><span className="fit">{running.why}</span></div><button className="chip" onClick={() => act(running.stop)}>Stop</button></div>
        : <div className="board-h" data-row>
            {MOODS.map((m) => (
              <button key={m.id} className={`mood ${mood === m.id ? "on" : ""}`} onClick={() => moodOps(m.id, lights).forEach((b) => act(b))} style={{ ["--mc" as string]: moodColor(m.k), ["--mo" as string]: String(0.25 + m.pct / 133) }}>
                {m.pct > 0 && <span className="mood-dot" />}{m.label}
              </button>
            ))}
            <button className="mood more" onClick={(e) => onLights("All lights", lights.map((l) => l.id), rectOf(e.currentTarget))}>All lights</button>
          </div>}
      <div className="bars">
        {stacks.map((s) => {
          const id = s[0].id, many = s.length > 1, isOpen = many && open.includes(id), name = stackName(s, bulbs), m = running ? null : matchAll(s[0], bulbs);
          return (
            <div key={id} className={`lstack ${isOpen ? "open" : ""}`}>
              <div className="gstack">
                {many ? <div className={`pile ${s.some((l) => heldBy(running, l.id)) ? "held" : ""}`} data-n={Math.min(3, s.length)}>{bar(s, name)}</div> : bar(s, name)}
                {!!m?.ops.length && <button className="setall" onClick={() => setAll(m)} aria-label={`Set all lights to the color and brightness of ${name}`} style={{ ["--mc" as string]: tintFor(s[0]) }}><i /><span>Set all to this</span></button>}
                {many && <button className={`gopen ${isOpen ? "on" : ""}`} onClick={() => setOpen((o) => (isOpen ? o.filter((x) => x !== id) : [...o, id]))} aria-expanded={isOpen} aria-label={isOpen ? "Hide the lights in the stack" : "Show the lights in the stack"}>{s.length}<span className="gchev" /></button>}
              </div>
              {isOpen && s.map((l) => <div key={l.id} className="gmember">{bar([l], l.name)}</div>)}
            </div>
          );
        })}
      </div>
      {said && <div className="small said" role="status">{said}</div>}
      {fans.map((f) => {
          const steps = f.speedCount && f.speedCount > 1 ? f.speedCount : 0;
          const set = (v: number, fin: boolean) => act({ op: "fan", id: f.id, pct: Math.round((steps ? Math.round(v * steps) / steps : v) * 100) }, fin);
          return <div key={f.id} className="gstack fanrow">
            <Groove label={plainName(f.name)} icon="fan" value={f.on ? f.percentage ?? 1 : 0} onChange={set} />
            <button className={`gopen ${f.on ? "on" : ""}`} onClick={() => act({ op: "toggle", id: f.id, on: !f.on })}>{f.on ? "On" : "Off"}</button>
          </div>;
      })}
      <div className="plugs" style={{ ["--cols" as string]: String(plugs.length < 4 ? plugs.length + 1 : Math.ceil((plugs.length + 1) / 2)) }}>
        {plugs.map((d) => <button key={d.id} className={`plug ${d.on ? "on" : ""}`} aria-pressed={d.on} onClick={() => act({ op: "toggle", id: d.id, on: !d.on })}><Icon name="bolt" /><span className="ptext"><span className="pname fit">{plainName(d.name)}</span><span className="pstate">{d.on ? "On" : "Off"}</span></span></button>)}
        <button className="plug more" onClick={onDevices}><Icon name="home" /><span className="ptext"><span className="pname fit">Every device</span></span></button>
      </div>
    </div>
  );
}

/** One light, or a stack of lights that look the same: it glows in their color. Tap switches, drag sets the brightness, hold opens warmth and color. `held`: a scene has them. */
function LightBar({ name, lights, act, held, onHold }: { name: string; lights: Device[]; act: Act; held: boolean; onHold: Hold }) {
  const ref = useRef<HTMLDivElement>(null), st = useRef<{ x: number; y: number; v: number; mode: "down" | "drag" | "held" | "scroll" } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [local, setLocal] = useState<number | null>(null);
  const ids = lights.map((l) => l.id), lit = lights.some((l) => l.on), dim = lights.filter((l) => l.dimmable).map((l) => l.id);
  const level = !lit ? 0 : lights[0].dimmable ? lights.reduce((s, l) => s + (l.brightness ?? 1) / lights.length, 0) : 1;
  const shown = local ?? level;
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => clear, []);
  const toggle = () => act({ op: "many", ids, on: !lit });
  const drop = () => { if (st.current?.mode === "drag" && local != null) act({ op: "brightness", ids: dim, pct: Math.max(1, local * 100) }, true); clear(); st.current = null; setLocal(null); };
  return (
    <div ref={ref} className={`rbar ${lit ? "lit" : ""} ${local != null ? "dragging" : ""} ${held ? "held" : ""}`} role="button" tabIndex={held ? -1 : 0} aria-disabled={held} aria-label={`${name}, ${lit ? (dim.length ? `${Math.round(shown * 100)}%` : "on") : "off"}`}
      style={{ ["--glow" as string]: glowOf(lights.slice(0, 1)) ?? "none", ["--lv" as string]: String(shown) }}
      onPointerDown={(e) => { if (e.button > 0 || held) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} st.current = { x: e.clientX, y: e.clientY, v: level, mode: "down" }; clear(); timer.current = setTimeout(() => { if (st.current?.mode === "down" && ref.current) { st.current.mode = "held"; onHold(rectOf(ref.current)); } }, 420); }}
      onPointerMove={(e) => {
        const s = st.current; if (!s || s.mode === "held" || s.mode === "scroll") return;
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (s.mode === "down") { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s.mode = "scroll"; clear(); return; } if (Math.abs(dx) > 12 && dim.length) { s.mode = "drag"; clear(); } else return; }
        const v = dragValue(s.v, s.x, e.clientX, ref.current?.clientWidth ?? 300); setLocal(v); act({ op: "brightness", ids: dim, pct: Math.max(1, v * 100) }, false);
      }}
      onPointerUp={() => { if (st.current?.mode === "down") toggle(); drop(); }} onPointerCancel={drop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (held) return;
        const d = e.key === "ArrowRight" ? 0.05 : e.key === "ArrowLeft" ? -0.05 : 0;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } else if (d && dim.length && lit) { e.preventDefault(); act({ op: "brightness", ids: dim, pct: Math.max(1, Math.min(100, (level + d) * 100)) }); }
      }}>
      <i className="rglow" style={{ width: `${Math.max(lit ? 8 : 0, shown * 100)}%` }} />
      <span className="rname" data-fit>{name}</span>
      <span className="rsub">{lit || local != null ? (dim.length ? `${Math.round(shown * 100)}%` : "On") : "Off"}</span>
    </div>
  );
}

// ---------- Night, leaving and music lights, small ----------
/** "I'm back" also gets the music going on Bridger's Speakers (Permuta picks up where Spotify left off), unless something is already playing. */
function Quick({ home, act, control, playing }: { home: SceneProps["home"]; act: Act; control: SceneProps["control"]; playing: boolean }) {
  if (!home) return null;
  const away = home.away;
  return (
    <div className="quick">
      <button className="qbtn" onClick={() => act({ op: "scene", name: "night" })}><Icon name="moon" /><span>Night</span></button>
      <button className={`qbtn ${away ? "on" : ""}`} onClick={() => { act({ op: "scene", name: away ? "returning" : "leaving" }); if (away && !playing) control({ action: "resume", speaker: MAIN_SPEAKER.name }); }}><Icon name={away ? "home" : "walk"} /><span>{away ? "I'm back" : "I'm leaving"}</span></button>
      <button className={`qbtn ${home.musicLights ? "on" : ""}`} onClick={() => act({ op: "musicLights", on: !home.musicLights })}><Icon name="note" /><span>Music lights</span></button>
    </div>
  );
}
