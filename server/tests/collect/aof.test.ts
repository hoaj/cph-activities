/** AOF's workshops, tours and talks that are held once, from the evening school's own site, aof.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import KBH from "../../cities/kbh";
import SVENDBORG from "../../cities/svendborg";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { sourcesOf } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-aof-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "101", title: "Planted syning", category: "Kreativ fritid", subCategory: "Syning", date: DATE, time: "10:00", endTime: "15:00", venue: "Planted Skole", address: "Plantedvej 1, 2200 København N", area: "kbh",
  priceDKK: 335, free: false, priceText: "335 kr.", soldOut: null, cancelled: false, url: "https://aof.dk/kreativ-fritid/syning/planted-4827100001", ticketUrl: "https://aof.dk/kreativ-fritid/syning/planted-4827100001", description: "Planted text.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("aof", { events: [row(over)] }, DATE)[0]!;

describe("aof", () => {
  test("is a source of both cities", () => {
    for (const city of [KBH, SVENDBORG]) expect(sourcesOf(city)).toContain("aof");
  });

  test("a workshop, with its price; only the asked day", () => {
    expect(itemsOf("aof", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "aof:101", source: "aof", kind: "event", title: "Planted syning", date: DATE, time: "10:00", endTime: "15:00", venue: "Planted Skole", address: "Plantedvej 1, 2200 København N", area: "kbh",
        priceText: "335 kr.", priceMin: 335, priceMax: 335, free: false, audience: [], categories: ["Kreativ fritid", "Syning"], indoor: true,
        url: "https://aof.dk/kreativ-fritid/syning/planted-4827100001", extra: { description: "Planted text.", onSale: null },
      }),
    ]);
  });

  test("a city walk is outdoors, a tour may be either; a full one is not on sale", () => {
    expect(one({ category: "Oplev din by", subCategory: "Byvandringer" }).indoor).toBe(false);
    expect(one({ category: "Oplev din by", subCategory: "Rundvisninger" }).indoor).toBeNull();
    expect(one({ category: null, subCategory: null }).categories).toEqual([]);
    expect(one({ soldOut: true }).extra.onSale).toBe(false);
  });

  test("fetchDay runs the real command for each city: its own courses, and none of several meetings", async () => {
    const card = (id: string, over: Record<string, unknown>) => ({
      id, url: `/kreativ-fritid/syning/planted-${id}-4827100001`, title: `Planted ${id}`, location: "Plantedvej 1, København N", startDate: "20. december, 2030", fromTime: "10:00", toTime: "15:00", numberOfLessons: "1", price: 335, ...over,
    });
    const fake = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      const svendborg = url.searchParams.get("filters")?.includes("Svendborg") ?? false;
      if (url.pathname.endsWith("/NewSearch")) {
        const cards = svendborg ? [card("3", { location: "Plantedgade 5, Svendborg" })] : [card("1", {}), card("2", { numberOfLessons: "10" })];
        return Response.json({
          pageSize: 24, totalCount: cards.length, cards,
          facets: { zipcodes: { list: ["København", "Frederiksberg", "5700  Svendborg"].map((key) => ({ key })) }, categories: { list: [{ value: "Kreativ fritid", children: [{ value: "Syning", path: "/kreativ-fritid/syning" }] }] } },
        });
      }
      if (url.pathname.endsWith("/AvailableSeats")) return Response.json([{ umbracoId: Number(url.searchParams.get("courses")), availableSeats: 3, showWaitList: false, showIsClosed: false }]);
      const [street, postalCode, town] = url.pathname.includes("planted-3") ? ["Plantedgade 5", "5700", "Svendborg"] : ["Plantedvej 1", "2200", "København N"];
      const event = { Event: [{ location: [{ name: "Planted Skole", address: { streetAddress: street, postalCode, addressLocality: town } }] }] };
      return new Response(`<script type="application/ld+json">${JSON.stringify(event)}</script><h1>Planted</h1><div class="prose"><p>Planted text.</p></div>`, { headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const of = async (city: typeof KBH) => {
      const r = await fetchDay("aof", DATE, { city, deps: { fetch: fake, stateRoot, retryDelays: [] } });
      expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
      return r.items.map((i) => [i.id, i.title, i.address, i.area]);
    };
    expect(await of(KBH)).toEqual([["aof:1", "Planted 1", "Plantedvej 1, 2200 København N", "kbh"]]);
    expect(await of(SVENDBORG)).toEqual([["aof:3", "Planted 3", "Plantedgade 5, 5700 Svendborg", "svendborg"]]);
  });
});
