import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createLogger } from "../src/log";
import { startServer } from "../src/server";

const logs: string[] = [];
let server: ReturnType<typeof startServer>;
let base: string;

beforeAll(() => {
  server = startServer({ port: 0, log: createLogger((l) => logs.push(l)), trustProxy: true });
  base = `http://localhost:${server.port}`;
});
afterAll(() => server.stop(true));

describe("healthz", () => {
  test("answers 200 ok and is not logged", async () => {
    const before = logs.length;
    const r = await fetch(`${base}/healthz`);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("ok");
    expect((await fetch(`${base}/healthz`, { method: "POST" })).status).toBe(405);
    expect(logs.length).toBe(before);
  });
});

describe("anything else", () => {
  test("a bare 404", async () => {
    for (const path of ["/", "/mcp", "/mcp/x", "/api/keys", "/api/chat", "/icon.gif", "/icon.png/x", "/public/icon.svg", "/constructor", "/favicon.ico/"]) {
      for (const method of ["GET", "POST"]) {
        const r = await fetch(`${base}${path}`, { method });
        expect(r.status).toBe(404);
        expect(await r.text()).toBe("");
      }
    }
  });

  test("is logged with the proxy's client address, and an old /mcp/<secret> address without its secret", async () => {
    await fetch(`${base}/mcp/TOPSECRET`, { headers: { "x-forwarded-for": "9.9.9.9, 1.2.3.4" } });
    const line = logs.at(-1)!;
    expect(line).not.toContain("TOPSECRET");
    expect(JSON.parse(line)).toMatchObject({ evt: "request", method: "GET", path: "/mcp/<redacted>", status: 404, ip: "1.2.3.4" });
  });
});

describe("icons", () => {
  const sig = async (r: Response) => Array.from(new Uint8Array(await r.arrayBuffer()).slice(0, 4));
  const cases: [string, string, number[] | string][] = [
    ["/icon.png", "image/png", [0x89, 0x50, 0x4e, 0x47]],
    ["/icon-192.png", "image/png", [0x89, 0x50, 0x4e, 0x47]],
    ["/favicon.ico", "image/x-icon", [0, 0, 1, 0]],
    ["/icon.svg", "image/svg+xml", "<svg"],
    ["/og.png", "image/png", [0x89, 0x50, 0x4e, 0x47]],
  ];

  test("serve the right bytes, type and cache header", async () => {
    for (const [path, type, magic] of cases) {
      const r = await fetch(`${base}${path}`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe(type);
      expect(r.headers.get("cache-control")).toBe("public, max-age=86400");
      if (typeof magic === "string") expect(await r.text()).toContain(magic);
      else expect(await sig(r)).toEqual(magic);
    }
  });

  test("the 512 png is 512x512, the picture of a shared link 1200x630, and the ico holds a png", async () => {
    const png = new DataView(await (await fetch(`${base}/icon.png`)).arrayBuffer());
    expect([png.getUint32(16), png.getUint32(20)]).toEqual([512, 512]);
    const og = new DataView(await (await fetch(`${base}/og.png`)).arrayBuffer());
    expect([og.getUint32(16), og.getUint32(20)]).toEqual([1200, 630]);
    const ico = new Uint8Array(await (await fetch(`${base}/favicon.ico`)).arrayBuffer());
    expect(Array.from(ico.slice(22, 26))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  test("HEAD answers headers only; other methods get 405", async () => {
    const h = await fetch(`${base}/icon.png`, { method: "HEAD" });
    expect(h.status).toBe(200);
    expect(h.headers.get("content-type")).toBe("image/png");
    expect(Number(h.headers.get("content-length"))).toBeGreaterThan(0);
    expect((await h.arrayBuffer()).byteLength).toBe(0);
    const p = await fetch(`${base}/icon.png`, { method: "POST" });
    expect(p.status).toBe(405);
  });
});

describe("the archive", () => {
  const ask = async (path: string, init: RequestInit = {}, archive = true) => {
    const s = startServer({ port: 0, log: () => {}, ...(archive && { cities: { kbh: { archive: { token: "planted-token", day: (day: string) => [{ day }] } } } }) });
    try {
      return await fetch(`http://localhost:${s.port}${path}`, init);
    } finally {
      s.stop(true);
    }
  };
  const auth = { headers: { authorization: "Bearer planted-token" } };
  test("a past day to the judge's token, never cached", async () => {
    const r = await ask("/api/archive/2026-12-08", auth);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual([{ day: "2026-12-08" }]);
  });
  test("401 without the token or with another; 404 for what is not a date, and when the server has no token", async () => {
    expect((await ask("/api/archive/2026-12-08")).status).toBe(401);
    expect((await ask("/api/archive/2026-12-08", { headers: { authorization: "Bearer planted-tokem" } })).status).toBe(401);
    expect((await ask("/api/archive/x", auth)).status).toBe(404);
    expect((await ask("/api/archive/2026-12-08", auth, false)).status).toBe(404);
    expect((await ask("/api/archive/2026-12-08", { ...auth, method: "POST" })).status).toBe(405);
  });
});
