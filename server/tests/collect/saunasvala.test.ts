/** Sauna Svala, guided saunagus at Sluseholmen, from its booking pages on Understory. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-saunasvala-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-1", title: "Planted - Saunagus", date: DATE, time: "19:00", endTime: "20:00", venue: "Sauna Svala", address: "Sluseholmen 2 - 4, 2450 København", area: "cph",
  priceDKK: 200, free: false, priceText: "Fra 200 kr.", soldOut: null, cancelled: false, url: "https://sauna-svala.understory.io/experience/aaa1",
  ticketUrl: "https://sauna-svala.understory.io/checkout/aaa1?eventId=planted-1", description: "Varme og ro", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("saunasvala", { events: [row(over)] }, DATE)[0]!;

describe("saunasvala", () => {
  test("is a source", () => expect(SOURCES).toContain("saunasvala"));

  test("a session with its lowest price; only the asked day", () => {
    expect(itemsOf("saunasvala", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "saunasvala:planted-1", source: "saunasvala", kind: "event", title: "Planted - Saunagus", date: DATE, time: "19:00", endTime: "20:00", venue: "Sauna Svala",
        address: "Sluseholmen 2 - 4, 2450 København", priceText: "Fra 200 kr.", priceMin: 200, priceMax: null, free: false, audience: [], categories: ["Saunagus"], indoor: true,
        url: "https://sauna-svala.understory.io/experience/aaa1", extra: { description: "Varme og ro", onSale: null },
      }),
    ]);
  });

  test("one price, a course, a sold-out session, a cancelled one", () => {
    expect(one({ priceText: "200 kr." })).toMatchObject({ priceMin: 200, priceMax: 200 });
    expect(one({ title: "Planted Gusmester Kursus", endTime: null })).toMatchObject({ categories: ["Kursus"], endTime: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the front page and each gus type's data, and maps its rows", async () => {
    const urls: string[] = [];
    // the site's turbo-stream: a flat list in which objects and lists point at their values by index, and -5 is null
    const flat: unknown[] = [];
    const add = (v: unknown): number => {
      if (v === null) return -5;
      const i = flat.push(null) - 1;
      if (Array.isArray(v)) flat[i] = v.map(add);
      else if (typeof v === "object") flat[i] = Object.fromEntries(Object.entries(v!).map(([k, x]) => [`_${add(k)}`, add(x)]));
      else flat[i] = v;
      return i;
    };
    const showing = (eventId: string, day: string, status: string, displayName = ["Sluseholmen 2 - 4", "2450 København"]) => ({
      eventId, experienceName: "Planted - Saunagus", checkoutHref: `/checkout/aaa1?eventId=${eventId}`, startTime: `${day}T19:00:00`, endTime: `${day}T20:00:00`,
      timeZone: "Europe/Copenhagen", location: { displayName }, status, description: null, price: null,
    });
    add({
      "routes/experience/route": {
        data: {
          experience: { id: "aaa1", name: "Planted - Saunagus", description: "Varme og ro" },
          events: [showing("p1", DATE, "soldOut"), showing("p2", "2030-12-21", "available"), showing("p3", DATE, "available", ["Amagerstrandvej 301", "2770 København S"])],
          defaultPrice: { amountCents: 20000, currency: "DKK", exponent: 2 }, showFromPrice: true, availabilityUnavailable: false,
        },
      },
    });
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return url.includes("/experience/")
        ? new Response(JSON.stringify(flat), { headers: { "content-type": "text/x-script" } })
        : new Response('<!doctype html><html><body><a href="/experience/aaa1">Planted</a></body></html>', { headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("saunasvala", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://sauna-svala.understory.io/", "https://sauna-svala.understory.io/experience/aaa1.data?_routes=routes%2Fexperience%2Froute"]);
    expect(r.items).toMatchObject([{ id: "saunasvala:p1", title: "Planted - Saunagus", time: "19:00", endTime: "20:00", priceMin: 200, extra: { description: "Varme og ro", onSale: false } }]);
  });
});
