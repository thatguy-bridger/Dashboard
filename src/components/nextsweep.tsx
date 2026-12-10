"use client";
// The TV's "up next" and its song change (the path and timing are in src/lib/sweep.ts).
//   waiting   a column at the right edge: the next song's cover in front with "Up next" and its name on it, the next few covers tucked behind and
//             below it, each a little smaller with a strip of its art showing (places in src/lib/stack.ts upPlace)
//   change    the front cover sets off across the screen; as its leading edge passes, the old title and lyrics are wiped away and the new
//             ones are already there behind it; it grows into the big cover's place and becomes it; the column scrolls up one
// Only transforms move, as keyframe animations the browser runs by itself, so a slow TV doesn't stutter:
//   the wipe moves a box that clips (overflow: hidden) one way and its contents the same distance back, so the text stays still and the
//   clip line travels. The old text is a frozen copy of the text column as it last looked.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { stackCards, UP, upHeight, upPlace, type StackCard } from "@/lib/stack";
import { SWEEP, sweepPlan, type Box } from "@/lib/sweep";
import type { PredMusic } from "@/lib/predict";

export type Sweep = { heroSrc: string | null; ghost: string | null; flying: StackCard | null; up: StackCard[]; run: number };

const same = (a: StackCard[], b: StackCard[]) => a.length === b.length && a.every((c, i) => c.id === b[i].id && c.art === b[i].art && c.track === b[i].track);

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** A TV stick or other small chip (Fire TV and friends): the wipe gets a hard edge, since a moving soft mask is costly there. */
export const lowPower = () => typeof navigator !== "undefined" && (/\bAFT|Silk|Android TV|BRAVIA|SMART-TV|Tizen|Web0S|CrKey/i.test(navigator.userAgent) || (navigator.hardwareConcurrency ?? 8) <= 4);
const box = (r: DOMRect): Box => ({ x: r.left, y: r.top, w: r.width, h: r.height });
const OFFSETS = [0, SWEEP.cross, 1];
const EASES = [SWEEP.crossEase, SWEEP.landEase, "linear"];

/** `bodyRef` holds the Music screen body (the big cover is `.art.hero`, the text column `.mmeta`). */
export function useSweep(m: PredMusic | null, art: string | null, bodyRef: React.RefObject<HTMLElement | null>, enabled: boolean): Sweep {
  const id = m?.trackId ?? m?.track ?? "";
  const up = useMemo(() => stackCards(m, UP.shown + 1), [m]); // eslint-disable-line react-hooks/exhaustive-deps   (one more waits hidden at the back)
  const [st, setSt] = useState<Sweep>({ heroSrc: art, ghost: null, flying: null, up, run: 0 });
  const prev = useRef<{ id: string; up: StackCard[]; art: string | null }>({ id, up, art });
  const snap = useRef<string | null>(null);
  const running = useRef(false);
  const stale = useRef<string | null>(null);
  const anims = useRef<Animation[]>([]);
  const timer = useRef(0);

  const stop = () => { anims.current.forEach((a) => a.cancel()); anims.current = []; window.clearTimeout(timer.current); };

  // after every draw: remember how the text column looks (for the wipe), or start the change when the song is new
  useLayoutEffect(() => {
    const p = prev.current;
    const meta = bodyRef.current?.querySelector<HTMLElement>(".mmeta");
    if (p.id === id) {
      prev.current = { id, up, art };
      if (running.current) return;
      if (meta) snap.current = meta.innerHTML;
      setSt((s) => (same(s.up, up) ? s : { ...s, up }));
      return;
    }
    prev.current = { id, up, art };
    stale.current = p.art;
    const interrupted = running.current;                               // another change while one is still running (a fast skip): finish it and just swap,
    stop();                                                            // rather than start a second sweep over the first
    if (interrupted) meta?.classList.remove("sweeping");
    if (interrupted || !enabled || !p.id || !snap.current || reduced()) {           // first song, less motion, or mid-change: just swap
      running.current = false;
      setSt((s) => ({ ...s, heroSrc: art && art !== p.art ? art : s.heroSrc, ghost: null, flying: null, up }));
      return;
    }
    running.current = true;
    const card: StackCard = p.up[0]?.id === id ? p.up[0] : { id, track: m?.track ?? "", artist: m?.artist ?? "", art: m?.art ?? art ?? undefined };
    setSt((s) => ({ heroSrc: p.art ?? s.heroSrc, ghost: snap.current, flying: card, up: s.up, run: s.run + 1 }));
  });

  // the change itself: a handful of keyframe animations started together
  useLayoutEffect(() => {
    if (!st.flying) return;
    const body = bodyRef.current;
    const hero = body?.querySelector<HTMLElement>(".art.hero");
    const meta = body?.querySelector<HTMLElement>(".mmeta");
    const ghost = body?.querySelector<HTMLElement>(".sweep-ghost");
    const ghostIn = ghost?.firstElementChild as HTMLElement | null;
    const fly = document.querySelector<HTMLElement>(".sweep-fly");
    const peek = document.querySelector<HTMLElement>(".upcard.lead");
    if (!body || !hero || !meta || !fly || typeof fly.animate !== "function") { finish(); return; }

    const to = box(hero.getBoundingClientRect());
    const pr = peek?.getBoundingClientRect();
    const size = pr && pr.width ? pr.width : to.w * 0.3;
    const from: Box = pr && pr.width ? box(pr) : { x: window.innerWidth + 8, y: to.y + to.h / 2 - size / 2, w: size, h: size };
    const mr = meta.getBoundingClientRect();
    const F = lowPower() ? 0 : Math.round(to.w * 0.08);
    const plan = sweepPlan(from, to, { left: mr.left, width: mr.width }, F);
    const W = mr.width, S = Math.max(W, plan.shift[0]);
    const len = SWEEP.length * ((window as unknown as { __sweepSlow?: number }).__sweepSlow || 1);      // __sweepSlow: slow motion for checking it in a preview
    const opts = { duration: len, fill: "forwards" as const };
    const kf = (vals: string[]) => vals.map((transform, i) => ({ offset: OFFSETS[i], easing: EASES[i], transform }));
    const out: Animation[] = [];

    // the travelling cover: the big cover's size, scaled down, from the peek across the text and onto the big cover
    Object.assign(fly.style, { width: `${to.w}px`, height: `${to.h}px`, borderRadius: getComputedStyle(hero).borderRadius });
    // "fixed" is measured from a moved ancestor here, not the screen: find where (0, 0) really is
    fly.style.transform = "none";
    const o = fly.getBoundingClientRect();
    out.push(fly.animate(kf(plan.card.map((c) => `translate3d(${c.x - o.left}px, ${c.y - o.top}px, 0) scale(${c.scale})`)), opts));
    // the new text: shown right of the edge (its box moved right by the shift, its contents moved back)
    out.push(meta.animate(kf(plan.shift.map((s) => `translate3d(${s}px, 0, 0)`)), opts));
    for (const c of Array.from(meta.children) as HTMLElement[]) out.push(c.animate(kf(plan.shift.map((s) => `translate3d(${-s}px, 0, 0)`)), opts));
    // the old text: shown left of the edge (a box as wide as the travel, its right side on the edge)
    // a soft edge: the new text fades in over F px right of the line while the old one fades out over the same F px
    // (.sweeping also widens the box F px to the left without moving the text, so it can end a strip left of the text)
    meta.style.setProperty("--sweep-f", `${F}px`);
    if (F > 0) meta.classList.add("sweeping");
    ghost?.classList.toggle("hard", F === 0);
    if (ghost && ghostIn) {
      ghost.style.setProperty("--sweep-f", `${F}px`);
      Object.assign(ghost.style, { left: `${meta.offsetLeft}px`, top: `${meta.offsetTop}px`, width: `${S + F}px`, height: `${meta.offsetHeight}px` });
      Object.assign(ghostIn.style, { width: `${W}px`, height: `${meta.offsetHeight}px` });
      out.push(ghost.animate(kf(plan.shift.map((s) => `translate3d(${s - S}px, 0, 0)`)), opts));
      out.push(ghostIn.animate(kf(plan.shift.map((s) => `translate3d(${S - s}px, 0, 0)`)), opts));
    }
    anims.current = out;
    timer.current = window.setTimeout(finish, len + 30);
    function finish() {
      // the big cover takes the new art under the travelling one, then the travelling one goes
      setSt((s) => ({ ...s, heroSrc: s.flying?.art ?? s.heroSrc, ghost: null }));
      timer.current = window.setTimeout(() => {
        anims.current.forEach((a) => a.cancel()); anims.current = [];
        meta?.classList.remove("sweeping");
        running.current = false;
        setSt((s) => ({ ...s, flying: null, up: prev.current.up }));
      }, 140);
    }
    return () => { stop(); meta?.classList.remove("sweeping"); };
  }, [st.run]); // eslint-disable-line react-hooks/exhaustive-deps

  // the real (preloaded) cover arrives: use it, but never bring back the old song's
  useEffect(() => {
    if (!art || art === stale.current || running.current) return;
    setSt((s) => (s.flying ? s : { ...s, heroSrc: art }));
  }, [art, st.flying]);

  useEffect(() => () => stop(), []);
  return st;
}

/** The old text during a change (inside the Music screen body, over the text column). */
export function SweepGhost({ s }: { s: Sweep }) {
  if (!s.ghost) return null;
  return <div className="sweep-ghost" aria-hidden><div className="mmeta ghost-in" dangerouslySetInnerHTML={{ __html: s.ghost }} /></div>;
}

/** The up-next column at the right edge, and the cover crossing the screen. Not tappable.
 *  Cards are placed with transforms only (upPlace), keyed by song, so when the front one flies off the rest slide up a slot on their own. */
export function SweepLayer({ s }: { s: Sweep }) {
  const out = s.flying && s.up[0]?.id === s.flying.id ? 1 : 0;       // the front card is the one flying across: the rest move up
  const top = s.up[out];
  const place = (slot: number) => {
    const p = upPlace(slot);
    return { transform: `translate3d(calc(${p.x.toFixed(4)} * var(--peek)), calc(${p.y.toFixed(4)} * var(--peek)), 0) scale(${p.scale})`, opacity: p.opacity, zIndex: p.z };
  };
  return (
    <>
      {s.up.length > 0 && (
        <div className="upstack" aria-hidden>
          <div className="up-cap">
            {top && (
              <div className="up-cap-in" key={top.id}>
                <span className="cap">Up next</span>
                <span className="up-name">{top.track}</span>
                {top.artist && <span className="up-artist">{top.artist}</span>}
              </div>
            )}
          </div>
          <div className="up-cards" style={{ height: `calc(${upHeight(UP.shown).toFixed(4)} * var(--peek))` }}>
            {s.up.map((c, i) => (
              <div key={c.id} className={`upcard${i === 0 ? " lead" : ""}${i < out ? " out" : ""}${i - out === 0 ? " front" : ""}`} style={place(i < out ? -1 : i - out)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.art ? <img src={c.art} alt="" draggable={false} decoding="async" /> : <span className="up-blank">{c.track.slice(0, 1)}</span>}
                <span className="upcard-name">{c.track}</span>{/* on the strip that shows below the card in front (the front one has the bigger caption instead) */}
              </div>
            ))}
          </div>
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {s.flying && <img className="sweep-fly" src={s.flying.art} alt="" draggable={false} aria-hidden />}
    </>
  );
}
