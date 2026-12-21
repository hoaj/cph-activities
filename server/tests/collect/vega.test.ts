/** VEGA: concerts from the venue's own calendar. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2026-12-06";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-vega-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const concert = (over: Record<string, unknown> = {}) => ({
  id: "c1-2026-12-06", title: "Planted Band", date: DATE, time: "20:00", doorsOpen: "19:00", venue: "Lille VEGA", address: "Enghavevej 40, 1674 København V",
  area: "cph", priceDKK: 250, genres: ["Rock", "Indie"], status: "Køb", soldOut: false, cancelled: false, url: "https://vega.dk/event/planted-band-2026-12-06",
  ticketUrl: "https://tickets.example.test/vega", description: "A planted night of rock.", ...over,
});

describe("vega", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("vega");
  });

  test("a concert with its hall, start, price, genres and own page, indoors", () => {
    const [it] = itemsOf("vega", { events: [concert()] }, DATE);
    expect(it).toMatchObject({
      id: "vega:c1-2026-12-06", source: "vega", kind: "event", title: "Planted Band", date: DATE, time: "20:00", venue: "Lille VEGA",
      address: "Enghavevej 40, 1674 København V", priceText: "250 kr.", priceMin: 250, priceMax: 250, free: null, categories: ["Koncert", "Rock", "Indie"],
      indoor: true, url: "https://vega.dk/event/planted-band-2026-12-06", extra: { description: "A planted night of rock.", onSale: null },
    });
  });

  test("sold out is not on sale; cancelled says so; no price is unknown", () => {
    expect(itemsOf("vega", { events: [concert({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(itemsOf("vega", { events: [concert({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("vega", { events: [concert({ priceDKK: null })] }, DATE)[0]).toMatchObject({ priceText: null, priceMin: null, free: null });
  });

  test("a children's concert is for children", () => {
    expect(itemsOf("vega", { events: [concert({ title: "Planted Band for børn" })] }, DATE)[0]!.audience).toEqual(["børn"]);
  });

  test("a name that only contains the word is not for children", () => {
    expect(itemsOf("vega", { events: [concert({ title: "BØRNS" })] }, DATE)[0]!.audience).toEqual([]);
  });

  test("only the asked day", () => {
    expect(itemsOf("vega", { events: [concert()] }, "2026-12-07")).toEqual([]);
  });

  test("fetchDay runs the real command on VEGA's calendar and maps its rows", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const data = [
        {
          id: "c1", title: "Planted Band", slug: "planted-band-2026-12-06", price: 250, genre: { name: "Rock" }, secondaryGenre: null, tertiaryGenre: null,
          venue: { name: "Store VEGA" }, meta: { description: "Planted." },
          dates: [{ date: "2026-12-06T12:00:00.000Z", doorsOpenAt: "2026-05-28T17:00:00.000Z", time: "2026-05-28T18:00:00.000Z", purchaseAtHref: null, state: { name: "Køb" } }],
        },
      ];
      return new Response(JSON.stringify({ page: 1, totalPages: 1, hasNextPage: false, data }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("vega", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(new URL(urls[0]!).pathname).toBe("/api/events");
    expect(r.items).toMatchObject([{ id: "vega:c1-2026-12-06-2000", source: "vega", title: "Planted Band", time: "20:00", venue: "Store VEGA" }]);
  });
});
