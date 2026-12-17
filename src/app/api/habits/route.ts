import { allowed, deny } from "@/lib/auth";
import { habitsHistory } from "@/lib/ha";
import { memo } from "@/lib/memo";
export const dynamic = "force-dynamic";
// Read-only: four weeks of Home Assistant history, compacted, kept for an hour (it changes slowly; the screen does the rest).
export async function GET(req: Request) {
  if (!(await allowed(req))) return deny();
  const sp = (new URL(req.url).searchParams.get("speakers") ?? "").split(",").filter(Boolean).sort();
  try { return Response.json(await memo(`habits:${sp.join(",")}`, 3600e3, async () => { const h = await habitsHistory(sp); if (!h) throw new Error("no history"); return h; })); }
  catch { return Response.json(null, { status: 502 }); }
}
