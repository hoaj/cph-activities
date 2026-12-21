/** Taphouse, the beer bar on Lavendelstræde, from its own events page, taphouse.dk/events. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
// The page gives a card's day without a year, which the command reads near today: the planted day is in 20 days.
const TODAY = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const day = (n: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const DATE = day(20);
const stateRoot = mkdtempSync(join(tmpdir(), "collect-taphouse-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `9001-${DATE}-2000`, title: "Quiz på Taphouse - Planted", date: DATE, time: "20:00", endTime: null, venue: "Taphouse", address: "Lavendelstræde 15, 1462 København K", area: "cph",
  priceDKK: 60, free: false, priceText: "60 kr. pr. deltager", soldOut: null, cancelled: false, url: "https://taphouse.dk/events#event-Planted1", ticketUrl: null,
  facebookUrl: "https://www.facebook.com/events/9001", description: "A planted quiz.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("taphouse", { events: [row(over)] }, DATE)[0]!;

describe("taphouse", () => {
  test("is a source", () => expect(SOURCES).toContain("taphouse"));

  test("the quiz, with its price per head, at the bar's address; only the asked day", () => {
    expect(itemsOf("taphouse", { events: [row(), row({ date: day(21) })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `taphouse:9001-${DATE}-2000`, source: "taphouse", kind: "event", title: "Quiz på Taphouse - Planted", date: DATE, time: "20:00", endTime: null, venue: "Taphouse",
        address: "Lavendelstræde 15, 1462 København K", priceText: "60 kr. pr. deltager", priceMin: 60, priceMax: 60, free: false, audience: [], categories: ["Quiz"], indoor: true,
        url: "https://taphouse.dk/events#event-Planted1", extra: { description: "A planted quiz.", onSale: null },
      }),
    ]);
  });

  test("the tasting links to its tickets, a takeover, free entry, sold out and cancelled", () => {
    expect(one({ title: "Blindsmagning på Taphouse - Planted", priceDKK: null, free: null, priceText: null, ticketUrl: "https://tickets.example/1" })).toMatchObject({
      categories: ["Ølsmagning"], priceMin: null, free: null, url: "https://tickets.example/1",
    });
    expect(one({ title: "Planted Brewing Tap Takeover", priceDKK: 0, free: true, priceText: "Gratis entré" })).toMatchObject({ categories: ["Tap takeover"], free: true, priceMin: 0 });
    expect(one({ title: "ØJ-DAG PÅ TAPHOUSE" })).toMatchObject({ categories: [] });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps its rows", async () => {
    const urls: string[] = [];
    const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
    const MONTHS = ["jan", "feb", "marts", "april", "maj", "juni", "juli", "aug", "sep", "okt", "nov", "dec"];
    const card = (id: string, date: string, title: string, time: string) => {
      const d = new Date(`${date}T12:00:00Z`);
      return `<div class="event-card" id="event-${id}"><div class="event_card-content-wrapper"><div class="event-description_wrapper"><div class="event-description_inner"><div><h5>${title}</h5><div class="text-size-small">Kl. ${time}</div></div><div class="event-description">Planted &amp; more.
💰 60 kr. pr. deltager</div></div></div><div class="eventButtons"><a href="https://www.facebook.com/events/${id.length}${d.getUTCDate()}">Facebook</a></div></div><div class="event-date_container"><h6>${WEEKDAYS[d.getUTCDay()]}</h6><h2>${d.getUTCDate()}<span>.</span></h2><h6>${MONTHS[d.getUTCMonth()]}</h6></div></div>`;
    };
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const body = `<div class="section_events"><div class="event_card-wrapper">${card("Planted1", DATE, "Quiz på Taphouse - Planted 🍺 - UDSOLGT", "20.00")}${card("Planted2", day(21), "Other", "16.00")}</div></div>`;
      return new Response(`<!DOCTYPE html><html lang="da"><body>${body}</body></html>`, { headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("taphouse", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://taphouse.dk/events"]);
    expect(r.items).toMatchObject([
      { title: "Quiz på Taphouse - Planted", time: "20:00", venue: "Taphouse", priceMin: 60, categories: ["Quiz"], url: "https://taphouse.dk/events#event-Planted1", extra: { description: "Planted & more. 💰 60 kr. pr. deltager", onSale: false } },
    ]);
    expect(r.items[0]!.id).toStartWith("taphouse:");
  });
});
