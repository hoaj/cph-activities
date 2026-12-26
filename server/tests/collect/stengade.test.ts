/** Spillestedet Stengade, from the programme on its own front page, stengade.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-stengade-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "2030-12-20-planted-band", title: "Planted Band + Support: Seed", categories: ["Concert"], date: DATE, time: "20:00", endTime: "02:00", venue: "Spillestedet Stengade",
  address: "Stengade 18, 2200 København N", area: "kbh", priceDKK: null, free: false, priceText: null, soldOut: null, cancelled: false,
  url: "https://www.stengade.dk/show/2030/12/20/planted-band", ticketUrl: "https://billetto.dk/e/e-1000001", description: null, ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("stengade", { events: [row(over)] }, DATE)[0]!;

describe("stengade", () => {
  test("is a source", () => expect(SOURCES).toContain("stengade"));

  test("a ticketed concert, paid at a price the ticket seller has; only the asked day", () => {
    expect(itemsOf("stengade", { events: [row(), row({ id: "2030-12-21-other", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "stengade:2030-12-20-planted-band", source: "stengade", kind: "event", title: "Planted Band + Support: Seed", date: DATE, time: "20:00", endTime: "02:00",
        venue: "Spillestedet Stengade", address: "Stengade 18, 2200 København N", priceText: null, priceMin: null, priceMax: null, free: false, audience: [],
        categories: ["Koncert"], indoor: true, url: "https://www.stengade.dk/show/2030/12/20/planted-band", extra: { onSale: null },
      }),
    ]);
  });

  test("the bar's free DJ night, a party, a card with no category, a sold-out concert, a cancelled one", () => {
    expect(one({ title: "NATFEST: DJ Planted", categories: [], priceDKK: 0, free: true, priceText: "Free Entry", time: "23:30" })).toMatchObject({
      categories: ["Natklub"], free: true, priceMin: 0, priceMax: 0, priceText: "Free Entry",
    });
    expect(one({ title: "Christmas flavor with Planted Kru", categories: ["Christmas Party"] })).toMatchObject({ categories: ["Natklub"] });
    // a concert night with a DJ after it is a concert
    expect(one({ title: "Planted Band + NATFEST: DJ Seed", categories: ["Concert", "Vinterjazz Festival"] })).toMatchObject({ categories: ["Koncert"] });
    expect(one({ title: "Planted Band", categories: [] })).toMatchObject({ categories: [] });
    expect(one({ soldOut: true })).toMatchObject({ extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
    expect(one({ description: "Doors 19:00" }).extra).toMatchObject({ description: "Doors 19:00" });
  });

  test("fetchDay runs the real command on the front page and maps its rows", async () => {
    const urls: string[] = [];
    const card = (path: string, title: string, stamps: string, excerpt: string) => `<article class="eventlist-event eventlist-event--upcoming">
      <div class="eventlist-cats"><a href="?category=Concert">Concert</a></div>
      <h1 class="eventlist-title"><a href="${path}" class="eventlist-title-link">${title}</a></h1>
      <ul class="eventlist-meta"><li class="eventlist-meta-address">Spillestedet Stengade <a href="http://maps.google.com?q=18 Stengade København, 2200 Denmark" class="eventlist-meta-address-maplink">(map)</a></li>
      <li class="eventlist-meta-export"><a href="http://www.google.com/calendar/event?action=TEMPLATE&text=x&dates=${stamps}" class="eventlist-meta-export-google">Google Calendar</a></li></ul>
      <div class="eventlist-excerpt"><p>${excerpt}</p></div></article>`;
    const page = `<!doctype html><html><body><div class="sqs-events-collection-list"><div class="eventlist eventlist--upcoming">${[
      card("/show/2030/12/20/planted-band", "Planted Band", "20301220T190000Z/20301221T010000Z", `Follow <a href="https://www.facebook.com/events/1">Facebook Event</a><br>Get Your <a href="https://billetto.dk/e/e-1000001/select?color=%23459197">Tickets</a>`),
      card("/show/2030/12/21/next-day", "Next Day // Free Entry", "20301221T190000Z/20301222T010000Z", `Free Entry`),
    ].join("")}</div></div></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("stengade", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.stengade.dk/"]);
    expect(r.items).toMatchObject([
      { id: "stengade:2030-12-20-planted-band", title: "Planted Band", time: "20:00", endTime: "02:00", free: false, categories: ["Koncert"], url: "https://www.stengade.dk/show/2030/12/20/planted-band" },
    ]);
  });
});
