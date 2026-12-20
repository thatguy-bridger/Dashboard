// The routes' way to the music keeper (worker/music.ts). Null when there is none (local development) or it didn't answer.
import { getCloudflareContext } from "@opennextjs/cloudflare";

type Ask = { pin: string; kv?: Record<string, { v: unknown }>; cmd?: Record<string, unknown>; soon?: boolean };
export type Kept = { alive?: boolean; handled?: boolean; reachable?: boolean; music?: Record<string, unknown> | null; lights?: unknown; lyrics?: unknown };

export async function keeper(ask: Ask): Promise<Kept | null> {
  try {
    const ns = (getCloudflareContext().env as unknown as { MUSIC?: { idFromName(n: string): unknown; get(id: unknown): { fetch(u: string, i: RequestInit): Promise<Response> } } }).MUSIC;
    if (!ns) return null;
    const r = await ns.get(ns.idFromName("house")).fetch("https://keeper/", { method: "POST", body: JSON.stringify(ask), signal: AbortSignal.timeout(9000) });
    return r.ok ? ((await r.json()) as Kept) : null;
  } catch { return null; }
}
/** The rows the keeper learns from (and nothing else). */
export const keeperRows = (kv: Record<string, { v: unknown }>) => Object.fromEntries(["state:status", "state:lights", "state:music", "config:screen"].filter((k) => kv[k]).map((k) => [k, { v: kv[k].v }]));
