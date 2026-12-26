/** Tapperiet BRUS, To Øl's brewpub on Guldbergsgade, from its own events calendar on tapperietbrus.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-tapperietbrus-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `9001-${DATE}`, title: "Planted DJ", date: DATE, time: "22:00", endTime: "02:00", venue: "Tapperiet BRUS", address: "Guldbergsgade 29F, 2200 København N", area: "kbh",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, category: "DJ Lineup", url: "https://tapperietbrus.dk/event/planted-dj/", ticketUrl: null,
  description: "Planted DJ plays all night", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("tapperietbrus", { events: [row(over)] }, DATE)[0]!;

describe("tapperietbrus", () => {
  test("is a source", () => expect(SOURCES).toContain("tapperietbrus"));

  test("a DJ night in the bar, on its evening only, past midnight to 02:00", () => {
    expect(itemsOf("tapperietbrus", { events: [row(), row({ id: "9002-2030-12-21", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `tapperietbrus:9001-${DATE}`, source: "tapperietbrus", kind: "event", title: "Planted DJ", date: DATE, time: "22:00", endTime: "02:00", venue: "Tapperiet BRUS",
        address: "Guldbergsgade 29F, 2200 København N", area: "kbh", priceText: null, priceMin: null, priceMax: null, free: null, audience: ["voksne"], categories: ["DJ"], indoor: true,
        url: "https://tapperietbrus.dk/event/planted-dj/", extra: { description: "Planted DJ plays all night", onSale: null },
      }),
    ]);
  });

  test("a beer day, a free street party outdoors, an event of neither, a sold-out one, a cancelled one", () => {
    expect(one({ title: "Planted Porter Day", time: null, endTime: null, category: "Special Events", description: "Baltic porters to sample" })).toMatchObject({ categories: ["Øl"], time: null, indoor: true });
    expect(one({ title: "Street Party", category: null, priceDKK: 0, free: true, priceText: "Free", description: null })).toMatchObject({ categories: ["Øl"], indoor: false, free: true, priceMin: 0, priceMax: 0, extra: { onSale: null } });
    expect(one({ title: "Drink and draw", category: null, description: "Bring a pencil" })).toMatchObject({ categories: [], indoor: true });
    expect(one({ title: "Planted Music Bingo", category: "Quiz & Bingo", description: "Win a crate of beer" })).toMatchObject({ categories: ["Quiz"] });
    expect(one({ title: "Beer dinner", category: "Special Events", priceDKK: 395, free: false, priceText: "395 DKK", soldOut: true })).toMatchObject({ priceMin: 395, priceMax: 395, free: false, extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and maps its rows", async () => {
    const urls: string[] = [];
    const event = (id: number, start: string, end: string) => ({
      id, title: "Planted DJ", description: "<p>A &amp; B</p>", url: "https://tapperietbrus.dk/event/planted-dj/", all_day: false, start_date: start, end_date: end,
      cost: "", website: "", hide_from_listings: false, categories: [{ name: "DJ Lineup" }], venue: { venue: "BRUS", address: "Guldbergsgade 29F", zip: "2200", city: "Copenhagen" },
    });
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return Response.json({ events: [event(9001, `${DATE} 22:00:00`, "2030-12-21 02:00:00"), event(9002, "2030-12-21 22:00:00", "2030-12-22 02:00:00")], total: 2, total_pages: 1 });
    }) as unknown as typeof fetch;
    const r = await fetchDay("tapperietbrus", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toHaveLength(1);
    const u = new URL(urls[0]!);
    expect(u.origin + u.pathname).toBe("https://tapperietbrus.dk/wp-json/tribe/events/v1/events");
    expect(Object.fromEntries(u.searchParams)).toEqual({ ends_after: "2030-12-19", starts_before: "2030-12-21", per_page: "50", page: "1" });
    expect(r.items).toMatchObject([{ id: `tapperietbrus:9001-${DATE}`, title: "Planted DJ", time: "22:00", endTime: "02:00", categories: ["DJ"], extra: { description: "A & B" } }]);
  });
});
