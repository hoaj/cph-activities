// Entry point: PORT (default 8080) and TRUST_PROXY. See server/README.md.
import { createLogger } from "./log";
import { startServer } from "./server";

const log = createLogger();
const server = startServer({
  port: Number(process.env.PORT ?? 8080),
  log,
  // Railway puts the client address last in X-Forwarded-For; set TRUST_PROXY=0 to use the socket.
  trustProxy: process.env.TRUST_PROXY !== "0",
});
log("listening", { port: server.port });

process.on("SIGTERM", () => {
  server.stop();
  process.exit(0);
});
