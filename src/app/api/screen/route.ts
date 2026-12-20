import { allowed, deny, pinOf } from "@/lib/auth";
import { readAll } from "@/lib/supabase";
import { buildScreen } from "@/lib/screen";
import { spotifyNow } from "@/lib/spotify";
import { memo } from "@/lib/memo";
import { alive, settingsFrom } from "@/lib/engine";
import { keeper, keeperRows } from "@/lib/keeper";

export const dynamic = "force-dynamic";

type Loc = { lat: number; lon: number; name?: string };

async function weather(loc?: Loc) {
  if (!loc) return null;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&timezone=auto&forecast_days=5`;
    const r = await fetch(u, { next: { revalidate: 600 } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** What Permuta saved on the server (layout, live state) plus the weather for the place Permuta says you are. */
export async function GET(req: Request) {
  if (!(await allowed(req))) return deny();
  try {
    const pin = pinOf(req);
    let kv = await memo(`screen:${pin}`, 4000, () => readAll(pin));          // several screens asking at once cost one trip to the database
    const now = Date.now();
    // Permuta reports the music every few seconds while it runs. When it has gone quiet (computer closed) the music keeper reads it off the speakers; only if they have
    // nothing (music on a phone) is Spotify itself asked, and the answer is remembered a while.
    const m = kv["state:music"]?.v as { at?: number; track?: string } | undefined;
    if (alive(settingsFrom(kv).seen, now)) await memo("keeper-hello", 300_000, () => keeper({ pin, kv: keeperRows(kv) }));          // so it knows your lights before it's needed
    else {
      const k = await memo("keeper", 1200, () => keeper({ pin, kv: keeperRows(kv) })), at = new Date(now).toISOString();
      if (k?.lights) kv = { ...kv, "state:lights": { v: k.lights, at } };
      if (k?.music) kv = { ...kv, "state:music": { v: k.music, at }, "state:lyrics": { v: k.lyrics ?? null, at }, "state:lyrics_next": { v: null, at } };
      else if (!m?.track || now - Number(m.at ?? 0) > 150_000) { const sp = await memo("spotify", 10_000, () => spotifyNow(now)); if (sp) kv = { ...kv, "state:music": { v: sp, at } }; }
    }
    return Response.json(buildScreen(kv, await weather(kv["config:location"]?.v as Loc | undefined), now));
  } catch { return Response.json({ error: "storage" }, { status: 502 }); }
}
