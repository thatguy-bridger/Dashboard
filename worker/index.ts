// What Cloudflare runs: the site as OpenNext builds it, plus the music keeper.
// @ts-ignore: made by the build
import site from "../.open-next/worker.js";
export { MusicKeeper } from "./music";
export default { fetch: site.fetch };
