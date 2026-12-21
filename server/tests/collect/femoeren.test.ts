/** Musikforeningen 5-øren: its concerts from The Events Calendar's public REST API on 5oeren.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-04-07";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-femoeren-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "9879", title: "Planted Band (US)", date: DATE, time: "20:00", venue: "Kulturhuset Islands Brygge", address: null, area: "cph",
  price: "Ståpladser 305,- DKK + gebyr i forsalg 320,- DKK i døren", soldOut: false, cancelled: false, url: "https://5oeren.dk/event/planted-band/",
  ticketUrl: "https://www.ticketmaster.dk/event/1", description: "Musikforeningen 5-øren præsenterer: PLANTED BAND", ...over,
});

describe("femoeren", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("femoeren");
  });

  test("a concert with its time, place, price range, text and page, indoors", () => {
    expect(itemsOf("femoeren", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "femoeren:9879", source: "femoeren", kind: "event", title: "Planted Band (US)", date: DATE, time: "20:00", endTime: null,
        venue: "Kulturhuset Islands Brygge", address: null, area: "cph", priceText: "Ståpladser 305,- DKK + gebyr i forsalg 320,- DKK i døren", priceMin: 305, priceMax: 320,
        categories: ["Koncert"], indoor: true, url: "https://5oeren.dk/event/planted-band/",
        extra: { description: "Musikforeningen 5-øren præsenterer: PLANTED BAND", onSale: null },
      }),
    ]);
  });

  test("sold out is off sale, cancelled says so, outside Copenhagen stays outside; only the asked day", () => {
    expect(itemsOf("femoeren", { events: [row({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(itemsOf("femoeren", { events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("femoeren", { events: [row({ area: "outside", venue: "Aulaen, Skottegårdsskolen", address: "Saltværksvej 65, 2770 Kastrup" })] }, DATE)[0]!.area).toBe("outside");
    expect(itemsOf("femoeren", { events: [row({ price: null })] }, DATE)[0]).toMatchObject({ priceText: null, priceMin: null, priceMax: null });
    expect(itemsOf("femoeren", { events: [row()] }, "2030-04-08")).toEqual([]);
  });

  test("fetchDay runs the real command against the calendar's API and maps its rows", async () => {
    const urls: string[] = [];
    const entry = {
      id: 9879, title: "Planted Band (US)", url: "https://5oeren.dk/event/planted-band/", all_day: false, start_date: `${DATE} 20:00:00`, end_date: `${DATE} 20:00:00`,
      hide_from_listings: false, venue: { venue: "Kulturhuset Islands Brygge", address: null, zip: null, city: null },
      description: '<p>Ståpladser<br />\n305,- DKK i forsalg<br />\n<a href="https://www.ticketmaster.dk/event/1">Køb billetter her (via Ticketmaster)</a></p>\n<p>A planted concert.</p>',
    };
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return new Response(JSON.stringify({ events: [entry], total: 1, total_pages: 1 }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("femoeren", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/wp-json/tribe/events/v1/events"]);
    expect(Object.fromEntries(new URL(urls[0]!).searchParams)).toMatchObject({ start_date: DATE, end_date: "2030-04-08" });
    expect(r.items).toMatchObject([
      { id: "femoeren:9879", source: "femoeren", title: "Planted Band (US)", time: "20:00", venue: "Kulturhuset Islands Brygge", priceMin: 305, priceMax: 305, indoor: true, extra: { description: "A planted concert.", onSale: null } },
    ]);
  });

  test("fetchDay passes on how many rows the answer could not read, for the collector (#319)", async () => {
    const untitled = { id: 1, title: "", url: "https://5oeren.dk/event/x/", all_day: false, start_date: `${DATE} 20:00:00`, end_date: `${DATE} 20:00:00`, hide_from_listings: false, venue: null, description: "" };
    const fake = (async () => new Response(JSON.stringify({ events: [untitled, { ...untitled, id: 2 }], total: 2, total_pages: 1 }), { headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    const r = await fetchDay("femoeren", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect([r.items.length, r.complete, r.unreadable]).toEqual([0, false, 2]);
  });
});
