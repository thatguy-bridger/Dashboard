"use client";
// The glance screen: one steady layout that follows the day instead of pages taking turns.
//   Morning  – the weather is the headline (what to wear, how the day goes hour by hour), today's calendar beside it.
//   Daytime  – what's next, big, and the rest of today; the weather small beside it.
//   Evening  – tomorrow: its first events and its weather, so you can plan.
// Music takes the whole screen whenever something plays (that is the Music scene); a paused song shows here as a small card.
import { useMemo } from "react";
import { useForecast } from "@/lib/useForecast";
import { hourStrip, lookingAhead, splitDays, wearHint, type Wear } from "@/lib/glance";
import { fmtTime, hourLabel, until, when } from "@/lib/format";
import { conditionText } from "@/lib/sources/weather";
import { schoolOf } from "@/lib/sources/school";
import { Icon, weatherIconName } from "@/components/Icon";
import { ArtTile, Dot, Progress } from "@/components/widgets";
import type { Forecast } from "@/lib/forecast";
import type { Ev } from "@/lib/types";
import type { SceneProps } from "@/scenes/types";
import { splitTag } from "@/lib/evtitle";
import { EvTags } from "@/components/evtags";

const greeting = (h: number) => (h < 5 ? "Still up?" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
const weekday = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: "long" });

function useWeather(p: SceneProps) {
  const f = useForecast(p.data?.location ?? null);
  const w = p.data?.weather ?? null;
  const now = f?.current ? { temp: f.current.temp, feels: f.current.feels, code: f.current.code, day: f.current.day } : w?.current ? { temp: w.current.temperature_2m, feels: null as number | null, code: w.current.weather_code, day: w.current.is_day !== 0 } : null;
  const hi = f?.days[0]?.hi ?? w?.daily?.temperature_2m_max[0], lo = f?.days[0]?.lo ?? w?.daily?.temperature_2m_min[0];
  return { f, now, hi, lo };
}

function WearLine({ wear, big }: { wear: Wear | null; big?: boolean }) {
  if (!wear) return null;
  return (
    <div className={`gl-wear ${big ? "big" : ""}`}>
      <div className="cap">What to wear</div>
      <div className="gl-wear-h">{wear.headline}</div>
      <div className="gl-wear-d">{wear.detail}</div>
    </div>
  );
}

function Hours({ f, now, count = 7, step = 2 }: { f: Forecast; now: number; count?: number; step?: number }) {
  const strip = hourStrip(f.hours, now, count, step);
  if (!strip.length) return null;
  const temps = strip.map((h) => h.temp), lo = Math.min(...temps), hi = Math.max(...temps);
  return (
    <div className="gl-hours">
      {strip.map((h, i) => (
        <div key={h.t} className="gl-hour">
          <div className="small">{i === 0 ? "Now" : hourLabel(new Date(h.t).getHours())}</div>
          <Icon name={weatherIconName(h.code, !h.day)} className="gl-hicon" />
          <div className="gl-htemp">{Math.round(h.temp)}°</div>
          <div className="gl-hbar"><i style={{ height: `${20 + (hi > lo ? ((h.temp - lo) / (hi - lo)) * 80 : 50)}%` }} /></div>
          <div className={`small gl-pop ${h.pop >= 40 ? "wet" : ""}`}>{h.pop >= 20 ? `${Math.round(h.pop)}%` : ""}</div>
        </div>
      ))}
    </div>
  );
}

function EventRows({ events, now, max, showDay }: { events: Ev[]; now: number; max: number; showDay?: boolean }) {
  const list = events.slice(0, max), more = events.length - list.length;
  return (
    <div className="gl-rows">
      {list.map((e, i) => {
        const on = e.start * 1000 <= now && e.end * 1000 > now;
        return (
          <div key={i} className={`gl-row ${on ? "on" : ""}`}>
            <div className="gl-when">{e.allDay ? "All day" : on ? "Now" : showDay ? when(e, now) : fmtTime(e.start * 1000)}</div>
            <Dot color={e.color} />
            <div className="gl-what"><div className="mid clamp1">{splitTag(e.title).name}</div>{e.location && <div className="small clamp1">{e.location}</div>}</div>
          </div>
        );
      })}
      {more > 0 && <div className="small gl-more">+{more} more</div>}
    </div>
  );
}

function SchoolRows(p: SceneProps) {
  const s = schoolOf(p.ctx);
  const left = (s?.periods ?? []).filter((x) => x.end * 1000 > p.now);
  if (!s || !left.length) return null;
  return (
    <div className="card gl-card gl-school">
      <div className="row gl-head"><Icon name="school" className="pillicon" /><div className="cap">{s.day ? `School · ${s.day} day` : "School"}</div></div>
      {left.slice(0, 5).map((x, i) => (
        <div key={i} className={`gl-period ${x.start * 1000 <= p.now ? "on" : ""}`}><span className="small">{x.period ?? ""}</span><span className="mid clamp1">{x.class}</span><span className="small">{fmtTime(x.start * 1000)}</span></div>
      ))}
    </div>
  );
}

function PausedSong(p: SceneProps) {
  const m = p.music; if (!m) return null;
  return (
    <div className="card gl-card gl-song">
      <ArtTile src={p.art} className="gl-art" />
      <div style={{ minWidth: 0, flex: 1 }}><div className="cap">{m.playing ? "Now playing" : "Paused"}</div><div className="mid clamp1">{m.track}</div><div className="small clamp1">{m.artist}</div><Progress m={m} now={p.now} /></div>
    </div>
  );
}

/** Morning: the weather first (so you know what to wear), today's calendar beside it. */
export function MorningGlance(p: SceneProps) {
  const { f, now, hi, lo } = useWeather(p);
  const wear = useMemo(() => (f ? wearHint(f.hours, p.now) : null), [f, Math.floor(p.now / 600000)]);   // eslint-disable-line react-hooks/exhaustive-deps
  const { today } = splitDays(p.events, p.now);
  const h = new Date(p.now).getHours();
  return (
    <div className="sc glance morning-g">
      <section className="gl-weather card gl-card">
        <div className="gl-top">
          <div className="gl-greet">{greeting(h)}</div>
          {now && (
            <div className="gl-now">
              <Icon name={weatherIconName(now.code, !now.day)} className="gl-icon" />
              <div className="gl-temp">{Math.round(now.temp)}°</div>
              <div className="gl-cond">
                <div className="gl-cond-t">{conditionText(now.code) || "—"}</div>
                <div className="small">{hi != null && lo != null ? `High ${Math.round(hi)}° · Low ${Math.round(lo)}°` : ""}{now.feels != null && Math.abs(now.feels - now.temp) >= 3 ? ` · feels ${Math.round(now.feels)}°` : ""}</div>
              </div>
            </div>
          )}
        </div>
        <WearLine wear={wear} big />
        {f && <Hours f={f} now={p.now} count={8} step={2} />}
      </section>
      <section className="gl-side">
        <div className="card gl-card gl-agenda">
          <div className="row gl-head"><Icon name="calendar" className="pillicon" /><div className="cap">Today · {weekday(p.now)}</div></div>
          {today.length ? <EventRows events={today} now={p.now} max={schoolOf(p.ctx) ? 4 : 7} /> : <div className="mid soft">Nothing on the calendar</div>}
        </div>
        <SchoolRows {...p} />
      </section>
    </div>
  );
}

/** The rest of the day: what's next, big; then the rest of today. In the evening: tomorrow. */
export function UpcomingGlance(p: SceneProps) {
  const { f, now, hi, lo } = useWeather(p);
  const ahead = lookingAhead(p.events, p.now);
  const { today, tomorrow } = splitDays(p.events, p.now);
  const tomorrowAt = useMemo(() => { const d = new Date(p.now); d.setDate(d.getDate() + 1); d.setHours(7, 0, 0, 0); return d.getTime(); }, [Math.floor(p.now / 3600000)]);   // eslint-disable-line react-hooks/exhaustive-deps
  const wear = useMemo(() => (f ? (ahead ? wearHint(f.hours, tomorrowAt, undefined, "tomorrow") : wearHint(f.hours, p.now)) : null), [f, ahead, tomorrowAt, Math.floor(p.now / 600000)]);   // eslint-disable-line react-hooks/exhaustive-deps

  const list = ahead ? tomorrow : today;
  const timed = list.filter((e) => !e.allDay);
  const next = timed.find((e) => e.end * 1000 > p.now) ?? list[0];
  const rest = list.filter((e) => e !== next);
  const day1 = f?.days[1];

  return (
    <div className="sc glance upcoming-g">
      <section className="gl-main">
        <div className="cap gl-label">{ahead ? `Tomorrow · ${weekday(tomorrowAt)}` : "Up next"}</div>
        {next ? (
          <div className="card gl-card gl-next">
            <div className="gl-next-when">{next.allDay ? "All day" : next.start * 1000 <= p.now ? `Now · until ${fmtTime(next.end * 1000)}` : ahead ? fmtTime(next.start * 1000) : `${until(next.start, p.now)} · ${fmtTime(next.start * 1000)}`}</div>
            <div className="gl-next-title clamp2"><Dot color={next.color} />{splitTag(next.title).name}</div>
            <EvTags tags={splitTag(next.title).tags} color={next.color} className="big" />
            {next.location && <div className="mid soft clamp1">{next.location}</div>}
          </div>
        ) : (
          <div className="card gl-card gl-next quiet"><div className="gl-next-title">{ahead ? "Nothing on the calendar" : "Nothing else today"}</div>{!ahead && tomorrow[0] && <div className="mid soft">Tomorrow · {tomorrow[0].title} at {fmtTime(tomorrow[0].start * 1000)}</div>}</div>
        )}
        {rest.length > 0 && <div className="card gl-card gl-list"><EventRows events={rest} now={p.now} max={5} /></div>}
      </section>
      <section className="gl-side">
        {ahead && day1 ? (
          <div className="card gl-card gl-wx">
            <div className="row gl-head"><Icon name={weatherIconName(day1.code, false)} className="pillicon" /><div className="cap">Tomorrow&apos;s weather</div></div>
            <div className="gl-wx-row"><div className="gl-temp sm">{Math.round(day1.hi)}°</div><div><div className="mid">{conditionText(day1.code) || "—"}</div><div className="small">Low {Math.round(day1.lo)}°{day1.pop >= 20 ? ` · ${Math.round(day1.pop)}% rain` : ""}</div></div></div>
            <WearLine wear={wear} />
          </div>
        ) : now ? (
          <div className="card gl-card gl-wx">
            <div className="row gl-head"><Icon name={weatherIconName(now.code, !now.day)} className="pillicon" /><div className="cap">Weather</div></div>
            <div className="gl-wx-row"><div className="gl-temp sm">{Math.round(now.temp)}°</div><div><div className="mid">{conditionText(now.code) || "—"}</div><div className="small">{hi != null && lo != null ? `High ${Math.round(hi)}° · Low ${Math.round(lo)}°` : ""}</div></div></div>
            {f && <Hours f={f} now={p.now} count={5} step={2} />}
            <WearLine wear={wear} />
          </div>
        ) : null}
        {!ahead && <SchoolRows {...p} />}
        <PausedSong {...p} />
      </section>
    </div>
  );
}
