// Nothing you can read gets cut off. Text that would end in "…" or lose its last line is fitted instead, in this order:
//   1. it shrinks a little, to 85% of its size at most (most names fit after one step);
//   2. if that isn't enough, it may take one more line, then two, but only where its box has room for them
//      (the box around it must not start cutting something itself), and then shrinks the rest of the way, to 72%;
//   3. what still doesn't fit rolls: it keeps its box and slowly scrolls to show the rest (sideways for one line, upward for several),
//      holding at each end so it can be read, then starts over. Nothing stays hidden; the layout check reports these so they can get more room.
// It runs when the words on screen or the window size change, a few times a minute at most, in one batch so the layout is measured
// only a handful of times. The shrink and extra lines are inline styles, so nothing in the CSS has to know about them.

/** Everything that can cut text off: one-liners with "…" and blocks with a line limit. */
export const FIT_TARGETS = [
  ".fit", ".clamp", ".clamp1", ".clamp2", ".clamp3", ".tl-title", ".tl-time", ".ev-tags", ".pill b", ".welcome-row span", ".tc-head .cap",
  ".pp-name", ".mmeta .track", ".pp-chip span", ".gl-when", ".lb-chip", ".pe-btn", ".stalenote", ".gt-layer",
  "[data-fit]",
].join(", ");

export const SHRINK_STEPS = [0.92, 0.85, 0.78, 0.72];
export const MAX_EXTRA_LINES = 2;

type El = HTMLElement;
type State = { el: El; size: number; clamp: number; single: boolean };

const SKIP = ".layer.leaving, .lyrics, .lyricline, .fit-text, [data-nofit]";

/** Half a pixel too wide is enough for the browser to swap the last word for "…", but scrollWidth is rounded and hides it: measure the words themselves. */
function overByHair(el: El): boolean {
  const cs = getComputedStyle(el);
  if (cs.whiteSpace !== "nowrap" || cs.textOverflow !== "ellipsis" || !el.offsetWidth) return false;
  const r = document.createRange(); r.selectNodeContents(el);
  const box = el.getBoundingClientRect(), scale = box.width / el.offsetWidth || 1, pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
  return r.getBoundingClientRect().width > box.width - pad * scale + 0.05;
}

/** Is this element's own text cut off (wider or taller than its box)? */
export function clipped(el: El): boolean {
  if (el.scrollWidth > el.clientWidth + 1) return true;
  if (overByHair(el)) return true;
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  const cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
  return el.scrollHeight > el.clientHeight + Math.max(2, lh * 0.35);      // a descender or a dot poking out by a pixel or two isn't a lost line
}

/** The nearest box around `el` that hides overflow: if that starts cutting, an extra line doesn't fit. */
function clipBox(el: El): El | null {
  let p = el.parentElement;
  for (let i = 0; p && i < 6; i++, p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflow !== "visible" || cs.overflowY !== "visible") return p;
  }
  return null;
}

function lineClamp(cs: CSSStyleDeclaration): number {
  const v = parseInt(cs.getPropertyValue("-webkit-line-clamp") || (cs as unknown as Record<string, string>).webkitLineClamp || "", 10);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** Fit every target under `root`. Returns the ones that still don't fit (for the layout check). */
export function fitAll(root: ParentNode = document): El[] {
  const all = [...root.querySelectorAll<El>(FIT_TARGETS)].filter((el) => !el.closest(SKIP) && el.textContent?.trim());
  // 0. undo the last fit, so a shorter name gets its full size back
  for (const el of all) { if (el.dataset.roll) unroll(el); if (el.dataset.fitted) { el.style.removeProperty("font-size"); el.style.removeProperty("-webkit-line-clamp"); el.style.removeProperty("white-space"); el.style.removeProperty("display"); el.style.removeProperty("-webkit-box-orient"); delete el.dataset.fitted; } }
  let todo: State[] = all.filter((el) => el.offsetParent !== null && clipped(el)).map((el) => {
    const cs = getComputedStyle(el);
    return { el, size: parseFloat(cs.fontSize), clamp: lineClamp(cs), single: cs.whiteSpace === "nowrap" || lineClamp(cs) === 1 };
  });
  const shrink = (steps: number[]) => {                                  // a step at a time, for all of them together
    for (const f of steps) {
      if (!todo.length) break;
      for (const s of todo) { s.el.style.fontSize = `${(s.size * f).toFixed(2)}px`; s.el.dataset.fitted = "1"; }
      todo = todo.filter((s) => clipped(s.el));
    }
  };
  // 1. shrink a little
  shrink(SHRINK_STEPS.slice(0, 2));
  // 2. one more line, then two, where the box around it has room
  const stuck: State[] = [];
  const unwrap = (el: El) => ["white-space", "display", "-webkit-box-orient", "-webkit-line-clamp"].forEach((p) => el.style.removeProperty(p));
  const setLines = (el: El, n: number) => { el.style.whiteSpace = "normal"; el.style.display = "-webkit-box"; el.style.setProperty("-webkit-box-orient", "vertical"); el.style.setProperty("-webkit-line-clamp", String(n)); };
  for (let extra = 1; extra <= MAX_EXTRA_LINES && todo.length; extra++) {
    const boxes = todo.map((s) => { const b = clipBox(s.el); return { b, was: b ? clipped(b) : false }; });
    todo.forEach((s) => setLines(s.el, Math.max(1, s.clamp) + extra));
    const next: State[] = [];
    todo.forEach((s, i) => {
      const { b, was } = boxes[i];
      if (b && !was && clipped(b)) {                       // no room for it: back to the lines it had, and stop here
        if (extra === 1) unwrap(s.el); else setLines(s.el, Math.max(1, s.clamp) + extra - 1);
        stuck.push(s);
      } else if (clipped(s.el)) next.push(s);
    });
    todo = next;
  }
  todo = [...todo, ...stuck].filter((s) => clipped(s.el));
  // 3. shrink the rest of the way
  shrink(SHRINK_STEPS.slice(2));
  // 3. roll what's left
  for (const st of todo) if (st.el.clientHeight > 4) roll(st.el, getComputedStyle(st.el).whiteSpace === "nowrap");     // a box squashed to nothing needs a layout fix, not rolling
  return todo.map((s) => s.el);
}

// ---- rolling: one shared clock moves every rolling element; holds 2.5 s at each end, moves at about 4 characters a second
type Roll = { el: El; axis: "x" | "y"; t0: number };
const rolling = new Set<Roll>();
let rollRaf = 0;
const HOLD = 2500, FADE = 350;

function roll(el: El, single: boolean) {
  const axis = single ? "x" : "y";
  if (axis === "x") { el.style.textOverflow = "clip"; }
  else {                                                          // several lines: drop the line limit, keep the box's height, scroll inside it
    const h = el.clientHeight;
    el.style.display = "block"; el.style.removeProperty("-webkit-line-clamp"); el.style.height = `${h}px`;
  }
  el.style.overflow = "hidden";
  el.dataset.roll = axis;
  rolling.add({ el, axis, t0: performance.now() + Math.random() * 600 });
  if (!rollRaf) rollRaf = requestAnimationFrame(tick);
}

function unroll(el: El) {
  for (const r of rolling) if (r.el === el) rolling.delete(r);
  el.scrollLeft = 0; el.scrollTop = 0; el.style.removeProperty("opacity");
  ["text-overflow", "height", "overflow"].forEach((p) => el.style.removeProperty(p));
  delete el.dataset.roll;
}

function tick(now: number) {
  for (const r of rolling) {
    if (!r.el.isConnected) { rolling.delete(r); continue; }
    const over = r.axis === "x" ? r.el.scrollWidth - r.el.clientWidth : r.el.scrollHeight - r.el.clientHeight;
    if (over <= 1) continue;
    const speed = parseFloat(getComputedStyle(r.el).fontSize) * (r.axis === "x" ? 2.2 : 1.1);   // px a second: about 4 characters, or a line every second
    const move = (over / speed) * 1000, cycle = HOLD + move + HOLD + FADE * 2;
    const t = (now - r.t0) % cycle;
    const pos = t < HOLD ? 0 : t < HOLD + move ? ease((t - HOLD) / move) * over : over;
    const fadeT = t - (HOLD + move + HOLD);                       // fade out at the end, jump back, fade in
    r.el.style.opacity = fadeT > 0 ? String(fadeT < FADE ? 1 - fadeT / FADE : (fadeT - FADE) / FADE) : "";
    const p = fadeT >= FADE ? 0 : pos;
    if (r.axis === "x") r.el.scrollLeft = p; else r.el.scrollTop = p;
  }
  rollRaf = rolling.size ? requestAnimationFrame(tick) : 0;
}
const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

/** Keeps the screen fitted: watches the words and the window size and refits (batched, at most every 400 ms). */
export function watchFit(root: HTMLElement): () => void {
  let key = "", timer = 0, raf = 0;
  const run = () => {
    raf = 0;
    const now = `${innerWidth}x${innerHeight}|${[...root.querySelectorAll<El>(".fitted")].map((e) => e.style.getPropertyValue("--fit")).join()}|` + [...root.querySelectorAll<El>(FIT_TARGETS)].map((e) => e.textContent).join("\u0001");
    if (now === key) return;
    key = now;
    fitAll(root);
    dispatchEvent(new Event("textfitted"));                              // a name that took an extra line is taller now: the .fitted boxes look again
  };
  const soon = () => { if (timer) return; timer = window.setTimeout(() => { timer = 0; if (!raf) raf = requestAnimationFrame(run); }, 400); };
  const mo = new MutationObserver(soon);
  mo.observe(root, { childList: true, characterData: true, subtree: true });
  addEventListener("resize", soon); addEventListener("fitscale", soon);
  document.fonts?.ready.then(() => { key = ""; soon(); });
  soon();
  return () => { mo.disconnect(); removeEventListener("resize", soon); removeEventListener("fitscale", soon); clearTimeout(timer); cancelAnimationFrame(raf); };
}
