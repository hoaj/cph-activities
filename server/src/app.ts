// The HTTP side: /healthz, the website, its events and its map. Anything else is a bare 404.
import { send, type Asset } from "./assets";
import { ICON_ROUTES } from "./icons";
import type { Log } from "./log";
import { PAGE_HEADERS, sendMap, type Site } from "./site";

export type AppConfig = {
  log: Log;
  /** Take the client address from the proxy's X-Forwarded-For (its last entry), not the socket. */
  trustProxy?: boolean;
  now?: () => number;
  site?: Site;
  /** Without it nothing is collected here, and the events are unavailable. */
  days?: (day: string) => Asset | null;
};

export type Handler = (req: Request, socketIp?: string) => Promise<Response>;

const bare = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers });

/** A font's name has spaces in it. */
function decode(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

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

    const map = cfg.site?.map.get(decode(path));
    const file = cfg.site?.files.get(path);
    const day = path.startsWith("/api/days/") ? path.slice("/api/days/".length) : null;
    if (!map && !file && day === null) return done(bare(404));
    if (req.method !== "GET" && req.method !== "HEAD") return done(bare(405, { allow: "GET, HEAD" }));
    // one visit makes many of these
    if (map) return sendMap(map);
    if (file) return done(send(req, file, path === "/" ? PAGE_HEADERS : {}));
    if (!cfg.days) return done(bare(503));
    const events = cfg.days(day!);
    return done(events ? send(req, events) : bare(404));
  };
}
