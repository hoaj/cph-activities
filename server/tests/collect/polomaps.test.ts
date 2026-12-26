/** Polomaps (polomaps.com), events it picks in Copenhagen from venues' Instagram posts. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-polomaps-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "p1", title: "Planted Night", date: DATE, time: "20:00", venue: "Planted Bar", address: null, point: { lat: 55.7, lng: 12.5 }, area: "kbh", priceDKK: null, free: null, priceText: null,
  soldOut: null, cancelled: false, url: "https://www.instagram.com/p/PlAnTeD123/", account: "plantedbar", ticketUrl: null, categories: ["music", "other"], description: "A planted evening.", ...over,
});

describe("polomaps", () => {
  test("is a source", () => expect(SOURCES).toContain("polomaps"));

  test("an evening at its venue's point, linking to the Instagram post; only the asked day", () => {
    expect(itemsOf("polomaps", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "polomaps:p1", source: "polomaps", title: "Planted Night", date: DATE, time: "20:00", venue: "Planted Bar", point: { lat: 55.7, lng: 12.5 }, categories: ["music"],
        url: "https://www.instagram.com/p/PlAnTeD123/", extra: { description: "A planted evening.", onSale: null },
      }),
    ]);
    expect(itemsOf("polomaps", { events: [row({ soldOut: true, cancelled: true })] }, DATE)[0]!.extra).toMatchObject({ onSale: false, cancelled: true });
  });

  test("leaves out venues whose own programme is a source", () => expect(itemsOf("polomaps", { events: [row({ account: "vegacph" })] }, DATE)).toEqual([]));

  test("fetchDay runs the real command on the list and the event's page, and maps its rows", async () => {
    const event = { id: "p1", slug: "planted-night", title: "Planted Night", description: "Short", date: DATE, endDate: null, startTime: "19:00", location: { name: "Planted Bar" }, categories: ["food"], sourceUrl: "https://www.instagram.com/p/PlAnTeD123/", account: "plantedbar" };
    const flight = `80:["$","$L80",null,{"initialEvents":${JSON.stringify([event])},"moreEvents":[]}]\n`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      const script = url.endsWith("/events/copenhagen")
        ? `<script>self.__next_f.push(${JSON.stringify([1, flight])})</script>`
        : `<script type="application/ld+json">${JSON.stringify([{ "@type": "Event", location: { geo: { "@type": "GeoCoordinates", latitude: 55.7, longitude: 12.5 } } }])}</script>`;
      return new Response(`<html><body>${script}</body></html>`, { headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("polomaps", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(r.items).toMatchObject([{ id: "polomaps:p1", time: null, point: { lat: 55.7, lng: 12.5 }, categories: ["food"], url: "https://www.instagram.com/p/PlAnTeD123/" }]);
    expect(JSON.stringify(r.items)).not.toContain("polomaps.com");
  });
});
