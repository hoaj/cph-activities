/** Nordatlantens Brygge, from its calendar and its events' own pages on nordatlantens.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-nordatlantens-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `planted-${DATE}-1930`, title: "PLANTED I NORDORD", category: "Arrangement", date: DATE, time: "19:30", endTime: "20:45", firstDate: DATE, lastDate: DATE, venue: "Nordatlantens Brygge",
  address: "Strandgade 91, 1401 København K", area: "kbh", priceDKK: 80, free: false, priceText: "60 / 80 kr", soldOut: null, cancelled: false,
  url: "https://www.nordatlantens.dk/arrangement/planted", ticketUrl: "https://billetto.dk/e/planted-billetter-1", description: "Oplev to forfattere i samtale\nBogen er en roman om en koncert og en film.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("nordatlantens", { events: [row(over)] }, DATE)[0]!;

describe("nordatlantens", () => {
  test("is a source", () => expect(SOURCES).toContain("nordatlantens"));

  test("an author evening at the price anyone pays; only the asked day", () => {
    expect(itemsOf("nordatlantens", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `nordatlantens:planted-${DATE}-1930`, source: "nordatlantens", kind: "event", title: "PLANTED I NORDORD", date: DATE, time: "19:30", endTime: "20:45", venue: "Nordatlantens Brygge",
        address: "Strandgade 91, 1401 København K", priceText: "60 / 80 kr", priceMin: 80, priceMax: 80, free: false, audience: [], categories: ["Foredrag"], indoor: true,
        url: "https://www.nordatlantens.dk/arrangement/planted", extra: { description: "Oplev to forfattere i samtale Bogen er en roman om en koncert og en film.", onSale: null },
      }),
    ]);
  });

  test("a concert, a workshop, a film festival, light on the front of the house, one elsewhere, sold out and cancelled", () => {
    expect(one({ title: "ONSDAGSKONCERT", description: "Musik for fløjte", priceDKK: 0, free: true })).toMatchObject({ categories: ["Koncert"], free: true, priceMin: 0 });
    expect(one({ title: "DOBBELTSTRIK — WORKSHOP", description: null })).toMatchObject({ categories: ["Workshop"] });
    expect(one({ title: "PLANTEDE FILMDAGE", category: "Festival", time: null, endTime: null, description: "Film fra nord" })).toMatchObject({ categories: ["Festival", "Film"], time: null });
    expect(one({ title: "PLANTET LYS", category: "Festival", description: "En kunstner belyser pakhusets gavl" })).toMatchObject({ categories: ["Festival"], indoor: false });
    expect(one({ venue: "Planted Kirke", address: null })).toMatchObject({ venue: "Planted Kirke", address: null, indoor: null });
    expect(one({ description: "Eventyr for børn" })).toMatchObject({ audience: ["børn"] });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and the event's page and maps its rows", async () => {
    const urls: string[] = [];
    const item = (slug: string, day: string) =>
      `<div class="arrangement--item"><a href="/arrangement/${slug}" class="kalender-item"><div data-cat="" class="infotekst">Arrangement</div><div class="headline-stor-underrubrik">PLANTED AFTEN</div>
      <div class="div-block-61">A &amp; B</div><div class="date-wrapper"><div data-date="${day}" class="cms-date"></div></div><div class="hour-wrapper"><div data-date="${day} 19:30" class="cms-hour"></div><div data-date="${day} 21:00" class="cms-hour"></div></div></a></div>`;
    const calendar = `<div class="main--wrapper"><div class="w-dyn-items">${item("planted", "december 20, 2030")}${item("other", "december 21, 2030")}</div></div>`;
    const page = `<div class="main-section-arrangementer"><h1>PLANTED AFTEN</h1><div class="div-block-28"><div class="div-block-27"><div class="br-dtekst-lille-br-dtekst">Pris</div><div class="br-dtekst-stor-br-dtekst">60 / 80 kr</div></div></div></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return new Response(`<!doctype html><html><body>${url.endsWith("/kalender") ? calendar : page}</body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("nordatlantens", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.nordatlantens.dk/kalender", "https://www.nordatlantens.dk/arrangement/planted"]);
    expect(r.items).toMatchObject([{ id: `nordatlantens:planted-${DATE}-1930`, title: "PLANTED AFTEN", time: "19:30", endTime: "21:00", priceMin: 80, extra: { description: "A & B" } }]);
  });
});
