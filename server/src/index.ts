// Entry point: PORT (default 8080), TRUST_PROXY and DATA_DIR (the collector runs when it is set). See server/README.md.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createCollector } from "./collect/collector";
import { filerFromEnv } from "./collect/issues";
import { createLogger } from "./log";
import { startServer } from "./server";
import { Store } from "./store";

const log = createLogger();
// Before the server listens: a folder that cannot be written to must not pass the health check.
const dir = process.env.DATA_DIR;
if (dir) mkdirSync(dir, { recursive: true });
const collector = dir ? createCollector({ store: new Store(join(dir, "events.sqlite")), filer: filerFromEnv(process.env, log), log, stateRoot: join(dir, "state") }) : undefined;

const server = startServer({
  port: Number(process.env.PORT ?? 8080),
  log,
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
