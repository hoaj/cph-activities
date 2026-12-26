/** MATO (ma.to), events it collects in Copenhagen from venues' and organisers' Instagram posts. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-mato-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-1", title: "Planted Saunagus", date: DATE, time: "17:15", endTime: "20:00", venue: "Planted Sauna", address: "Plantevej 23, 2400 København NV", area: "kbh",
  priceDKK: 85, free: false, priceText: "85 kr.", soldOut: null, cancelled: false, url: "https://www.instagram.com/p/PlAnTeD123/", ticketUrl: null, categories: ["Wellness"],
  description: "A planted sauna evening.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("mato", { events: [row(over)] }, DATE)[0]!;

describe("mato", () => {
  test("is a source", () => expect(SOURCES).toContain("mato"));

  test("an evening at a sauna, MATO's own category, linking to the Instagram post; only the asked day", () => {
    expect(itemsOf("mato", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "mato:planted-1", source: "mato", kind: "event", title: "Planted Saunagus", date: DATE, time: "17:15", endTime: "20:00", venue: "Planted Sauna",
        address: "Plantevej 23, 2400 København NV", priceText: "85 kr.", priceMin: 85, priceMax: 85, free: false, audience: [], categories: ["Wellness"], indoor: null,
        url: "https://www.instagram.com/p/PlAnTeD123/", extra: { description: "A planted sauna evening.", onSale: null },
      }),
    ]);
  });

  test("for children, indoors, free, sold out, cancelled; never a ma.to link, not even with a ticket link", () => {
    expect(one({ categories: ["Kids", "Workshops"] })).toMatchObject({ audience: ["børn"], categories: ["Kids", "Workshops"], indoor: true });
    expect(one({ categories: ["Film"], priceDKK: 0, free: true, priceText: "Free" })).toMatchObject({ indoor: true, free: true, priceMin: 0 });
    expect(one({ categories: [], priceDKK: null, free: null, priceText: null })).toMatchObject({ categories: [], indoor: null, priceMin: null, priceText: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
    const linked = one({ url: "https://www.instagram.com/plantedsauna/", ticketUrl: "https://tickets.example/planted" });
    expect(linked.url).toBe("https://www.instagram.com/plantedsauna/");
    expect(JSON.stringify(itemsOf("mato", { events: [row(), row({ id: "2", ticketUrl: "https://tickets.example/1" })] }, DATE))).not.toContain("ma.to");
  });

  test("fetchDay runs the real command on the day's listing and the night before's, and maps its rows", async () => {
    const urls: string[] = [];
    const event = (id: string, startDate: string) => ({
      id, title: "Planted Party", description: "Short", longDescription: "A planted party.", startDate, endDate: startDate, hasStartTime: true, hasEndTime: false, startTimeEstimated: false,
      endTimeEstimated: true, price: "Free", priceNumeric: 0, isFreePrice: true, username: "plantedbar", venueUsername: "plantedbar", shortcode: "PlAnTeD456", venueName: "Planted Bar",
      venueLocation: "Planted Bar", venueAddress: "", currencySymbol: "kr", categories: [{ name: "Party", slug: "party" }],
    });
    const flight = `4c:["$","$L52",null,{"events":${JSON.stringify([event("p1", `${DATE}T22:00:00.000+01:00`), event("p2", "2030-12-21T22:00:00.000+01:00")])},"pagination":{"page":1,"limit":18,"total":2,"totalPages":1,"hasNext":false,"hasPrev":false}}]\n`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<html><body><script>self.__next_f.push(${JSON.stringify([1, flight])})</script></body></html>`, { headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("mato", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://ma.to/events/copenhagen/20-dec-2030", "https://ma.to/events/copenhagen/19-dec-2030/party%2Blive-music"]);
    expect(r.items).toMatchObject([{ id: "mato:p1", title: "Planted Party", time: "22:00", venue: "Planted Bar", free: true, categories: ["Party"], url: "https://www.instagram.com/p/PlAnTeD456/", extra: { description: "A planted party." } }]);
    expect(JSON.stringify(r.items)).not.toContain("ma.to");
  });
});
