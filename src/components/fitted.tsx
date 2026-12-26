"use client";
import { useLayoutEffect, useRef } from "react";
import { largestFit } from "@/lib/noscroll";

/** Keeps everything inside its box without scrolling. The CSS already gives and takes where it can (the room, the light bars); when that isn't enough, `--fit` makes all of it
 *  smaller together. What must not run over: the box itself, every [data-col] in it (height) and every [data-row] (width). It looks again when the content or the space changes. */
export function useFitted<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    let was = "";
    const over = () => [el, ...el.querySelectorAll<HTMLElement>("[data-col]")].some((c) => c.scrollHeight > c.clientHeight + 1) || [...el.querySelectorAll<HTMLElement>("[data-row]")].some((c) => c.scrollWidth > c.clientWidth + 1);
    const run = () => {
      const set = (k: number) => el.style.setProperty("--fit", k.toFixed(3));
      let ok = true; const k = largestFit((s) => { set(s); return (ok = !over()); });
      el.dataset.tight = ok ? "" : "1";
      if (k.toFixed(3) !== was) { was = k.toFixed(3); window.dispatchEvent(new Event("fitscale")); }      // the names get fitted again for the new size (lib/textfit.ts)
    };
    run();
    const mo = new MutationObserver(run), ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(run);
    const again = () => { if (over()) run(); };                          // only ever makes it smaller, so the two can't chase each other
    window.addEventListener("textfitted", again);
    mo.observe(el, { childList: true, subtree: true }); ro?.observe(el); document.fonts?.ready.then(run);
    return () => { mo.disconnect(); ro?.disconnect(); window.removeEventListener("textfitted", again); };
  }, []);
  return ref;
}
