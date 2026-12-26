// The HTTP side: /healthz, the website, its events and its map, the pages for search engines (src/seo.ts), and the archive for the weekly check of the analysis. Anything else is a bare 404.
import { timingSafeEqual } from "node:crypto";
import { send, type Asset } from "./assets";
import { today } from "./collect/schedule";
import { ICON_ROUTES, OG } from "./icons";
import type { Log } from "./log";
import type { CityId } from "../../skills/cities";
import { cityAt } from "../cities";
import type { createPages } from "./seo";
import { sendMap, type Site } from "./site";

export type AppConfig = {
  log: Log;
  /** Take the client address from the proxy's X-Forwarded-For (its last entry), not the socket. */
  trustProxy?: boolean;
  now?: () => number;
  site?: Site;
  /** By the first word of the address asked for: kbh.hvaskerder.dk. */
  cities?: Partial<Record<CityId, CityServed>>;
};

/** What one city's address answers with, beside the page. */
export interface CityServed {
  /** Without it nothing is collected here, and the events are unavailable. */
  days?: (day: string) => Asset | null;
  /** A past day for the weekly check of the analysis (maintainer/analysis.md), to a request with `Authorization: Bearer <token>`. Without it, 404. */
  archive?: { token: string; day: (day: string) => unknown };
  /** The page for a shared address, an event's ?d=<day>&e=<id> or a place's ?p=<id>, with it in the head for a link's preview (src/seo.ts); null when it is not there. */
  shared?: (params: URLSearchParams) => Asset | null;
  /** The pages for search engines, robots.txt, sitemap.xml and llms.txt (src/seo.ts). */
  pages?: ReturnType<typeof createPages>;
}

export type Handler = (req: Request, socketIp?: string) => Promise<Response>;

const bare = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers });

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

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
    const url = new URL(req.url);
    const path = url.pathname;
    const ip = ipOf(req, socketIp);
    const { id } = cityAt(url.hostname);
    const city = cfg.cities?.[id] ?? {};
    const started = now();
    const done = (res: Response) => {
      cfg.log("request", { city: id, method: req.method, path: path.slice(0, 80), status: res.status, ms: now() - started, ip });
      return res;
    };

    if (path === "/healthz") {
      if (req.method !== "GET" && req.method !== "HEAD") return bare(405, { allow: "GET, HEAD" });
      return new Response(req.method === "HEAD" ? null : "ok", { status: 200, headers: { "content-type": "text/plain" } });
    }

    const archived = path.startsWith("/api/archive/") && city.archive ? path.slice("/api/archive/".length) : null;
    if (archived !== null) {
      if (req.method !== "GET") return done(bare(405, { allow: "GET" }));
      if (!same(req.headers.get("authorization") ?? "", `Bearer ${city.archive!.token}`)) return done(bare(401));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(archived)) return done(bare(404));
      return done(Response.json(city.archive!.day(archived), { headers: { "cache-control": "no-store" } }));
    }

    const page = city.pages?.(path, url.searchParams.get("lang") === "en" ? "en" : "da");
    if (page) {
      if (req.method !== "GET" && req.method !== "HEAD") return done(bare(405, { allow: "GET, HEAD" }));
      // not send(): a 304 would leave a page that is gone blank
      if (page.status) return done(new Response(req.method === "HEAD" ? null : page.page.body, { status: page.status, headers: { ...page.headers, "content-type": page.page.type, "cache-control": page.page.cache } }));
      return done(send(req, page.page, page.headers));
    }

    const map = cfg.site?.map.get(decode(path));
    const file = (Object.hasOwn(ICON_ROUTES, path) ? ICON_ROUTES[path] : undefined) ?? (path === "/" ? cfg.site?.pages[id] : path === "/og.png" ? OG[id] : cfg.site?.files.get(path));
    const day = path.startsWith("/api/days/") ? path.slice("/api/days/".length) : null;
    if (!map && !file && day === null) return done(bare(404));
    if (req.method !== "GET" && req.method !== "HEAD") return done(bare(405, { allow: "GET, HEAD" }));
    // one visit makes many of these
    if (map) return sendMap(map);
    const shared = path === "/" ? city.shared?.(url.searchParams) : null;
    // the page's script asks for today's events: the browser is told so with the page, and has them sooner
    const link: Record<string, string> = path === "/" && city.days && !url.searchParams.get("d") ? { link: `</api/days/${today(now())}>; rel=preload; as=fetch; crossorigin` } : {};
    if (file) return done(send(req, shared ?? file, path === "/" ? { ...cfg.site!.headers, ...link } : {}));
    if (!city.days) return done(bare(503));
    const events = city.days(day!);
    return done(events ? send(req, events) : bare(404));
  };
}
