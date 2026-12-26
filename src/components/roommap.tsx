"use client";
// The room, drawn the way Permuta draws it (Music → Room) in its true shape: the floor with its faint dots, the bed, desk and chairs, the speakers with a ring for how loud each is,
// and the pin with its glow. Drag the pin, or tap a chair, the bed or a saved spot, and the speakers even out there.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Device } from "@/lib/ha";
import { roomBalance, type RoomSound } from "@/lib/console";
import { dotsOf, drawAt, feet, landing, placeNames, placesOf, REACH, standingOn, type Tag } from "@/lib/roommap";
import { contain } from "@/lib/noscroll";
import { norm } from "@/lib/speakers";

type Act = (body: Record<string, unknown>, final?: boolean) => void;
const SPK = 2.15, TILE = 1.65, NAME_H = 1.9;                                  // half a speaker, half a marker, and a line of text, in units (1 unit = 1% of the shorter screen side)
const wide = (s: string, per: number) => s.length * per + 1.2;               // about how wide a name comes out

export function RoomMap({ room, speakers, act }: { room: RoomSound; speakers: Device[]; act: Act }) {
  const ent = useMemo(() => new Map(room.speakers.map((n) => [n, speakers.find((d) => norm(d.name) === norm(n) || norm(d.name) === norm(n) + "2")])), [room, speakers]);
  const live = [...ent.values()].filter((d): d is Device => !!d && d.on), ready = live.length > 0;
  const master = live.length ? live.reduce((a, d) => a + (d.volume ?? 0), 0) / live.length : 0;
  const places = useMemo(() => placesOf(room), [room]);
  const [pin, setPin] = useState(room.pin), [moving, setMoving] = useState(false);
  useEffect(() => { setPin(room.pin); }, [room.pin.x, room.pin.y]);   // eslint-disable-line react-hooks/exhaustive-deps
  const floor = useRef<HTMLDivElement>(null), last = useRef(0);
  // the floor is the biggest one of the room's shape that fits in the card, whatever height the card gets; its icons and names shrink with it when it's small
  const wrap = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0, u: 8 }), ratio = room.w / room.d;
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    const run = () => {
      const cs = getComputedStyle(el), top = parseFloat(cs.paddingTop), side = parseFloat(cs.paddingLeft), u = side / 2, f = contain(el.clientWidth - 2 * side, el.clientHeight - top, ratio);
      const next = { ...f, u: u * Math.max(0.7, Math.min(1.15, f.w / (u * 52))) };
      setSize((s) => (Math.abs(s.w - next.w) < 0.5 && Math.abs(s.h - next.h) < 0.5 && Math.abs(s.u - next.u) < 0.02 ? s : next));
    };
    run(); if (typeof ResizeObserver === "undefined") return; const ro = new ResizeObserver(run); ro.observe(el); return () => ro.disconnect();
  }, [ratio]);
  const across = size.w > 0 ? size.w / size.u : 64;                           // the floor's width in units, to know how much room the names have

  // ----- moving the pin. The overall loudness is taken when the finger goes down, so it doesn't drift while the balance changes under it. -----
  const grip = useRef<{ x: number; y: number; master: number; moved: boolean } | null>(null);
  const send = (p: { x: number; y: number }, loud: number, final: boolean) => {
    const t = Date.now(); if (!final && t - last.current < 250) return; last.current = t;
    const on = room.speakers.filter((n) => ent.get(n)?.on);
    for (const [n, v] of Object.entries(roomBalance(room, p.x, p.y, loud, on))) act({ op: "volume", id: ent.get(n)!.id, level: v }, final);
  };
  const go = (p: { x: number; y: number }, loud: number, final: boolean) => { setPin({ x: p.x, y: p.y }); send(p, loud, final); };
  const at = (e: React.PointerEvent, tap: boolean) => {
    const r = floor.current!.getBoundingClientRect(), perMeter = r.width / room.w;
    return landing(room, places, (e.clientX - r.left) / perMeter, (e.clientY - r.top) / perMeter, tap ? Math.max(REACH, (TILE + 1) * (r.width / across) / perMeter) : REACH);   // a tap anywhere on a chair means the chair
  };
  const step = (e: React.KeyboardEvent) => {
    const s = e.shiftKey ? 0.3 : 0.05, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    if (d && ready) { e.preventDefault(); go(landing(room, [], pin.x + d[0], pin.y + d[1]), master, true); }
  };

  // ----- where everything goes -----
  const k = across / room.w, here = standingOn(places, pin);                  // units per meter
  const drawn = useMemo(() => drawAt(room.at.map((s) => ({ x: s.x * k, y: s.y * k })), places.map((m) => ({ x: m.x * k, y: m.y * k })), across, room.d * k, { speaker: SPK, place: TILE }), [room, places, across, k]);
  const spk = room.at.map((s, i) => {
    const d = ent.get(s.name), at = drawn.speakers[i];
    return { name: s.name, on: !!d?.on, level: d?.on ? d.volume ?? 0 : 0, note: d?.on ? `${Math.round((d.volume ?? 0) * 100)}%` : d ? "off" : "away", icon: /mini/i.test(s.name) ? "mini" : "speaker", x: at.x, y: at.y };
  });
  const { names, dots } = useMemo(() => {
    const tags: Tag[] = [...room.at.map((s, i) => ({ key: `s:${s.name}`, ...drawn.speakers[i], r: SPK, w: wide(`${s.name}88%`, 0.8), h: NAME_H, low: s.y > room.d * 0.6 })), ...places.map((m, i) => ({ key: `m:${m.name}`, ...drawn.places[i], r: TILE, w: wide(m.name, 0.78), h: NAME_H }))];
    const names = placeNames(tags, across, room.d * k), box = (x: number, y: number, w: number, h: number) => ({ l: (x - w / 2) / k, r: (x + w / 2) / k, t: (y - h / 2) / k, b: (y + h / 2) / k });
    return { names, dots: dotsOf(room.w, room.d, tags.flatMap((t) => [box(t.x, t.y, 2 * t.r + 0.8, 2 * t.r + 0.8), box(names[t.key].x, names[t.key].y, t.w, t.h)])) };
  }, [room, places, drawn, across, k]);
  const pr = here ? 2.45 : 1.8, mark = here ? drawn.places[places.indexOf(here)] : { x: pin.x * k, y: pin.y * k };
  const dot = { x: Math.max(pr, Math.min(across - pr, mark.x)), y: Math.max(pr, Math.min(room.d * k - pr, mark.y)) };      // the pin, inside the walls too
  const put = (x: number, y: number) => ({ left: `${(x / across) * 100}%`, top: `${(y / (room.d * k)) * 100}%` });

  return (
    <div className={`card roommap ${ready ? "" : "off"}`} >
      <div ref={wrap} className="rm-wrap">
       <div className="rm-fit" style={{ width: size.w, height: size.h, ["--u" as string]: `${size.u}px` }}>
        <span className="rm-len top">{feet(room.w)}</span><span className="rm-len left"><i>{feet(room.d)}</i></span>
        <div ref={floor} className={`rm-floor ${moving ? "moving" : ""}`} role="group" aria-label={`The room. The speakers are even at ${here?.name ?? "the pin"}`} tabIndex={0} onKeyDown={step}
          onPointerDown={(e) => { if (!ready || e.button > 0) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} grip.current = { x: e.clientX, y: e.clientY, master, moved: false }; setMoving(true); go(at(e, true), master, false); }}
          onPointerMove={(e) => { const g = grip.current; if (!g) return; if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 8) return; g.moved = true; go(at(e, false), g.master, false); }}
          onPointerUp={(e) => { const g = grip.current; if (!g) return; grip.current = null; setMoving(false); go(at(e, !g.moved), g.master, true); }}
          onPointerCancel={() => { const g = grip.current; if (!g) return; grip.current = null; setMoving(false); send(pin, g.master, true); }}>
          <svg className="rm-draw" viewBox={`0 0 ${room.w} ${room.d}`} aria-hidden>
            <defs><radialGradient id="rm-glow" gradientUnits="userSpaceOnUse" cx={dot.x / k} cy={dot.y / k} r={1.1}><stop offset="0" stopColor="var(--accent)" stopOpacity={ready ? 0.3 : 0.14} /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></radialGradient></defs>
            <rect width={room.w} height={room.d} fill="url(#rm-glow)" />
            {dots.map((p) => <circle key={`${p.x},${p.y}`} cx={p.x} cy={p.y} r={0.011} className="rm-dot" />)}
            {spk.map((s) => <line key={s.name} x1={dot.x / k} y1={dot.y / k} x2={s.x / k} y2={s.y / k} className={`rm-line ${s.on ? "on" : ""}`} vectorEffect="non-scaling-stroke" />)}
          </svg>
          {places.map((m, i) => (
            <span key={m.name}>
              <button className={`rm-tile ${here === m ? "here" : ""}`} style={put(drawn.places[i].x, drawn.places[i].y)} disabled={!ready} aria-label={`Move the pin to ${m.name}`} onClick={(e) => { if (e.detail === 0) go(m, master, true); }}>
                <Glyph kind={m.kind} />{m.tuned && here !== m && <i className="rm-tuned" title="Balanced by ear here"><svg viewBox="0 0 12 12" width="1em" height="1em" aria-hidden><path d="M3 1.5v9M6 1.5v9M9 1.5v9" /><circle cx="3" cy="7.5" r="1.3" /><circle cx="6" cy="4" r="1.3" /><circle cx="9" cy="6.8" r="1.3" /></svg></i>}
              </button>
              <span className="rm-name" style={put(names[`m:${m.name}`].x, names[`m:${m.name}`].y)}>{m.name}</span>
            </span>
          ))}
          {spk.map((s) => (
            <span key={s.name}>
              <span className={`rm-spk ${s.on ? "on" : ""}`} style={put(s.x, s.y)}>
                <svg viewBox="0 0 42 42" aria-hidden><circle cx="21" cy="21" r="19" className="rm-ring" /><circle cx="21" cy="21" r="19" className="rm-level" pathLength={100} strokeDasharray={`${s.level * 100} 100`} /></svg>
                <Glyph kind={s.icon} />
              </span>
              <span className="rm-name spk" style={put(names[`s:${s.name}`].x, names[`s:${s.name}`].y)}>{s.name}<b>{s.note}</b></span>
            </span>
          ))}
          <span className={`rm-pin ${here ? "on" : ""}`} style={put(dot.x, dot.y)}>{here && <Glyph kind={here.kind} />}</span>
          {!ready && <span className="rm-wait">Play music to move the pin</span>}
        </div>
       </div>
      </div>
    </div>
  );
}

/** The markers and speakers as solid little pictures, the same ones Permuta shows. */
function Glyph({ kind }: { kind: string }) {
  const body = kind === "bed" ? <><path d="M4 11.2V7.6A2.6 2.6 0 0 1 6.6 5h10.8A2.6 2.6 0 0 1 20 7.6v3.6h-1.6v-1a1.5 1.5 0 0 0-1.5-1.5h-2.6a1.5 1.5 0 0 0-1.5 1.5v1h-1.6v-1a1.5 1.5 0 0 0-1.5-1.5H7.1a1.5 1.5 0 0 0-1.5 1.5v1z" /><path d="M4.4 12.3h15.2a2.4 2.4 0 0 1 2.4 2.4v4.4a.9.9 0 0 1-1.8 0v-1.3H3.8v1.3a.9.9 0 0 1-1.8 0v-4.4a2.4 2.4 0 0 1 2.4-2.4z" /></>
    : kind === "desk" ? <><path fillRule="evenodd" d="M4 3.8h16A2.2 2.2 0 0 1 22.2 6v9a2.2 2.2 0 0 1-2.2 2.2H4A2.2 2.2 0 0 1 1.8 15V6A2.2 2.2 0 0 1 4 3.8zm0 1.7a.5.5 0 0 0-.5.5v7h17V6a.5.5 0 0 0-.5-.5z" /><path d="M9.9 17.2h4.2l.5 2.3h1.2a.75.75 0 0 1 0 1.5H8.2a.75.75 0 0 1 0-1.5h1.2z" /></>
    : kind === "chair" ? <><path d="M7.4 2.5h9.2a1.9 1.9 0 0 1 1.9 2.1l-.8 7.2H6.3l-.8-7.2a1.9 1.9 0 0 1 1.9-2.1z" /><path d="M5.6 13h12.8a1.3 1.3 0 0 1 1.3 1.3v1.2a1.3 1.3 0 0 1-1.3 1.3H5.6a1.3 1.3 0 0 1-1.3-1.3v-1.2A1.3 1.3 0 0 1 5.6 13z" /><path d="M5.5 17.8h2v3.2a1 1 0 0 1-2 0zM16.5 17.8h2v3.2a1 1 0 0 1-2 0z" /></>
    : kind === "speaker" ? <path fillRule="evenodd" d="M8 2h8a2.5 2.5 0 0 1 2.5 2.5v15A2.5 2.5 0 0 1 16 22H8a2.5 2.5 0 0 1-2.5-2.5v-15A2.5 2.5 0 0 1 8 2zm4 2.6a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zm0 5.2a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8zm0 2a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8z" />
    : kind === "mini" ? <circle cx="12" cy="12" r="7.5" />
    : <><circle cx="12" cy="7.5" r="5" /><path d="M11.1 12.4h1.8v7.8a.9.9 0 0 1-1.8 0z" /></>;
  return <svg className="rm-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden>{body}</svg>;
}
