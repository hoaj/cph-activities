// Entry point: PORT (default 8080), TRUST_PROXY, DATA_DIR (the collectors run when it is set) and LLM_API_KEY (with
// LLM_BASE_URL, LLM_MODEL: the analysis runs when it is set),
// ARCHIVE_TOKEN (the maintainer routine reads the archive with it) and FACEBOOK_PROXY (Facebook's pages are read through it when
// Facebook walls the server, and SMK's calendar always). See server/README.md.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { cities, type City } from "../cities";
import { llmFromEnv } from "./analyse";
import { createDays } from "./api";
import type { CityServed } from "./app";
import { judgedDay } from "./archive";
import { createCollector, createShare } from "./collect/collector";
import { filerFor, filerFromEnv } from "./collect/issues";
import { createLogger } from "./log";
import { createPages, createShared } from "./seo";
import { startServer } from "./server";
import { buildSite } from "./site";
import { Store } from "./store";

const log = createLogger();
const site = await buildSite();
const llm = llmFromEnv(process.env);
const filer = filerFromEnv(process.env, log);
const share = createShare();
if (process.env.DATA_DIR && !llm) log("warning", { message: "LLM_API_KEY is not set: the analysis is off" });

/** One city: its own store, collector and pages, with nothing of another's in them. */
function open(city: City) {
  if (!process.env.DATA_DIR) return { served: { pages: createPages(city, undefined) } satisfies CityServed };
  // the first city's data lies where it did before there were more
  const dir = city.id === "kbh" ? process.env.DATA_DIR : join(process.env.DATA_DIR, city.id);
  // Before the server listens: a folder that cannot be written to must not pass the health check.
  mkdirSync(dir, { recursive: true });
  const store = new Store(join(dir, "events.sqlite"), city);
  const cityLog: typeof log = (evt, fields) => log(evt, { city: city.id, ...fields });
  const collector = createCollector({ store, filer: filerFor(city, filer), log: cityLog, stateRoot: join(dir, "state"), llm, facebookProxy: process.env.FACEBOOK_PROXY, share });
  const days = createDays(store);
  const token = process.env.ARCHIVE_TOKEN;
  const served: CityServed = {
    days, pages: createPages(city, days), shared: createShared(city, site.pages[city.id], days),
    ...(token && { archive: { token, day: (day: string) => judgedDay(store, day) } }),
  };
  return { served, collector };
}
const opened = Object.values(cities).map((city) => [city.id, open(city)] as const);

const server = startServer({
  port: Number(process.env.PORT ?? 8080),
  log,
  site,
  cities: Object.fromEntries(opened.map(([id, { served }]) => [id, served])),
  // Railway puts the client address last in X-Forwarded-For; set TRUST_PROXY=0 to use the socket.
  trustProxy: process.env.TRUST_PROXY !== "0",
});
log("listening", { port: server.port });

for (const [, { collector }] of opened) void collector?.run();

process.on("SIGTERM", () => {
  for (const [, { collector }] of opened) collector?.stop();
  server.stop();
  process.exit(0);
});
