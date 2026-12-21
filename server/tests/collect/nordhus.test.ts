/** Nordhus, the culture house in Nordhavn, from its own events list on nordhus.dk and each event's page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-nordhus-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "70001", title: "Planted Kvartet", categories: ["KONCERT"], date: DATE, time: "20:00", endTime: null, venue: "Nordhus", address: "Århusgade 124A, 2150 Nordhavn", area: "cph",
  priceDKK: 150, free: false, priceText: "150 DKK", soldOut: null, cancelled: false, url: "https://nordhus.dk/event/planted-kvartet/",
  ticketUrl: "https://nordhus.billetten.dk/index/eventdetails/eventno/9001", description: "VINTERJAZZ I NORDHUS\nPlanted jazz", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("nordhus", { events: [row(over)] }, DATE)[0]!;

describe("nordhus", () => {
  test("is a source", () => expect(SOURCES).toContain("nordhus"));

  test("a concert with its ticket; only the asked day", () => {
    expect(itemsOf("nordhus", { events: [row(), row({ id: "70002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "nordhus:70001", source: "nordhus", kind: "event", title: "Planted Kvartet", date: DATE, time: "20:00", endTime: null, venue: "Nordhus",
        address: "Århusgade 124A, 2150 Nordhavn", priceText: "150 DKK", priceMin: 150, priceMax: 150, free: false, audience: [], categories: ["Koncert"], indoor: true,
        url: "https://nordhus.dk/event/planted-kvartet/", extra: { description: "VINTERJAZZ I NORDHUS Planted jazz", onSale: null },
      }),
    ]);
  });

  test("the house's own categories; a free talk, folk dance, a workshop, a dinner, a walk outdoors", () => {
    expect(one({ categories: ["TALK"], priceDKK: 0, free: true, priceText: "gratis" })).toMatchObject({ categories: ["Foredrag"], free: true, priceMin: 0 });
    expect(one({ title: "Folkedans med Nordisk Dans", categories: ["MUSIK & FÆLLESSKAB"] })).toMatchObject({ categories: ["Dans"] });
    expect(one({ title: "Planted fællessang", categories: ["MUSIK & FÆLLESSKAB"] })).toMatchObject({ categories: ["Musik"] });
    expect(one({ title: "Linoleumstryk", categories: ["KREATIV"] })).toMatchObject({ categories: ["Workshop"], indoor: true });
    expect(one({ title: "Kinesisk Nytår", categories: ["MAD & DRIKKE"] })).toMatchObject({ categories: ["Mad og drikke"] });
    expect(one({ title: "GÅ København SAMMEN", categories: [], description: "GÅTUR #7. ØSTERBRO OG NORDHAVN" })).toMatchObject({ categories: ["Gåtur"], indoor: false });
    expect(one({ title: "GÅ København SAMMEN", categories: [], description: null })).toMatchObject({ categories: ["Gåtur"], indoor: false });
    expect(one({ categories: ["TALK"], description: "Om en gåtur i Grønland" })).toMatchObject({ categories: ["Foredrag"], indoor: true });
    expect(one({ categories: ["PERFORMANCEN"] })).toMatchObject({ categories: ["Performancen"] });
  });

  test("sold out, and cancelled", () => {
    expect(one({ soldOut: true })).toMatchObject({ extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the list and the event's page and maps its rows", async () => {
    const calls: string[] = [];
    const card = (slug: string, day: string) =>
      `<div class="event-item"><a href="https://nordhus.dk/event/${slug}/" class="absolute"><div class="event-tags"><span>fredag</span><span>${day}</span><span>20:00</span><span>150 DKK</span></div>` +
      `<div class="event-item-bottom"><div class="event-cats"><span>KONCERT</span></div><h1 class="event-title">Planted Kvartet</h1><p class="text-base">VINTERJAZZ I NORDHUS</p></div></a></div>`;
    const page =
      `<!doctype html><html><head><link rel='shortlink' href='https://nordhus.dk/?p=70001' /></head><body><div class="event-detail"><p>Planted &amp; jazz</p></div>` +
      `<div class="event-content-container"><div class="event-tags"><span>fredag</span><span>20.12.2030</span><span>20:00</span></div>` +
      `<div class="event-info"><span>Koncertstart<strong>20:00</strong></span><span>pris<strong>150 DKK</strong></span></div>` +
      `<div class="event-cta"><a class="btn" href="https://nordhus.billetten.dk/index/eventdetails/eventno/9001">KØB BILLETTER</a></div></div></body></html>`;
    const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if ((init?.method ?? "GET") === "POST") return Response.json({ data: card("planted-kvartet", "20.12.2030") + card("planted-senere", "21.12.2030"), nextPageNumber: 0 });
      return new Response(page, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("nordhus", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(calls).toEqual(["POST https://nordhus.dk/wp-admin/admin-ajax.php", "GET https://nordhus.dk/event/planted-kvartet/"]);
    expect(r.items).toMatchObject([
      { id: "nordhus:70001", title: "Planted Kvartet", time: "20:00", venue: "Nordhus", priceMin: 150, categories: ["Koncert"], extra: { description: "VINTERJAZZ I NORDHUS Planted & jazz" } },
    ]);
  });
});
