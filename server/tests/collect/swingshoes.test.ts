/** SwingShoes, from its own calendar of every swing organiser on swingshoes.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-swingshoes-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const URL_ = `https://swingshoes.dk/events/planted-social-${DATE}/`;
const row = (over: Record<string, unknown> = {}) => ({
  id: "9001", title: "Planted Social Dance", kind: "dance", genres: ["Lindy hop"], organiser: "SwingShoes", date: DATE, time: "19:30", endTime: "22:00", venue: "Planted Hall", address: "Haveselskabetsvej 3A, 1823 Frederiksberg",
  point: { lat: 55.67, lng: 12.54 }, area: "cph", priceDKK: 0, free: true, priceText: "Free", soldOut: null, cancelled: false, url: URL_, ticketUrl: null, description: "No class, just dancing.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("swingshoes", { events: [row(over)] }, DATE)[0]!;

describe("swingshoes", () => {
  test("is a source", () => expect(SOURCES).toContain("swingshoes"));

  test("a free social dance; only the asked day", () => {
    expect(itemsOf("swingshoes", { events: [row(), row({ id: "9002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "swingshoes:9001", source: "swingshoes", kind: "event", title: "Planted Social Dance", date: DATE, time: "19:30", endTime: "22:00", venue: "Planted Hall", address: "Haveselskabetsvej 3A, 1823 Frederiksberg",
        point: { lat: 55.67, lng: 12.54 }, priceText: "Free", priceMin: 0, priceMax: 0, free: true, audience: [], categories: ["Social dans", "Lindy hop"], indoor: true, url: URL_,
        extra: { description: "No class, just dancing.", onSale: null },
      }),
    ]);
  });

  test("a concert, a workshop, a party from a price, outdoors, sold out and cancelled", () => {
    expect(one({ kind: "music", genres: ["Jazz"], priceDKK: 75, free: false, priceText: "75 kr." })).toMatchObject({ categories: ["Koncert", "Jazz"], priceMin: 75, priceMax: 75, free: false });
    expect(one({ kind: "workshop", genres: ["Balboa"] })).toMatchObject({ categories: ["Danseworkshop", "Balboa"] });
    // the cheapest ticket says nothing of the dearest
    expect(one({ priceDKK: 150, free: false, priceText: "From 150 DKK" })).toMatchObject({ priceMin: 150, priceMax: null });
    expect(one({ description: "Social dancing outdoors in the park." })).toMatchObject({ indoor: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and maps its rows", async () => {
    const urls: string[] = [];
    const event = (id: number, date: string, title: string) => ({
      id, kind: "event", title, cancelled: false, url: URL_, venue: "Planted Hall", when: "Fri 20 Dec, 19:30 - 22:00", fee: "75 kr.", dancing: "yes", genreNames: ["Blues"], comment: "**Planted.**", organiserLabel: "SwingShoes", date, lat: 55.67, lng: 12.54,
    });
    const events = [event(1, DATE, "Planted &#8211; SOLD OUT"), event(2, "2030-12-21", "Other")];
    const body = `<!doctype html><html><body><script type="application/json" class="ss-events-json">${JSON.stringify(events)}</script><div class="ss-events-list">${events
      .map((e) => `<div class="ss-events-row" data-id="${e.id}"><p class="ss-events-row-address">Haveselskabetsvej 3A, 1823 Frederiksberg</p></div>`)
      .join("")}</div></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("swingshoes", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://swingshoes.dk/events/"]);
    expect(r.items).toMatchObject([
      { id: "swingshoes:1", title: "Planted", time: "19:30", endTime: "22:00", address: "Haveselskabetsvej 3A, 1823 Frederiksberg", priceMin: 75, categories: ["Social dans", "Blues"], extra: { description: "Planted.", onSale: false } },
    ]);
  });
});
