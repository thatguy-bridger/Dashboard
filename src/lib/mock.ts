// A local test harness: fake data for each situation, used only when the build is made with NEXT_PUBLIC_DASH_MOCK=1 (never on Vercel).
import type { Home } from "./ha";
import type { ScreenData } from "./types";

export type Scenario = "idle" | "music" | "paused" | "soon" | "morning" | "night" | "away" | "offline" | "nightmusic" | "day" | "calm" | "takeover" | "busy" | "bare";
const LONG_EVENT = "Alta Service Club: save Tiny Tim's headcount, hours, thank-you, and photos in one folder";
const LONG_SONG = "Popular (with Playboi Carti & Madonna) - From The Idol Vol. 1 (Music from the HBO Original Series)";

/** For ?cycle=N in the mock harness: a made-up playlist that moves to the next song every N seconds (to watch the Music screen's song change). */
const CYCLE = [
  { id: "mock1", track: "NEW DROP", artist: "Don Toliver, Kali Uchis", art: "/mock-art-a.svg", palette: ["#e8943a", "#c8554a", "#5b6fb5"] },
  { id: "mock2", track: "Another Song", artist: "Someone", art: "/mock-art-b.svg", palette: ["#2f8f7a", "#7bd0b3"] },
  { id: "mock3", track: "Midnight Drive", artist: "Sample Artist", art: "/mock-art-c.svg", palette: ["#5b6fb5", "#b48cff"] },
  { id: "mock4", track: "Golden Hour", artist: "Another Artist", art: "/mock-art-a.svg", palette: ["#e8943a", "#ffd60a"] },
  { id: "mock5", track: "Sunflower Fields", artist: "Sample Band", art: "/mock-art-b.svg", palette: ["#2f8f7a", "#ffd60a"] },
  { id: "mock6", track: "Blue Lights", artist: "Someone Else", art: "/mock-art-c.svg", palette: ["#5b6fb5", "#7bd0b3"] },
];

export function mockData(s: Scenario, now: number, long: boolean, pulseMin?: number, withLyrics = true, cycleSec?: number): ScreenData {
  const sec = Math.floor(now / 1000), m = (min: number) => sec + min * 60;
  const ev = (title: string, startMin: number, durMin: number, color: string, extra = {}) => ({ title, start: m(startMin), end: m(startMin + durMin), color, ...extra });
  const events = [
    ev(long ? "Rebroadcast: Worldwide Devotional for Young Adults - Churchwide Events" : "Chemistry", s === "soon" ? 8 : 130, 60, "#b48cff", { location: "Room 214" }),
    ev("(Dad's Ward) Church - Second Sunday", 200, 120, "#ffd60a"),
    ev(long ? LONG_EVENT : "Service club", 720, 60, "#ff8a65"),
    ev("(Crescent 1st Ward) Church - First Sunday", 250, 90, "#ffd60a"),
    ev("Mission prep", 1000, 60, "#ffd60a"),
  ];
  const music = (playing: boolean) => ({ trackId: "mock1", playing, track: long ? LONG_SONG : "NEW DROP", artist: "Don Toliver, Kali Uchis", artists: ["Don Toliver", "Kali Uchis"], album: "Hardstone Psycho", art: "/mock-art-a.svg", progress: 60 + (Math.floor(now / 1000) % 90), duration: 217, at: now - (playing ? 0 : 20000), device: "Bridger's Speakers", volume: 0.4, palette: ["#e8943a", "#c8554a", "#5b6fb5"], next: { id: "mock2", track: "Another Song", artist: "Someone", art: "/mock-art-b.svg", duration: 190, palette: ["#2f8f7a", "#7bd0b3"], lyricsId: "mock2" }, queue: [{ id: "mock2", track: "Another Song", artist: "Someone", art: "/mock-art-b.svg" }, { id: "mock3", track: "Midnight Drive", artist: "The Weeknd", art: "/mock-art-c.svg" }, { id: "mock4", track: "Golden Hour", artist: "JVKE", art: "/mock-art-a.svg" }, { id: "mock5", track: "Sunflower", artist: "Post Malone, Swae Lee", art: "/mock-art-b.svg" }, { id: "mock6", track: "Blinding Lights", artist: "The Weeknd", art: "/mock-art-c.svg" }] });
  const cycled = (playing: boolean) => {
    const k = Math.floor(now / 1000 / cycleSec!), at = (i: number) => CYCLE[(k + i) % CYCLE.length];
    const cur = at(0), up = [1, 2, 3, 4, 5, 6, 7].map(at);      // enough to fill the up-next column and one waiting behind it
    return { ...music(playing), trackId: `${cur.id}-${k}`, track: cur.track, artist: cur.artist, artists: [cur.artist], art: cur.art, palette: cur.palette, progress: (now / 1000) % cycleSec!, duration: cycleSec!,
      next: { id: `${up[0].id}-${k + 1}`, track: up[0].track, artist: up[0].artist, art: up[0].art, palette: up[0].palette },
      queue: up.map((q, i) => ({ id: `${q.id}-${k + 1 + i}`, track: q.track, artist: q.artist, art: q.art })) };
  };
  // fake synced lyrics around 1:40 (position 100 s at the moment the data is generated, then the clock moves on)
  const lines: [number, string][] = [[84, "I been out here workin' all night"], [89, "Tellin' you the things you never heard"], [94, ""], [98, "Lights down low, I'm moving like a ghost"], [103, long ? "Every single word that you ever said still echoes through the hallway of my head tonight" : "Every word you said is on repeat"], [108, "Hold me closer, hold me tight"], [113, "Say you'll stay until the morning light"], [118, "Never let me go"], [124, "(instrumental)"]];
  let lyrics = withLyrics ? { id: "mock1", lines: lines.map(([t, x]) => [t, x] as [number, string]) } : null;
  if (withLyrics && cycleSec && (s === "music" || s === "nightmusic")) {      // ?cycle: every song gets a few lines spread over its short length
    const k = Math.floor(now / 1000 / cycleSec), step = cycleSec / 5;
    const words = ["Lights down low, I'm moving like a ghost", "Every word you said is on repeat", "Hold me closer, hold me tight", "Say you'll stay until the morning light", "Never let me go"];
    lyrics = { id: `${CYCLE[k % CYCLE.length].id}-${k}`, lines: words.map((x, i) => [i * step + 0.2, x] as [number, string]) };
  }
  const school = { day: "A", now: { period: "3", class: "Chemistry", room: "214", start: m(-20), end: m(30) }, next: { period: "4", class: "Pre-Calculus", room: "118", start: m(35), end: m(85) }, periods: [
    { period: "1", class: "English 11", room: "102", start: m(-170), end: m(-120) }, { period: "2", class: "Seminary", room: "Annex", start: m(-110), end: m(-60) }, { period: "3", class: "Chemistry", room: "214", start: m(-20), end: m(30) },
    { period: "4", class: "Pre-Calculus", room: "118", start: m(35), end: m(85) }, { period: "5", class: "Lunch", start: m(90), end: m(120) }, { period: "6", class: "US History", room: "301", start: m(125), end: m(175) }] };
  const extra: Record<string, unknown> = (s === "calm" || s === "morning" || s === "busy" || s === "takeover" || s === "day" || s === "idle")
    ? { school, mail: { today: 4, items: [{ from: "Elder Jones", subject: "Week 14: a miracle in Valparaiso", at: sec - 1800, unread: true, priority: false, missionary: "Elder Jones" }, { from: "Coach Miller", subject: "Practice moved to 4pm", at: sec - 5400, unread: true, priority: true }, { from: "Seminary", subject: "Reading chart for this week", at: sec - 9000, unread: true, priority: false }, { from: "Mom", subject: "Dinner tonight?", at: sec - 14000, unread: false, priority: false }], unread: 12, priority: s === "busy" ? 2 : 0, missionaries: [{ name: "Elder Jones", unread: s === "busy" ? 1 : 0, last: "Week 14: a miracle in Valparaiso" }, { name: "Sister Smith", unread: 0, last: "Transfer news" }], recent: [{ from: "Coach Miller", subject: "Practice moved to 4:30" }, { from: "Alta High", subject: "Picture retake day" }] },
        journal: { due: s === "busy", wroteToday: false, streak: 12, best: 40, prompt: "What made you laugh today?" }, life: { stats: [{ label: "Music today", value: "2h 10m", detail: "20 min more than usual", icon: "note" }, { label: "Steps", value: "6,412", detail: "On track", icon: "walk" }, { label: "Mail", value: "34", detail: "9 that mattered", icon: "mail" }, { label: "Time at home", value: "5h 20m", icon: "home" }] },
        car: { fuelPct: s === "busy" ? 9 : 62, rangeMi: 240, locked: s === "busy" ? false : true, lastDrive: { miles: 11.2, minutes: 24 } }, battery: { pct: s === "busy" ? 14 : 80, charging: false } }
    : {};
  extra.playlists = { items: ["Drive", "Chill", "Youth playlist", "feeling whitney", "unz unz", "CHIP AND DIP", "Nathan's play list"].map((n, i) => ({ id: `p${i}`, uri: `spotify:playlist:p${i}`, name: n, count: 20 + i * 7 })) };
  extra.speakers = { items: [{ name: "Bridger's Speakers" }] };
  { const cols = 12, rows = 9, at = [{ name: "Nest Audio 1", x: 0.195, y: 3.12 }, { name: "Nest Mini", x: 3.553, y: 3.216 }, { name: "Bedroom", x: 2.14, y: 0.24 }];
    const cells = (m: number) => Array.from({ length: cols * rows }, (_, k) => { const x = ((k % cols) + 0.5) / cols * 4.63, y = (Math.floor(k / cols) + 0.5) / rows * 3.34;
      const ds = at.map((a) => Math.hypot(a.x - x, a.y - y) + 0.5), mean = ds.reduce((p, q) => p + q, 0) / ds.length; return ds.map((d) => Math.round(Math.min(0.7, m * d / mean) * 1000) / 1000); });
    extra.roomsound = { w: 4.63, d: 3.34, cols, rows, cap: 0.7, speakers: at.map((a) => a.name), at, pin: { x: 0.497, y: 2.825 },
      markers: [{ name: "Bed", kind: "bed", x: 2.143, y: 0.537 }, { name: "Desk", kind: "desk", x: 3.33, y: 3.19 }, { name: "Chair 1", kind: "chair", x: 4.44, y: 1.54 }, { name: "Chair 2", kind: "chair", x: 4.35, y: 0.37 }, { name: "Chair 3", kind: "chair", x: 0.24, y: 0.24 }, { name: "Chair 4", kind: "chair", x: 3.552, y: 2.886 }, { name: "Chair 5", kind: "chair", x: 0.497, y: 2.825 }],
      spots: [{ name: "Bed", x: 1.984, y: 0.15 }, { name: "Chair 4", x: 3.435, y: 2.982 }, { name: "Open floor", x: 0.443, y: 2.89 }, { name: "Chair 2", x: 4.35, y: 0.37 }, { name: "Window", x: 1.5, y: 2 }], grid: [0.15, 0.3, 0.5].map((m) => ({ master: m, cells: cells(m) })) }; }
  const lyricsNext = withLyrics ? { id: "mock2", lines: [[2, "Another song begins to play"], [8, "Soft light on the water"], [14, "Carry me home"]] as [number, string][] } : null;
  const lights = { on: s !== "idle" && s !== "paused" && s !== "bare", lights: [{ id: "light.bed_bar", name: "Light bar", mode: "art", color: "#e8943a" }, { id: "light.bed_led", name: "LED strip", mode: "art", color: "#5b6fb5" }, { id: "light.bed_lamp", name: "Bedside lamp", mode: "white", color: "#fff1d6" }, { id: "light.liv_a", name: "Floor lamp", mode: "white", color: "#fff1d6" }] };
  const info = s === "takeover" ? [{ id: "garage", zone: "takeover", title: "Garage door has been open for 20 minutes", detail: "Tap to close it from Permuta", icon: "alert", priority: 90 }] : [];
  const dayEvents = [ev("English 11", -170, 50, "#7c8cff"), ev("Seminary", -110, 50, "#ffd60a"), ev("Chemistry", -20, 50, "#b48cff", { location: "Room 214", kind: "school" }), ev("Pre-Calculus", 35, 50, "#7c8cff", { kind: "school" }), ev("US History", 125, 50, "#7c8cff", { kind: "school" }), ev("Basketball practice", 240, 90, "#ff8a65")];
  const hr = new Date(now).getHours();
  return {
    screen: { widgets: ["clock", "weather", "agenda", "music"], homeSpeakers: ["Bridger's Speakers", "Nest Audio 1", "Nest Mini", "Bedroom"], calmAfterSec: 0, pageSec: 6, minDwellSec: 0, ...(pulseMin ? { pulseMin } : {}) }, theme: null,
    agenda: { events: s === "bare" ? [] : (s === "day" || s === "busy" ? dayEvents : events).filter((e) => e.end > sec) },
    music: s === "music" || s === "nightmusic" ? (cycleSec ? cycled(true) : music(true)) : s === "paused" ? music(false) : null,
    lyrics, lyricsNext, lights, info: info as never, extra,
    status: { away: s === "away", at: s === "offline" ? sec - 900 : sec - 5 },
    weather: { current: { temperature_2m: 43, weather_code: 0, is_day: hr >= 7 && hr < 19 ? 1 : 0 }, daily: { time: [0, 1, 2, 3, 4].map((i) => new Date(now + i * 864e5).toISOString().slice(0, 10)), temperature_2m_max: [53, 64, 67, 61, 59], temperature_2m_min: [36, 38, 45, 51, 48], weather_code: [0, 1, 2, 3, 0] } },
    location: { lat: 40.76, lon: -111.89, name: "Home" },
    updatedAt: new Date(now).toISOString(), now,
  };
}

/** Fake Home Assistant state for the control panel preview. */
export function mockHome(bare = false, o: { musicLights?: boolean; running?: string[]; many?: boolean } = {}): Home {
  const L = (id: string, name: string, room: string, on: boolean, b: number, extra = {}) => ({ id: `light.${id}`, name, kind: "light" as const, room, on, brightness: b, dimmable: true, ...extra });
  const devices: Home["devices"] = [
    L("bed_lamp", "Bedside lamp", "Bedroom", true, 0.6, { kelvinRange: [2200, 6500] as [number, number], kelvin: 3000 }), L("bed_bar", "Light bar", "Bedroom", true, 0.9, { supportsColor: true, color: [24, 80] as [number, number] }), L("bed_led", "LED strip", "Bedroom", false, 0.5, { supportsColor: true }),
    L("liv_a", "Floor lamp", "Living room", true, 0.61, { kelvinRange: [2200, 6500] as [number, number], kelvin: 3030 }), L("liv_b", "Ceiling", "Living room", false, 0.8), L("liv_c", "Shelf lights", "Living room", true, 0.3),
    L("kit_a", "Counter", "Kitchen", true, 1), L("kit_b", "Pendants", "Kitchen", false, 0.7),
    { id: "switch.fairy", name: "Fairy lights", kind: "plug" as const, room: "Bedroom", on: true, dimmable: false },
    { id: "switch.heater", name: "Space heater", kind: "plug" as const, room: "Bedroom", on: false, dimmable: false },
    { id: "fan.bed", name: "Bedroom fan", kind: "fan", room: "Bedroom", on: true, dimmable: false, percentage: 0.66, speedCount: 3, oscillating: true, direction: "forward", presets: ["sleep"] },
    { id: "media_player.bridger_s_speakers", name: "Bridger's Speakers", kind: "media", room: "Speakers", on: true, dimmable: false, playing: true, volume: 0.4, title: "NEW DROP", artist: "Don Toliver" },
    { id: "media_player.nest_audio_1", name: "Nest Audio 1", kind: "media", room: "Speakers", on: true, dimmable: false, playing: true, volume: 0.35 },
    { id: "media_player.bedroom_3", name: "Bedroom", kind: "media", room: "Speakers", on: true, dimmable: false, playing: true, volume: 0.3 },
    { id: "media_player.bedroom_2", name: "Bedroom", kind: "media", room: "Speakers", on: true, dimmable: false, playing: false, volume: 0.3 },
    { id: "media_player.mini", name: "Nest Mini", kind: "media", room: "Speakers", on: false, dimmable: false, playing: false, volume: 0.2 },
  ] as Home["devices"];
  devices.push({ id: "switch.out4", name: "Outdoor Plug 7C78B27301C2 Plug 4", kind: "plug", room: "Bedroom", on: true, dimmable: false });
  if (o.many) devices.push(...[0.2, 0.45, 0.75].map((b, i) => L(`more_${i}`, `Room Light ${i + 5}`, "Living room", true, b, { supportsColor: true, color: [i * 90, 80] as [number, number] })), ...[5, 6].map((n) => ({ id: `switch.out${n}`, name: `Outdoor Plug 7C78B27301C2 Plug ${n}`, kind: "plug" as const, room: "Bedroom", on: false, dimmable: false })));      // a full house, to check that Home still fits
  devices.sort((a, b) => (a.room + a.name).localeCompare(b.room + b.name));          // the order the server sends them in (Bedroom before Bridger's Speakers)
  return { configured: true, reachable: true, devices: bare ? devices.map((d) => ({ ...d, on: false })) : devices, away: false, musicLights: o.musicLights ?? !bare, running: o.running ?? [], rooms: ["Bedroom", "Kitchen", "Living room"] };
}

/** Four made-up weeks of Home Assistant history for the suggested-routine card: music at about 5:30 PM at 35%, living-room lights at 7,
 *  Night at about 10:40 PM (most nights), the kitchen lights at 7 AM on weekdays. */
export function mockHabits(now: number): import("./habits").Habits {
  const ids = ["media_player.bridger_s_speakers", "light.liv_a", "light.liv_c", "script.home_base_night", "light.bed_lamp", "light.bed_bar", "light.kit_a", "light.kit_b"];
  const ev: [number, number, number, number][] = [];
  const at = (k: number, h: number, m: number) => { const d = new Date(now); d.setDate(d.getDate() - k); d.setHours(h, m, 0, 0); return Math.round(d.getTime() / 1000); };
  for (let k = 1; k <= 28; k++) {
    const j = ((k * 7) % 11) - 5, dow = new Date(at(k, 12, 0) * 1000).getDay(), weekday = dow > 0 && dow < 6;
    if (weekday) ev.push([6, at(k, 7, 0 + j), 1, -1], [7, at(k, 7, 1 + j), 1, -1], [6, at(k, 7, 45 + j), 0, -1], [7, at(k, 7, 45 + j), 0, -1]);
    ev.push([0, at(k, 17, 30 + j), 1, 35], [1, at(k, 19, 0 + j), 1, -1], [2, at(k, 19, 1 + j), 1, -1]);
    if (k % 7 !== 2) ev.push([3, at(k, 22, 40 + j), 1, -1], [1, at(k, 22, 41 + j), 0, -1], [2, at(k, 22, 41 + j), 0, -1], [4, at(k, 22, 41 + j), 0, -1], [5, at(k, 22, 41 + j), 0, -1], [0, at(k, 22, 41 + j), 0, -1]);
  }
  ev.sort((a, b) => a[1] - b[1]);
  return { ids, from: at(29, 0, 0), to: Math.round(now / 1000), ev };
}
