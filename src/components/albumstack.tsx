"use client";
// The TV's album stack and its song change (the controller keeps its buttons instead; nothing here is tappable).
// A change, in order (timings in src/lib/stack.ts CHANGE):
//   0 ms      the big cover fades and blurs away, the words go, and the stack starts scrolling: the new song slides out of it toward the big cover
//   560 ms    that cover opens up into the big cover's place like a genie: a narrow funnel from the stack that widens and fills
//   1150 ms   the new title and artist come in as it lands
//   ~1510 ms  done; the stack has the next songs, the new one at the back fading in
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CHANGE, changeLength, changeSteps, stackCards, stackPlace, type StackCard } from "@/lib/stack";
import type { PredMusic } from "@/lib/predict";

type Change = { phase: "idle" | "change"; cards: StackCard[]; focus: number; instant: boolean; flying: string | null; heroSrc: string | null; heroOut: boolean; entering: boolean; key: number };

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Runs the song change. `bodyRef` holds the Music screen body (the big cover is `.art.hero` inside it, the stack's cards are `[data-card]`). */
export function useSongChange(m: PredMusic | null, art: string | null, bodyRef: React.RefObject<HTMLElement | null>, enabled: boolean): Change {
  const id = m?.trackId ?? m?.track ?? "";
  const live = useMemo(() => stackCards(m), [m]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveKey = live.map((c) => c.id + (c.art ?? "")).join("|");
  const [st, setSt] = useState<Change>({ phase: "idle", cards: live, focus: 0, instant: true, flying: null, heroSrc: art, heroOut: false, entering: false, key: 0 });
  const prev = useRef({ id, cards: live, art });
  const stale = useRef<string | null>(null);         // the old song's cover: not shown again once the change has run
  const timers = useRef<number[]>([]);
  const clone = useRef<HTMLElement | null>(null);

  const clear = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; clone.current?.remove(); clone.current = null; };
  useEffect(() => clear, []);

  // the song changed
  useEffect(() => {
    const p = prev.current;
    prev.current = { id, cards: live, art };
    if (!id || p.id === id) return;
    clear();
    const k = changeSteps(p.cards, id);
    if (!enabled || !p.id || k < 0 || reduced()) {          // first song, a jump to something that wasn't next, or less motion: just swap
      stale.current = p.art;
      setSt((s) => ({ ...s, phase: "idle", cards: live, focus: 0, instant: true, flying: null, heroSrc: art && art !== p.art ? art : s.heroSrc, heroOut: false, entering: false, key: s.key + 1 }));
      return;
    }
    const card = p.cards[k];
    stale.current = p.art;
    // 1. the stack scrolls (the new song to the -1 place, toward the big cover), the big cover sinks away, the words fade
    setSt((s) => ({ ...s, phase: "change", cards: p.cards, focus: k + 1, instant: false, flying: null, heroSrc: p.art, heroOut: true, entering: true, key: s.key + 1 }));
    // 2. the genie
    timers.current.push(window.setTimeout(() => {
      const body = bodyRef.current, hero = body?.querySelector<HTMLElement>(".art.hero"), from = body?.querySelector<HTMLElement>(`[data-card="${CSS.escape(card.id)}"]`);
      if (!hero || !from || !card.art) return;
      clone.current = genie(from.getBoundingClientRect(), hero.getBoundingClientRect(), card.art, getComputedStyle(hero).borderRadius);
      setSt((s) => ({ ...s, flying: card.id }));
    }, CHANGE.genieAt));
    // 3. settle: the big cover shows the new song, the stack moves on without a jump (same places, one card fewer in front)
    timers.current.push(window.setTimeout(() => {
      setSt((s) => ({ ...s, phase: "idle", cards: prev.current.cards, focus: 0, instant: true, flying: null, heroSrc: card.art ?? s.heroSrc, heroOut: false }));
      window.setTimeout(() => { clone.current?.remove(); clone.current = null; }, 60);     // after the real cover has drawn under it
      timers.current.push(window.setTimeout(() => setSt((s) => ({ ...s, instant: false, entering: false })), CHANGE.meta + 120));
    }, changeLength()));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // the queue changed while the song didn't
  useEffect(() => {
    prev.current = { ...prev.current, cards: live };
    setSt((s) => (s.phase === "idle" ? { ...s, cards: live, focus: 0 } : s));
  }, [liveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // the real (preloaded) cover arrives: use it, but never bring back the old song's
  useEffect(() => {
    if (!art || art === stale.current) return;
    setSt((s) => (s.phase === "idle" ? { ...s, heroSrc: art } : s));
  }, [art, st.phase]);

  return st;
}

/** The covers coming up. Not tappable; it moves on its own when the song changes. */
export function AlbumStack({ change }: { change: Change }) {
  const ref = useRef<HTMLDivElement>(null);
  const [spacing, setSpacing] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const measure = () => setSpacing(el.querySelector<HTMLElement>(".acard")?.offsetWidth ?? el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [change.cards.length]);
  if (!change.cards.length) return null;
  const front = change.cards[Math.min(change.focus, change.cards.length - 1)];
  return (
    <div className="astack-wrap" aria-hidden>
      <div ref={ref} className={`astack ${change.instant ? "instant" : ""}`}>
        {change.cards.map((c, i) => {
          const pl = stackPlace(i - change.focus, spacing * 0.86);
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={c.id} data-card={c.id} className="acard" src={c.art} alt="" draggable={false} decoding="async"
              style={{ transform: `translateX(${pl.x}px) scale(${pl.scale})`, opacity: c.id === change.flying ? 0 : pl.opacity, zIndex: pl.z, filter: `brightness(${1 - pl.dim})` }} />
          );
        })}
      </div>
      {front && change.phase === "idle" && (
        <div className="astack-cap" key={front.id}><span className="cap">Up next</span><span className="astack-name">{front.track}</span>{front.artist && <span className="astack-artist">{front.artist}</span>}</div>
      )}
    </div>
  );
}

/** A copy of the cover that opens from the stack into the big cover's place: it leaves as a narrow funnel pinched on the side facing where it came from, then widens and fills. */
function genie(from: DOMRect, to: DOMRect, src: string, radius: string): HTMLElement {
  const el = document.createElement("img");
  el.src = src; el.alt = ""; el.className = "genie";
  Object.assign(el.style, { position: "fixed", left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, borderRadius: radius, zIndex: "60", transformOrigin: "0 0", objectFit: "cover", pointerEvents: "none", willChange: "transform, clip-path" });
  document.body.appendChild(el);
  const sx = from.width / to.width, sy = from.height / to.height, dx = from.left - to.left, dy = from.top - to.top;
  const fromRight = from.left + from.width / 2 > to.left + to.width / 2;
  const at = (f: number, wx: number, wy: number) => `translate(${dx * (1 - f)}px, ${dy * (1 - f)}px) scale(${sx + (1 - sx) * wx}, ${sy + (1 - sy) * wy})`;
  const full = "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)";
  const funnel = fromRight ? "polygon(0% 0%, 100% 38%, 100% 62%, 0% 100%)" : "polygon(0% 38%, 100% 0%, 100% 100%, 0% 62%)";
  const easing = fromRight ? "polygon(0% 0%, 100% 10%, 100% 90%, 0% 100%)" : "polygon(0% 10%, 100% 0%, 100% 100%, 0% 90%)";
  el.animate([
    { offset: 0, transform: at(0, 0, 0), clipPath: full, opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
    { offset: 0.38, transform: at(0.5, 0.25, 0.75), clipPath: funnel, easing: "cubic-bezier(.3,.6,.2,1)" },
    { offset: 0.75, transform: at(0.94, 0.88, 1.02), clipPath: easing, easing: "cubic-bezier(.2,.8,.2,1)" },
    { offset: 1, transform: at(1, 1, 1), clipPath: full },
  ], { duration: CHANGE.genie, fill: "forwards" });
  return el;
}
