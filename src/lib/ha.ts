export type Device = {
  id: string; name: string; kind: "light" | "plug" | "fan" | "media" | "display"; room: string; on: boolean;
  brightness?: number; dimmable: boolean; supportsColor?: boolean; color?: [number, number]; kelvin?: number; kelvinRange?: [number, number];
  percentage?: number; speedCount?: number; oscillating?: boolean; direction?: string; presets?: string[]; preset?: string;
  playing?: boolean; volume?: number; title?: string; artist?: string;
};
export type Home = { configured: boolean; reachable: boolean; devices: Device[]; away: boolean; musicLights: boolean; rooms: string[]; problem?: string };   // problem: why Home Assistant gave no devices, in plain words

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
  if (domain === "media_player") return { id: s.entity_id, name, kind: "media", room: "Speakers", on: s.state !== "off", dimmable: false, playing: s.state === "playing", volume: a.volume_level, title: a.media_title, artist: a.media_artist };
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
    return { configured: true, reachable: true, devices, away: states.some((s) => s.entity_id === "scene.home_base_before_leaving") && !states.some((s) => s.entity_id.startsWith("person.") && s.state === "home"), musicLights: on("input_boolean.home_base_music_lights"), rooms };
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
