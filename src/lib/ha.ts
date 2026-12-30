export type Device = {
  id: string; name: string; kind: "light" | "plug" | "fan" | "media" | "display"; room: string; on: boolean;
  brightness?: number; dimmable: boolean; supportsColor?: boolean; color?: [number, number]; kelvin?: number; kelvinRange?: [number, number];
  percentage?: number; speedCount?: number; oscillating?: boolean; direction?: string; presets?: string[]; preset?: string;
  playing?: boolean; volume?: number; title?: string; artist?: string;
  tv?: boolean; source?: string; sources?: string[]; can?: number;          // can: what Home Assistant says a player can do
};
export type Home = { configured: boolean; reachable: boolean; devices: Device[]; away: boolean; musicLights: boolean; rooms: string[]; running?: string[]; bedAt?: number; problem?: string };   // running: Night, leaving or returning while its script is still at work; problem: why Home Assistant gave no devices, in plain words

const base = () => (process.env.HOME_ASSISTANT_URL ?? "").replace(/\/+$/, "");
const token = () => process.env.HOME_ASSISTANT_TOKEN ?? "";
export const haConfigured = () => !!base() && !!token();

async function ha(method: string, path: string, body?: unknown) {
  return fetch(base() + path, {
    method, cache: "no-store", signal: AbortSignal.timeout(12000),
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

type State = { entity_id: string; state: string; attributes: Record<string, any> };

function device(s: State): Device | null {
  const [domain] = s.entity_id.split(".");
  const a = s.attributes ?? {};
  const name: string = a.friendly_name ?? s.entity_id;
  if (s.state === "unavailable") return null;
  const screen = /\b(information|display|screen|monitor)\b/i.test(name);
  if (domain === "light") {
    const modes: string[] = a.supported_color_modes ?? [];
    const d: Device = { id: s.entity_id, name, kind: "light", room: "", on: s.state === "on", brightness: a.brightness != null ? a.brightness / 255 : undefined, dimmable: modes.some((m) => m !== "onoff"), supportsColor: modes.some((m) => ["hs", "rgb", "rgbw", "rgbww", "xy"].includes(m)) };
    if (Array.isArray(a.hs_color) && a.hs_color.length === 2 && a.color_mode && a.color_mode !== "color_temp") d.color = [Number(a.hs_color[0]), Number(a.hs_color[1])];
    if (modes.includes("color_temp") && a.min_color_temp_kelvin && a.max_color_temp_kelvin) { d.kelvinRange = [a.min_color_temp_kelvin, a.max_color_temp_kelvin]; d.kelvin = a.color_temp_kelvin; }
    return d;
  }
  if (domain === "switch") return { id: s.entity_id, name, kind: screen ? "display" : "plug", room: "", on: s.state === "on", dimmable: false };
  if (domain === "fan") {
    const f = Number(a.supported_features ?? 0);
    const d: Device = { id: s.entity_id, name, kind: "fan", room: "", on: s.state === "on", dimmable: false, presets: a.preset_modes ?? [], preset: a.preset_mode };
    if (f & 1 || a.percentage != null) { d.percentage = (a.percentage ?? 0) / 100; d.speedCount = Math.max(1, Math.round(100 / Math.max(a.percentage_step ?? 1, 0.5))); }
    if (f & 2 || a.oscillating != null) d.oscillating = !!a.oscillating;
    if (f & 4 || a.direction != null) d.direction = a.direction;
    return d;
  }
  if (domain === "media_player") return { id: s.entity_id, name, kind: "media", room: "Speakers", on: s.state !== "off", dimmable: false, playing: s.state === "playing", volume: a.volume_level, title: a.media_title, artist: a.media_artist,
    ...(a.device_class === "tv" || (/\b(tv|television)\b/i.test(name)) ? { tv: true, source: a.source, sources: Array.isArray(a.source_list) ? a.source_list.slice(0, 20) : undefined } : {}), can: a.supported_features };
  return null;
}

export async function home(): Promise<Home> {
  const empty: Home = { configured: haConfigured(), reachable: false, devices: [], away: false, musicLights: false, rooms: [] };
  if (!haConfigured()) return empty;
  try {
    let res: Response;
    try { res = await ha("GET", "/api/states"); }
    catch (e) { const n = (e as Error)?.name; return { ...empty, problem: n === "TimeoutError" || n === "AbortError" ? "Home Assistant didn't answer in time" : `Can't reach Home Assistant (${String((e as Error)?.message ?? e).slice(0, 80)})` }; }
    if (!res.ok) return { ...empty, problem: res.status === 401 ? "Home Assistant refused the dashboard's token (401)" : res.status === 403 ? "Home Assistant blocked the dashboard (403; it may have banned the address after failed logins)" : `Home Assistant answered ${res.status}` };
    const states: State[] = await res.json();
    const devices = states.map(device).filter((d): d is Device => !!d);
    const ids = devices.filter((d) => d.kind !== "media").map((d) => d.id);
    const tpl = `{% for e in ${JSON.stringify(ids)} %}{{ e }}|{{ area_name(e) or '' }}\n{% endfor %}`;
    const areas = new Map<string, string>();
    try {
      const t = await ha("POST", "/api/template", { template: tpl });
      if (t.ok) for (const line of (await t.text()).split("\n")) { const [id, area] = line.split("|"); if (id && area) areas.set(id.trim(), area.trim()); }
    } catch {}
    for (const d of devices) if (d.kind !== "media") d.room = areas.get(d.id) ?? "Other";
    const on = (id: string) => states.find((s) => s.entity_id === id)?.state === "on";
    const rooms = [...new Set(devices.filter((d) => d.kind === "light" || d.kind === "plug").map((d) => d.room))].sort();
    devices.sort((a, b) => (a.room + a.name).localeCompare(b.room + b.name));
    return { configured: true, reachable: true, devices, away: states.some((s) => s.entity_id === "scene.home_base_before_leaving") && !states.some((s) => s.entity_id.startsWith("person.") && s.state === "home"), musicLights: on("input_boolean.home_base_music_lights"), rooms, running: ["night", "leaving", "returning"].filter((n) => on(`script.home_base_${n}`)), bedAt: Date.parse(states.find((s) => s.entity_id === "script.home_base_night")?.attributes.last_triggered ?? "") || undefined };   // when Good night was last said, from the phone, the Mac, here or a button
  } catch (e) { return { ...empty, configured: true, problem: `Home Assistant sent something unreadable (${String((e as Error)?.message ?? e).slice(0, 80)})` }; }
}

/** Which lights are on, and in which rooms, in one small call (all the screens share the answer for a few seconds). */
export type Watch = { reachable: boolean; lights: number; byRoom: Record<string, number> };
export async function watch(): Promise<Watch> {
  const none: Watch = { reachable: false, lights: 0, byRoom: {} };
  if (!haConfigured()) return none;
  try {
    const tpl = "{% for s in states.light if s.state == 'on' %}L|{{ area_name(s.entity_id) or '' }}\n{% endfor %}ok";
    const res = await ha("POST", "/api/template", { template: tpl });
    if (!res.ok) return none;
    const text = await res.text();
    if (!text.trimEnd().endsWith("ok")) return none;
    const byRoom: Record<string, number> = {};
    let lights = 0;
    for (const line of text.split("\n")) if (line.startsWith("L|")) { lights++; const room = line.slice(2).trim().toLowerCase(); byRoom[room] = (byRoom[room] ?? 0) + 1; }
    return { reachable: true, lights, byRoom };
  } catch { return none; }
}

export async function call(domain: string, service: string, data: Record<string, unknown>) {
  const res = await ha("POST", `/api/services/${domain}/${service}`, data);
  return res.ok;
}

/** Four weeks of real changes for the suggested routine (read-only; see src/lib/habits.ts). Lights, plugs and the Night/leaving scripts as plain
 *  on/off (significant changes only, no attributes: small), the speakers' volume over the last 10 days. Null when Home Assistant can't answer. */
export async function habitsHistory(speakerIds: string[]): Promise<import("./habits").Habits | null> {
  if (!haConfigured()) return null;
  const { compactHistory } = await import("./habits");
  const to = Math.floor(Date.now() / 1000), from = to - 29 * 86400, volFrom = to - 10 * 86400;
  const iso = (s: number) => new Date(s * 1000).toISOString();
  const st = await ha("GET", "/api/states"); if (!st.ok) return null;
  const states: State[] = await st.json();
  const ids = states.map((s) => s.entity_id).filter((id) => /^(light|switch)\./.test(id) && !/\b(information|display|screen|monitor)\b/i.test(states.find((s) => s.entity_id === id)?.attributes?.friendly_name ?? ""));
  const speakers = speakerIds.filter((id) => /^media_player\.[a-z0-9_]{1,80}$/.test(id)).slice(0, 8);
  const all = [...ids, ...speakers, "script.home_base_night", "input_boolean.home_base_music_lights"].filter((id) => states.some((s) => s.entity_id === id));
  const q = (start: number, list: string[], extra: string) => `/api/history/period/${encodeURIComponent(iso(start))}?end_time=${encodeURIComponent(iso(to))}&filter_entity_id=${list.join(",")}${extra}`;
  const [main, vol] = await Promise.all([
    ha("GET", q(from, all, "&minimal_response&no_attributes&significant_changes_only")),
    speakers.length ? ha("GET", q(volFrom, speakers, "&significant_changes_only=0")).catch(() => null) : Promise.resolve(null),
  ]);
  if (!main.ok) return null;
  let volume: State[][] = [];
  if (vol && vol.ok) { const text = await vol.text(); if (text.length < 6e6) try { volume = JSON.parse(text); } catch {} }      // a huge answer is skipped, not parsed
  return compactHistory(await main.json(), from, to, volume as never);
}

/** The speakers that have a song, the music-lights switch and the lights that are on or can show colours, in one small call. Null when Home Assistant can't answer. */
export async function musicHouse(): Promise<import("./engine").House | null> {
  if (!haConfigured()) return null;
  const tpl = `{%- set n = namespace(p=[], c=[]) -%}
{%- for s in states.media_player if s.state in ['playing', 'buffering', 'paused'] -%}{%- set a = s.attributes -%}
{%- set n.p = n.p + [{'id': s.entity_id, 'name': s.name, 'state': s.state, 'title': a.get('media_title'), 'artist': a.get('media_artist'), 'album': a.get('media_album_name'), 'app': a.get('app_name'), 'type': a.get('media_content_type'), 'content': a.get('media_content_id'), 'art': a.get('entity_picture'), 'duration': a.get('media_duration'), 'position': a.get('media_position'), 'positionAt': as_timestamp(a.get('media_position_updated_at'), 0), 'volume': a.get('volume_level')}] -%}{%- endfor -%}
{%- for s in states.light if (s.attributes.get('supported_color_modes') or []) | select('in', ['hs', 'rgb', 'rgbw', 'rgbww', 'xy']) | list -%}{%- set n.c = n.c + [s.entity_id] -%}{%- endfor -%}
{{ {'on': is_state('input_boolean.home_base_music_lights', 'on'), 'p': n.p, 'c': n.c, 'lit': states.light | selectattr('state', 'eq', 'on') | map(attribute='entity_id') | list} | to_json }}`;
  try {
    const res = await ha("POST", "/api/template", { template: tpl });
    if (!res.ok) return null;
    const j = JSON.parse(await res.text()) as { on: boolean; p: Record<string, unknown>[]; c: string[]; lit: string[] };
    const t = (v: unknown) => (typeof v === "string" ? v : ""), n = (v: unknown) => { const x = Number(v); return v != null && Number.isFinite(x) ? x : 0; };
    return { lightsOn: j.on === true, colourLights: j.c ?? [], litLights: j.lit ?? [], players: (j.p ?? []).map((p) => ({ id: t(p.id), name: t(p.name), state: t(p.state), title: t(p.title), artist: t(p.artist), album: t(p.album), app: t(p.app), type: t(p.type), content: t(p.content), art: t(p.art), duration: n(p.duration), position: n(p.position), positionAt: n(p.positionAt), volume: p.volume == null ? null : n(p.volume) })) };
  } catch { return null; }
}
