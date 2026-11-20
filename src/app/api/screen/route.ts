import { allowed, deny, pinOf } from "@/lib/auth";
import { readAll } from "@/lib/supabase";
import { buildScreen } from "@/lib/screen";
import { memo } from "@/lib/memo";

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
    const kv = await memo(`screen:${pin}`, 4000, () => readAll(pin));          // several screens asking at once cost one trip to the database
    return Response.json(buildScreen(kv, await weather(kv["config:location"]?.v as Loc | undefined), Date.now()));
  } catch { return Response.json({ error: "storage" }, { status: 502 }); }
}
