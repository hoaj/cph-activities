/** Public saunagus at Inipi on Amager Strand, from its booking page's service. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-inipi-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-1", title: "Saunagus", date: DATE, time: "17:00", endTime: "18:00", venue: "Inipi Amagerstrand", address: "Havkajakvej 8, 2300 København S", area: "kbh",
  priceDKK: 200, free: false, priceText: "200 kr.", soldOut: null, cancelled: false, url: "https://www.inipi.dk/sessions?type=Fyraftensgus", description: "Planted gus.", ...over,
});

describe("inipi", () => {
  test("is a source", () => expect(SOURCES).toContain("inipi"));

  test("a saunagus with its price, indoors; only the asked day; a sold-out one", () => {
    expect(itemsOf("inipi", { events: [row(), row({ id: "planted-2", date: "2030-12-21" }), row({ id: "planted-3", title: "Julegus", soldOut: true })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "inipi:planted-1", source: "inipi", kind: "event", title: "Saunagus", date: DATE, time: "17:00", endTime: "18:00", venue: "Inipi Amagerstrand",
        address: "Havkajakvej 8, 2300 København S", priceText: "200 kr.", priceMin: 200, priceMax: 200, free: false, audience: [], categories: ["Saunagus"], indoor: true,
        url: "https://www.inipi.dk/sessions?type=Fyraftensgus", extra: { description: "Planted gus.", onSale: null },
      }),
      expect.objectContaining({ id: "inipi:planted-3", title: "Julegus", categories: ["Saunagus"], extra: expect.objectContaining({ onSale: false }) }),
    ]);
  });

  test("two at the same start are sold out only when both are", () => {
    const sale = (...sold: (true | null)[]) => itemsOf("inipi", { events: sold.map((soldOut, i) => row({ id: `p${i}`, soldOut })) }, DATE).map((i) => i.extra.onSale);
    expect(sale(true, null)).toEqual([null, null]);
    expect(sale(true, true)).toEqual([false, false]);
    expect(itemsOf("inipi", { events: [row({ soldOut: true }), row({ id: "p2", time: "19:00" })] }, DATE).map((i) => i.extra.onSale)).toEqual([false, null]);
  });

  test("fetchDay runs the real command and maps its rows", async () => {
    const session = (id: string, date: string) => ({
      id, name: "Saunagus", description: "Planted gus.", date, time: "17:00:00", duration: 60, price: 200, max_participants: 19, current_participants: 19,
      block_new_bookings: false, location: "Havkajakvej, Amagerstrand", group_types: { is_private: false },
    });
    const fake = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      if (url.pathname === "/sessions") return new Response('<script src="/_next/static/chunks/a.js"></script>', { headers: { "content-type": "text/html" } });
      if (url.pathname.endsWith(".js")) return new Response('x("https://uumaizqduratxmciylff.supabase.co","eyJplanted.eyJplanted.planted")');
      return Response.json([session("planted-1", DATE), session("planted-2", "2030-12-21")]);
    }) as unknown as typeof fetch;
    const r = await fetchDay("inipi", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], complete: true });
    expect(r.items).toMatchObject([{ id: "inipi:planted-1", title: "Saunagus", time: "17:00", endTime: "18:00", priceMin: 200, categories: ["Saunagus"], extra: { onSale: false } }]);
  });
});
