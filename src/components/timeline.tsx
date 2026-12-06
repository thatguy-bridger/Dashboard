"use client";
import { rgbVar } from "@/lib/color";
import { useEffect, useRef, useState } from "react";
import { fmtTime, hourLabel } from "@/lib/format";
import type { Ev } from "@/lib/types";
import { splitTag } from "@/lib/evtitle";
import { EvTags } from "@/components/evtags";

const HOUR = 3600000;
const MIN_BLOCK_PX = 128;      // an event block is never narrower than this, so its title stays readable

/** The day as a line with a "now" marker. The window is about 8 hours so events have room; blocks have a minimum width and are placed in lanes by their *drawn* width, so two never overlap. */
export function Timeline({ events, now, compact }: { events: Ev[]; now: number; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(1100);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setPx(Math.max(300, el.clientWidth)));
    ro.observe(el); setPx(Math.max(300, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  const timed = events.filter((e) => !e.allDay && e.end * 1000 > now);
  const from = Math.floor((now - 40 * 60000) / (HOUR / 2)) * (HOUR / 2);
  const lastEnd = timed.slice(0, 6).reduce((m, e) => Math.max(m, e.end * 1000), 0);
  const to = from + Math.min(10, Math.max(6, Math.ceil((lastEnd + 30 * 60000 - from) / HOUR))) * HOUR;
  const span = to - from;
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - from) / span) * 100));
  const minPct = Math.min(40, (MIN_BLOCK_PX / px) * 100);
  const shown = timed.filter((e) => e.start * 1000 < to);
  const laneEnd: number[] = [];                                                       // greedy lanes on the drawn extent (at least the minimum width)
  // a block also gets room for its name over two lines (up to a third of the line), when that doesn't push it past the third lane
  const u = typeof window === "undefined" ? 8 : Math.max(Math.min(innerWidth, innerHeight) / 100, 5.4), titlePx = 1.9 * u;
  const wantPct = (e: Ev) => Math.min(34, ((splitTag(e.title).name.length * 0.54 * titlePx) / 2 * 1.15 + 4.5 * u) / px * 100);
  const placed = shown.map((e) => {
    const left = pct(e.start * 1000), end = pct(e.end * 1000);
    const lay = (minW: number) => { const right = Math.max(end, left + minW); const lane = laneEnd.findIndex((x) => x <= left + 0.2); return { right, lane: lane < 0 ? laneEnd.length : lane }; };
    let pick = lay(Math.max(minPct, wantPct(e)));
    if (pick.lane >= 3) pick = lay(minPct);
    if (pick.lane === laneEnd.length) laneEnd.push(0);
    laneEnd[pick.lane] = pick.right;
    return { e, lane: pick.lane, left, width: Math.min(pick.right - left, 100 - left) };
  }).filter((p) => p.lane < 3);
  const lanes = Math.max(1, Math.min(3, laneEnd.length));
  const ticks: number[] = []; for (let t = Math.ceil(from / HOUR) * HOUR; t <= to; t += HOUR) ticks.push(t);
  const next = shown.find((e) => e.end * 1000 > now);
  return (
    <div ref={ref} className={`timeline ${compact ? "compact" : ""} ${placed.some((p) => splitTag(p.e.title).tags.length) ? "tagged" : ""}`} style={{ ["--lanes" as string]: lanes }} data-area="timeline">
      <div className="tl-track">
        {ticks.map((t) => <div key={t} className="tl-tick" style={{ left: `${pct(t)}%` }}><span>{hourLabel(new Date(t).getHours())}</span></div>)}
        {placed.map(({ e, lane, left, width }, i) => {
          const on = e === next, running = e.start * 1000 <= now, { name, tags } = splitTag(e.title);
          return (
            <div key={i} className={`tl-event ${on ? "next" : ""} ${running ? "running" : ""} ${tags.length ? "tagged" : ""}`} data-area="tlevent" style={{ left: `${left}%`, width: `${width}%`, top: `calc(${lane} * var(--lane-h))`, ["--c" as string]: e.color ?? "var(--accent)", ["--c-rgb" as string]: rgbVar(e.color) }}>
              <div className="tl-title">{name}</div>
              {compact ? <EvTags tags={tags} /> : <div className="tl-time">{fmtTime(e.start * 1000)}<EvTags tags={tags} className="inline" /></div>}
            </div>
          );
        })}
        <div className="tl-now" style={{ left: `${pct(now)}%` }}><span>Now</span></div>
      </div>
    </div>
  );
}
