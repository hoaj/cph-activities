/** Kellervenner, the cellar bar on Amagerbro, from the REST API of its own calendar. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kellervenner-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "9001", title: "PLANTED BAND", date: DATE, time: "21:00", endTime: null, venue: "Kellervenner", address: "Hollænderdybet 1, 2300 København S", area: "kbh", categories: ["Live musik"],
  priceDKK: 120, free: false, priceText: "120 kr.", soldOut: null, cancelled: false, url: "https://kellervenner.dk/event/planted-band/", ticketUrl: "https://place2book.com/da/sw2/sales/planted",
  description: "Planted musik i kælderen", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("kellervenner", { events: [row(over)] }, DATE)[0]!;

describe("kellervenner", () => {
  test("is a source", () => expect(SOURCES).toContain("kellervenner"));

  test("a concert, with the bar's own category; only the asked day", () => {
    expect(itemsOf("kellervenner", { events: [row(), row({ id: "9002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "kellervenner:9001", source: "kellervenner", kind: "event", title: "PLANTED BAND", date: DATE, time: "21:00", endTime: null, venue: "Kellervenner",
        address: "Hollænderdybet 1, 2300 København S", area: "kbh", priceText: "120 kr.", priceMin: 120, priceMax: 120, free: false, audience: [], categories: ["Live musik"], indoor: true,
        url: "https://kellervenner.dk/event/planted-band/", extra: { description: "Planted musik i kælderen", onSale: null },
      }),
    ]);
  });

  test("a free night, two prices, a sold-out one, a cancelled one", () => {
    expect(one({ title: "DJ AFTEN", categories: ["DJ"], priceDKK: 0, free: true, priceText: "Gratis" })).toMatchObject({ categories: ["DJ"], free: true, priceMin: 0, priceMax: 0 });
    expect(one({ priceDKK: null, priceText: "100 kr. – 150 kr." })).toMatchObject({ priceMin: 100, priceMax: 150, free: false });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and maps its rows, without the closed days", async () => {
    const urls: URL[] = [];
    const entry = (id: number, title: string, start: string, over: Record<string, unknown> = {}) => ({
      id, title, description: "<div>A &amp; B</div>", url: `https://kellervenner.dk/event/planted-${id}/`, all_day: false, start_date: start, end_date: start, cost: "120,00kr.",
      website: "", hide_from_listings: false, categories: [{ name: "Live musik" }], venue: [], ...over,
    });
    const events = [
      entry(9001, "Planted &#038; venner", `${DATE} 21:00:00`),
      entry(9002, "LUKKET", `${DATE} 00:00:00`, { end_date: "2031-01-06 00:00:00", cost: "Gratis", categories: [] }),
      entry(9003, "Planted jam", "2030-12-21 20:00:00"),
    ];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(new URL(String(input instanceof Request ? input.url : input)));
      return Response.json({ events, total: events.length, total_pages: 1 });
    }) as unknown as typeof fetch;
    const r = await fetchDay("kellervenner", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls.map((u) => [u.origin + u.pathname, u.searchParams.get("starts_before")])).toEqual([["https://kellervenner.dk/wp-json/tribe/events/v1/events", DATE]]);
    expect(r.items).toMatchObject([{ id: "kellervenner:9001", title: "Planted & venner", time: "21:00", priceMin: 120, categories: ["Live musik"], extra: { description: "A & B" } }]);
  });
});
