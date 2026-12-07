"use client";
// The TV's "up next" and its song change (the path and timing are in src/lib/sweep.ts).
//   waiting   the next song's cover peeks in at the far right edge of the screen, its name running up beside it
//   change    that cover sets off across the screen; as its leading edge passes, the old title and lyrics are wiped away and the new
//             ones are already there behind it; it grows into the big cover's place and becomes it; the song after slides in at the edge
// Only transforms move, as keyframe animations the browser runs by itself, so a slow TV doesn't stutter:
//   the wipe moves a box that clips (overflow: hidden) one way and its contents the same distance back, so the text stays still and the
//   clip line travels. The old text is a frozen copy of the text column as it last looked.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { stackCards, type StackCard } from "@/lib/stack";
import { SWEEP, sweepPlan, type Box } from "@/lib/sweep";
import type { PredMusic } from "@/lib/predict";

export type Sweep = { heroSrc: string | null; ghost: string | null; flying: StackCard | null; next: StackCard | null; run: number };

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const box = (r: DOMRect): Box => ({ x: r.left, y: r.top, w: r.width, h: r.height });
const OFFSETS = [0, SWEEP.cross, 1];
const EASES = [SWEEP.crossEase, SWEEP.landEase, "linear"];

/** `bodyRef` holds the Music screen body (the big cover is `.art.hero`, the text column `.mmeta`). */
export function useSweep(m: PredMusic | null, art: string | null, bodyRef: React.RefObject<HTMLElement | null>, enabled: boolean): Sweep {
  const id = m?.trackId ?? m?.track ?? "";
  const next = useMemo(() => stackCards(m, 1)[0] ?? null, [m]); // eslint-disable-line react-hooks/exhaustive-deps
  const [st, setSt] = useState<Sweep>({ heroSrc: art, ghost: null, flying: null, next, run: 0 });
  const prev = useRef<{ id: string; next: StackCard | null; art: string | null }>({ id, next, art });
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
      prev.current = { id, next, art };
      if (running.current) return;
      if (meta) snap.current = meta.innerHTML;
      setSt((s) => (s.next?.id === next?.id && s.next?.art === next?.art ? s : { ...s, next }));
      return;
    }
    prev.current = { id, next, art };
    stale.current = p.art;
    stop();
    if (!enabled || !p.id || !snap.current || reduced()) {           // first song or less motion: just swap
      running.current = false;
      setSt((s) => ({ ...s, heroSrc: art && art !== p.art ? art : s.heroSrc, ghost: null, flying: null, next }));
      return;
    }
    running.current = true;
    const card: StackCard = p.next?.id === id ? p.next : { id, track: m?.track ?? "", artist: m?.artist ?? "", art: m?.art ?? art ?? undefined };
    setSt((s) => ({ heroSrc: p.art ?? s.heroSrc, ghost: snap.current, flying: card, next: s.next, run: s.run + 1 }));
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
    const peek = document.querySelector<HTMLElement>(".sweep-peek");
    if (!body || !hero || !meta || !fly || typeof fly.animate !== "function") { finish(); return; }

    const to = box(hero.getBoundingClientRect());
    const pr = peek?.getBoundingClientRect();
    const size = pr && pr.width ? pr.width : to.w * 0.3;
    const from: Box = pr && pr.width ? box(pr) : { x: window.innerWidth + 8, y: to.y + to.h / 2 - size / 2, w: size, h: size };
    const mr = meta.getBoundingClientRect();
    const F = Math.round(to.w * 0.08);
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
    meta.classList.add("sweeping");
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
        setSt((s) => ({ ...s, flying: null, next: prev.current.next }));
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

/** The cover waiting at the right edge, and the one crossing the screen. Not tappable. */
export function SweepLayer({ s }: { s: Sweep }) {
  return (
    <>
      {s.next && (
        <div className={`sweep-peek-wrap ${s.flying ? "gone" : ""}`} key={s.next.id} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {s.next.art && <img className="sweep-peek" src={s.next.art} alt="" draggable={false} decoding="async" />}
          <div className="sweep-cap"><span className="cap">Up next</span><span className="sweep-name">{s.next.track}</span></div>
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {s.flying && <img className="sweep-fly" src={s.flying.art} alt="" draggable={false} aria-hidden />}
    </>
  );
}
