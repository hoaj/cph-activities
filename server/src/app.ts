// The HTTP side: /healthz and the icons. Anything else is a bare 404.
import { ICON_ROUTES } from "./icons";
import type { Log } from "./log";

export type AppConfig = {
  log: Log;
  /** Take the client address from the proxy's X-Forwarded-For (its last entry), not the socket. */
  trustProxy?: boolean;
  now?: () => number;
};

export type Handler = (req: Request, socketIp?: string) => Promise<Response>;

const bare = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers });

export function createApp(cfg: AppConfig): Handler {
  const now = cfg.now ?? Date.now;

  const ipOf = (req: Request, socketIp?: string) => {
    if (cfg.trustProxy) {
      const last = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
      if (last) return last;
    }
    return socketIp ?? "unknown";
  };

  return async (req, socketIp) => {
    const path = new URL(req.url).pathname;
    const ip = ipOf(req, socketIp);
    const started = now();
    const done = (res: Response) => {
      cfg.log("request", { method: req.method, path: path.slice(0, 80), status: res.status, ms: now() - started, ip });
      return res;
    };

    if (path === "/healthz") {
      if (req.method !== "GET" && req.method !== "HEAD") return bare(405, { allow: "GET, HEAD" });
      return new Response(req.method === "HEAD" ? null : "ok", { status: 200, headers: { "content-type": "text/plain" } });
    }

    const icon = Object.hasOwn(ICON_ROUTES, path) ? ICON_ROUTES[path] : undefined;
    if (icon) {
      if (req.method !== "GET" && req.method !== "HEAD") return done(bare(405, { allow: "GET, HEAD" }));
      return done(new Response(req.method === "HEAD" ? null : icon.body, { status: 200, headers: { "content-type": icon.type, "content-length": String(icon.body.length), "cache-control": "public, max-age=86400" } }));
    }

    return done(bare(404));
  };
}
