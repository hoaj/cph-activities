/** The Globe, the Irish pub in Nørregade, from the events page on the-globe.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-theglobe-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `${DATE}-1915-planted-quiz-night`, title: "PLANTED QUIZ NIGHT", category: "Events", date: DATE, time: "19:15", endTime: null, venue: "The Globe Irish Pub",
  address: "Nørregade 43-45, 1165 København K", area: "cph", priceDKK: 50, free: false, priceText: "50 KR CASH PER PERSON", soldOut: null, cancelled: false,
  url: "https://www.the-globe.dk/events/", ticketUrl: null, description: "MAX 5 PER TEAM\n50 KR CASH PER PERSON", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("theglobe", { events: [row(over)] }, DATE)[0]!;

describe("theglobe", () => {
  test("is a source", () => expect(SOURCES).toContain("theglobe"));

  test("a quiz with its price per person; only the asked day", () => {
    expect(itemsOf("theglobe", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `theglobe:${DATE}-1915-planted-quiz-night`, source: "theglobe", kind: "event", title: "PLANTED QUIZ NIGHT", date: DATE, time: "19:15", endTime: null, venue: "The Globe Irish Pub",
        address: "Nørregade 43-45, 1165 København K", priceText: "50 KR CASH PER PERSON", priceMin: 50, priceMax: 50, free: false, audience: [], categories: ["Quiz"], indoor: true,
        url: "https://www.the-globe.dk/events/", extra: { description: "MAX 5 PER TEAM 50 KR CASH PER PERSON", onSale: null },
      }),
    ]);
  });

  test("live music, a party with no price, sold out and cancelled", () => {
    expect(one({ title: "Planted Band", category: "Live Music" })).toMatchObject({ categories: ["Koncert"] });
    expect(one({ title: "ST. PATRICKS DAY", priceDKK: null, free: null, priceText: null })).toMatchObject({ categories: [], priceMin: null, free: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps its rows, without the matches", async () => {
    const urls: string[] = [];
    // the day stands only on the first item of each: 20 December 2030 is a Friday
    const item = (title: string, time: string, day = "") =>
      `<div class="globe-item event">${day}<div class="globe-item-header">${title}</div><div class="globe-item-meta"><span class="starts"><span class="time">${time}</span></span></div><div class="globe-item-description"><p>1st Prize 1200kr<br />50 KR CASH PER PERSON</p></div></div>`;
    const day = (label: string, weekday: string) => `<div class="globe-item-header day-label"> ${label}<span class="pull-right">${weekday}</span></div>`;
    const events = `${item("Planted FC Vs Other United", "16:00", `<div class="globe-item-header month-label">2030 December</div>${day("December 20th", "Friday")}`)}${item("PLANTED QUIZ", "19:15")}${item("Other", "19:15", day("December 21st", "Saturday"))}`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      const [filter, items] = url.endsWith("show=80") ? ["Live Music", "<p>No events found.</p>"] : ["Events", events];
      return new Response(
        `<!doctype html><html><body><aside id="page-list-all-events"><div class="widget-inside"><div id="filter-listed-items"><div class="list-filter current-item"><span>${filter}</span></div></div>${items}</div></aside></body></html>`,
        { headers: { "content-type": "text/html; charset=UTF-8" } },
      );
    }) as unknown as typeof fetch;
    const r = await fetchDay("theglobe", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.the-globe.dk/events/?show=80", "https://www.the-globe.dk/events/?show=82"]);
    expect(r.items).toMatchObject([{ id: `theglobe:${DATE}-1915-planted-quiz`, title: "PLANTED QUIZ", time: "19:15", priceMin: 50, categories: ["Quiz"] }]);
  });
});
