import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CITY_IDS } from "../../skills/cities";
import { tag } from "../cities/kbh/map.json";
import { asset, send } from "../src/assets";
import { createLogger } from "../src/log";
import { startServer } from "../src/server";
import { buildSite } from "../src/site";

const tiles = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const logs: string[] = [];
const dir = mkdtempSync(join(tmpdir(), "site-test-"));
const maps = join(dir, "map"), map = join(maps, "kbh");
let server: ReturnType<typeof startServer>;
let base: string;

beforeAll(async () => {
  for (const id of CITY_IDS) mkdirSync(join(maps, id), { recursive: true });
  mkdirSync(join(map, "fonts", "Planted Sans"), { recursive: true });
  writeFileSync(join(map, "copenhagen.pmtiles"), tiles);
  writeFileSync(join(map, "fonts", "Planted Sans", "0-255.pbf"), "PBF");
  writeFileSync(join(dir, "secret.txt"), "SECRET");
  const days = (day: string) => (day === "2026-12-05" ? asset(JSON.stringify({ day, text: "planted ".repeat(100) }), "application/json", "no-cache") : null);
  server = startServer({ port: 0, log: createLogger((l) => logs.push(l)), site: await buildSite(maps), cities: { kbh: { days } } });
  base = `http://localhost:${server.port}`;
});
afterAll(() => {
  server.stop(true);
  rmSync(dir, { recursive: true, force: true });
});
const get = (path: string, headers: Record<string, string> = {}, method = "GET") => fetch(base + path, { method, headers, decompress: false });

describe("the page", () => {
  test("names only files that are served, kept for good", async () => {
    const r = await get("/");
    expect([r.status, r.headers.get("content-type"), r.headers.get("cache-control")]).toEqual([200, "text/html; charset=utf-8", "no-cache"]);
    const html = await (await fetch(base + "/")).text();
    const own = [...html.matchAll(/<(?:link|script|img)\b[^>]*?(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]!);
    expect(own.filter((p) => p.startsWith("/assets/")).map((p) => p.split(".").pop()).sort()).toEqual(["css", "js"]);
    for (const p of own) expect([p, (await get(p)).status]).toEqual([p, 200]);
    expect(html).not.toMatch(/(?:src|href)="\.\//);
    for (const p of own.filter((p) => p.startsWith("/assets/"))) expect((await get(p)).headers.get("cache-control")).toContain("immutable");
  });
  test("has the browser ask for today's events at once, but not for today's when the address is another day's", async () => {
    const link = (await get("/")).headers.get("link")!;
    expect(link).toMatch(/^<\/api\/days\/\d{4}-\d{2}-\d{2}>; rel=preload; as=fetch; crossorigin$/);
    expect((await get("/?d=2026-12-05")).headers.get("link")).toBeNull();
  });
  test("the search has no line under its field", async () => {
    expect(await (await get("/")).text()).toMatch(/id="search-cancel"[^\n]*\n<\/div>\n<\/div>/);
  });
  test("has one button to all the filters, for a phone's list", async () => {
    expect(await (await get("/")).text()).toMatch(/<button[^>]*id="open-filters"[^>]*aria-haspopup="dialog"/);
  });
  test("its fonts are its own", async () => {
    const css = await (await fetch(base + (await (await fetch(base + "/")).text()).match(/\/assets\/[^"]+\.css/)![0])).text();
    const fonts = [...css.matchAll(/url\("?(\/fonts\/[^")]+)/g)].map((m) => m[1]!);
    expect(fonts).toHaveLength(2);
    for (const f of fonts) expect([(await get(f)).status, (await get(f)).headers.get("content-type")]).toEqual([200, "font/woff2"]);
    expect(css).not.toMatch(/url\("?https?:/);
  });
  test("may load and run nothing but what is here, and Cloudflare's counter of page views", async () => {
    const csp = (await get("/")).headers.get("content-security-policy")!;
    expect(csp).toContain("default-src 'none'");
    const theme = (await (await fetch(base + "/")).text()).match(/<script>(.*?)<\/script>/)![1]!;
    expect(csp).toContain(`script-src 'self' 'sha256-${new Bun.CryptoHasher("sha256").update(theme).digest("base64")}' https://static.cloudflareinsights.com;`);
    expect(csp).toContain("connect-src 'self' https://cloudflareinsights.com;");
    expect(csp.replaceAll(/https:\/\/(static\.)?cloudflareinsights\.com/g, "")).not.toMatch(/https?:|\*/);
  });
  test("the map is a chunk of its own, not in what the page starts with", async () => {
    const site = await buildSite(maps);
    const read = (a: { body: Uint8Array }) => new TextDecoder().decode(a.body);
    const text = (path: string) => read(site.files.get(path)!), page = read(site.pages.kbh);
    const entry = page.match(/\/assets\/app-[^"]+\.js/)![0];
    expect(text(entry)).not.toContain("pmtiles://");
    expect([...site.files.keys()].some((p) => p.endsWith(".js") && text(p).includes("pmtiles://"))).toBe(true);
    // the pictures shown before it are the page's own, kept for good
    const pictures = [...page.matchAll(/\/assets\/(?:phone|desk)(?:-dark)?-[^"]+\.webp/g)].map((m) => site.files.get(m[0])!);
    expect(pictures.map((f) => [f.type, f.cache.includes("immutable")])).toEqual(Array(4).fill(["image/webp", true]));
  });
  test("shows the credit for the map", async () => {
    const html = await (await fetch(base + "/")).text();
    for (const s of ['href="https://www.openstreetmap.org/copyright"', "© OpenStreetMap", "Bydele: Københavns Kommune (CC BY)", "Kommunegrænse: Klimadatastyrelsen, DAGI (CC BY 4.0)"]) expect(html).toContain(s);
  });
});

describe("a day", () => {
  test("is JSON, smaller when the browser can unpack it, and not sent again when it is the same", async () => {
    const plain = await get("/api/days/2026-12-05", { "accept-encoding": "identity" });
    expect([plain.status, plain.headers.get("content-type"), plain.headers.get("content-encoding"), plain.headers.get("vary")]).toEqual([200, "application/json", null, "accept-encoding"]);
    const whole = await plain.text();
    expect(JSON.parse(whole).day).toBe("2026-12-05");
    const packed = await get("/api/days/2026-12-05", { "accept-encoding": "gzip, br" });
    expect(packed.headers.get("content-encoding")).toBe("gzip");
    expect(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await packed.arrayBuffer())))).toBe(whole);
    const again = await get("/api/days/2026-12-05", { "if-none-match": packed.headers.get("etag")! });
    expect([again.status, await again.text()]).toEqual([304, ""]);
  });
  test("a day that is not there is a 404, and one is only read", async () => {
    expect((await get("/api/days/2026-12-04")).status).toBe(404);
    expect((await get("/api/days/")).status).toBe(404);
    expect((await get("/api/days/2026-12-05", {}, "POST")).status).toBe(405);
  });
  test("where nothing is collected, the events are unavailable", async () => {
    const none = startServer({ port: 0, log: () => {} });
    expect((await fetch(`http://localhost:${none.port}/api/days/2026-12-05`)).status).toBe(503);
    none.stop(true);
  });
});

describe("the map", () => {
  test("a range of the tiles", async () => {
    const r = await get(`/map/${tag}/copenhagen.pmtiles`, { range: "bytes=100-199" });
    expect([r.status, r.headers.get("content-range")]).toEqual([206, "bytes 100-199/1000"]);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(tiles.slice(100, 200));
    expect((await get(`/map/${tag}/copenhagen.pmtiles`)).headers.get("cache-control")).toContain("immutable");
  });
  test("a font, whose name has a space", async () => {
    expect(await (await get(`/map/${tag}/fonts/Planted%20Sans/0-255.pbf`)).text()).toBe("PBF");
  });
  test("nothing outside its folder", async () => {
    for (const p of ["../secret.txt", "%2e%2e/secret.txt", "..%2fsecret.txt", "fonts/..%2f..%2f..%2fsecret.txt", "fonts", "", "%", "constructor"]) expect([p, (await get(`/map/${tag}/${p}`)).status]).toEqual([p, 404]);
  });
  test("is not logged, as one visit makes many of them", async () => {
    const before = logs.length;
    await get(`/map/${tag}/copenhagen.pmtiles`);
    expect(logs.length).toBe(before);
    await get("/");
    expect(logs.length).toBe(before + 1);
  });
});

test("HEAD has the headers and no body", async () => {
  for (const p of ["/", "/api/days/2026-12-05", `/map/${tag}/copenhagen.pmtiles`]) {
    const r = await get(p, {}, "HEAD");
    expect([p, r.status, await r.text()]).toEqual([p, 200, ""]);
    expect(Number(r.headers.get("content-length"))).toBeGreaterThan(0);
  }
});
test("a browser that refuses gzip is not sent it", () => {
  const a = asset("planted ".repeat(100), "text/plain", "no-cache");
  for (const [accept, encoding] of [["gzip", "gzip"], ["br, gzip;q=0.5", "gzip"], ["gzip;q=0", null], ["identity", null], ["", null]] as const)
    expect([accept, send(new Request("http://x/", { headers: { "accept-encoding": accept } }), a).headers.get("content-encoding")]).toEqual([accept, encoding]);
});
