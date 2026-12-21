/** Nationalmuseet's guided tours, from its own calendar on nationalmuseet.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-22";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-nationalmuseet-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const urls: string[] = [];
const answer = (body: string) =>
  (async (input: RequestInfo | URL) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return new Response(`<!doctype html><html><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
  }) as unknown as typeof fetch;
const row = (over: Record<string, unknown> = {}) => ({
  id: `planted-tour-${DATE}-1100`, title: "Planted tour", date: DATE, time: "11:00", endTime: "12:00", venue: "Nationalmuseet", address: "Ny Vestergade 10, 1471 København K", area: "cph",
  types: ["Rundvisning"], signup: true, url: "https://nationalmuseet.dk/begivenheder/planted-tour", description: "A planted text.", ...over,
});

describe("nationalmuseet", () => {
  test("is a source", () => expect(SOURCES).toContain("nationalmuseet"));

  test("a tour with its start and end, its type as category and no price; only the asked day", () => {
    expect(itemsOf("nationalmuseet", { events: [row(), row({ date: "2030-12-23" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `nationalmuseet:planted-tour-${DATE}-1100`, source: "nationalmuseet", kind: "event", title: "Planted tour", date: DATE, time: "11:00", endTime: "12:00", venue: "Nationalmuseet",
        address: "Ny Vestergade 10, 1471 København K", priceText: null, priceMin: null, free: null, audience: [], categories: ["Rundvisning"], indoor: true,
        url: "https://nationalmuseet.dk/begivenheder/planted-tour", extra: { description: "A planted text.", onSale: null },
      }),
    ]);
  });

  test("a family tour is for children too", () => {
    expect(itemsOf("nationalmuseet", { events: [row({ types: ["Familierundvisning"] })] }, DATE)[0]).toMatchObject({ audience: ["børn"], categories: ["Familierundvisning"] });
  });

  test("fetchDay runs the real command on the calendar and maps its rows", async () => {
    // Nuxt's page data: one flat list whose objects point at the places of their values
    const data = [
      { dates: 1, window: 2, hasMore: 5 }, [6], { from: 3, to: 4 }, "2030-12-20", "2031-01-20", true,
      { id: 7, events: 8 }, "12/22/2030", [9, 17], { title: 10, link: 11, entries: 13, tags: 16, timeframes: 16 }, "Planted tour", { url: 12 }, "/begivenheder/planted-tour",
      [14], { key: 15, value: 20 }, "14:00", [], { title: 18, entries: 16, timeframes: 19 }, "Planted exhibition", [21], "1 time", "Hele dagen",
    ];
    const fake = answer(`<script type="application/json" id="__NUXT_DATA__">${JSON.stringify(data)}</script>`);
    const r = await fetchDay("nationalmuseet", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://nationalmuseet.dk/kalender"]);
    expect(r.items).toMatchObject([{ id: `nationalmuseet:planted-tour-${DATE}-1400`, title: "Planted tour", time: "14:00", endTime: "15:00" }]);
  });
});
