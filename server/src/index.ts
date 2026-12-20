// Entry point: PORT (default 8080), TRUST_PROXY, DATA_DIR (the collector runs when it is set) and LLM_API_KEY (with
// LLM_BASE_URL, LLM_MODEL: the analysis runs when it is set), MAPBOX_TOKEN (a public token: the page uses Mapbox's map),
// ARCHIVE_TOKEN (the weekly judge reads the archive with it) and FACEBOOK_PROXY (Facebook's pages are read through it when
// Facebook walls the server, and SMK's calendar always). See server/README.md.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { llmFromEnv } from "./analyse";
import { createDays } from "./api";
import { judgedDay } from "./archive";
import { createCollector } from "./collect/collector";
import { filerFromEnv } from "./collect/issues";
import { createLogger } from "./log";
import { createPages, createShared } from "./seo";
import { startServer } from "./server";
import { buildSite } from "./site";
import { Store } from "./store";

const log = createLogger();
// Before the server listens: a folder that cannot be written to must not pass the health check.
const dir = process.env.DATA_DIR;
if (dir) mkdirSync(dir, { recursive: true });
const store = dir ? new Store(join(dir, "events.sqlite")) : undefined;
const llm = llmFromEnv(process.env);
if (dir && !llm) log("warning", { message: "LLM_API_KEY is not set: the analysis is off" });
const collector = dir && store ? createCollector({ store, filer: filerFromEnv(process.env, log), log, stateRoot: join(dir, "state"), llm, facebookProxy: process.env.FACEBOOK_PROXY }) : undefined;

const days = store && createDays(store);
const site = await buildSite(undefined, process.env.MAPBOX_TOKEN);
const server = startServer({
  port: Number(process.env.PORT ?? 8080),
  log,
  site,
  days,
  shared: days && createShared(site.files.get("/")!, days),
  pages: createPages(days),
  archive: store && process.env.ARCHIVE_TOKEN ? { token: process.env.ARCHIVE_TOKEN, day: (day) => judgedDay(store, day) } : undefined,
  // Railway puts the client address last in X-Forwarded-For; set TRUST_PROXY=0 to use the socket.
  trustProxy: process.env.TRUST_PROXY !== "0",
});
log("listening", { port: server.port });

void collector?.run();

process.on("SIGTERM", () => {
  collector?.stop();
  server.stop();
  process.exit(0);
});
