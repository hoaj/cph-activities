/** K.B. Hallen on Frederiksberg, from the calendar on kbhallen.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kbhallen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `planted-band_${DATE}`, title: "Planted Band", subtitle: "Support: Planted Too", date: DATE, time: "20:00", doorsTime: "18:30", endTime: null, venue: "K.B. Hallen",
  address: "Peter Bangs Vej 147, 2000 Frederiksberg", area: "cph", priceDKK: null, free: null, priceText: null, status: null, soldOut: null, cancelled: false,
  url: `https://kbhallen.dk/event/planted-band_${DATE}/`, ticketUrl: null, description: "En planted koncert.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("kbhallen", { events: [row(over)] }, DATE)[0]!;

describe("kbhallen", () => {
  test("is a source", () => expect(SOURCES).toContain("kbhallen"));

  test("a concert, with the line under its title in its text; only the asked day", () => {
    expect(itemsOf("kbhallen", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `kbhallen:planted-band_${DATE}`, source: "kbhallen", kind: "event", title: "Planted Band", date: DATE, time: "20:00", venue: "K.B. Hallen",
        address: "Peter Bangs Vej 147, 2000 Frederiksberg", priceText: null, priceMin: null, priceMax: null, free: null, audience: [], categories: ["Koncert"], indoor: true,
        url: `https://kbhallen.dk/event/planted-band_${DATE}/`, extra: { description: "Support: Planted Too En planted koncert.", onSale: null },
      }),
    ]);
  });

  test("sport, a show the text does not name, sold out and cancelled", () => {
    expect(one({ title: "Planted Cup", subtitle: "The Future of MMA", description: null })).toMatchObject({ categories: ["Sport"], extra: { description: "The Future of MMA" } });
    expect(one({ title: "The Planted Darts Showdown", subtitle: null, description: "Koncert i pausen" })).toMatchObject({ categories: ["Sport"] });
    // a band's text may name a sport
    expect(one({ description: "Koncert med en rapper, der spillede basketball" })).toMatchObject({ categories: ["Koncert"] });
    // a hall's name is not a concert
    expect(one({ title: "Planted Comedian", subtitle: null, description: "Sidst i DR Koncerthuset" })).toMatchObject({ categories: [] });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and maps its rows", async () => {
    const urls: string[] = [];
    const events = [{ slug: `planted_${DATE}`, title: "Planted", status: "Venteliste", day: DATE }, { slug: "other_2030-12-21", title: "Other", status: "", day: "2030-12-21" }];
    const shown = events.map((e) => `<div class="row lzy-row"><div class="thumb"><a href="/event/${e.slug}/" class="list-thumb">${e.status && `<div class="btn status-btn">${e.status}</div>`}</a></div><div class="info"><a href="/event/${e.slug}/"><span class="h3">${e.title}</span><span class="hidden-xs">&nbsp;</span></a></div></div>`);
    const details = events.map((e) => ({ "@type": "Event", name: e.title, description: "A &amp; B", startDate: `${e.day}T20:00:00`, doorTime: `${e.day}T18:30:00`, endDate: e.day, url: `https://kbhallen.dk/event/${e.slug}/` }));
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!doctype html><html><body><section id="calendar">${shown.join("")}</section><script type="application/ld+json">${JSON.stringify(details)}</script></body></html>`, {
        headers: { "content-type": "text/html; charset=UTF-8" },
      });
    }) as unknown as typeof fetch;
    const r = await fetchDay("kbhallen", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://kbhallen.dk/kalender/"]);
    expect(r.items).toMatchObject([{ id: `kbhallen:planted_${DATE}`, title: "Planted", time: "20:00", extra: { description: "A & B", onSale: false } }]);
  });
});
