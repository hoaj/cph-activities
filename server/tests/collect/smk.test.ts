/** SMK, Statens Museum for Kunst, from the feed of its own calendar on smk.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-smk-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `70001-${DATE}-1530`, title: "Gratis omvisning: Planted", date: DATE, time: "15:30", endTime: "15:45", venue: "Statens Museum for Kunst", address: "Sølvgade 48-50, 1307 København K", area: "cph",
  priceDKK: null, free: null, priceText: "Gratis med entrébillet eller SMK Årskort", soldOut: null, cancelled: false, url: "https://www.smk.dk/event/planted/", ticketUrl: null,
  description: "Et værk på 15 minutter", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("smk", { events: [row(over)] }, DATE)[0]!;

describe("smk", () => {
  test("is a source", () => expect(SOURCES).toContain("smk"));

  test("a tour, not free since the entrance is paid; only the asked day", () => {
    expect(itemsOf("smk", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `smk:70001-${DATE}-1530`, source: "smk", kind: "event", title: "Gratis omvisning: Planted", date: DATE, time: "15:30", endTime: "15:45", venue: "Statens Museum for Kunst",
        address: "Sølvgade 48-50, 1307 København K", priceText: "Gratis med entrébillet eller SMK Årskort", priceMin: null, priceMax: null, free: null, audience: [], categories: ["Omvisning"], indoor: true,
        url: "https://www.smk.dk/event/planted/", extra: { description: "Et værk på 15 minutter", onSale: null },
      }),
    ]);
  });

  test("the workshop, a family tour, an open evening, a ticketed tour that is sold out, a cancelled one", () => {
    expect(one({ title: "Nytår i Værkstedet", description: "Vi klipper!" })).toMatchObject({ categories: ["Åbent værksted"], audience: [] });
    expect(one({ title: "Familietur: Planted", description: null })).toMatchObject({ categories: ["Omvisning"], audience: ["børn"] });
    // what a tour is about does not make it a workshop, or one for children
    expect(one({ title: "Omvisning: Børn i kunstnerens værksted", description: "Den hellige familie" })).toMatchObject({ categories: ["Omvisning"], audience: [] });
    expect(one({ title: "SMK Fridays", description: null, priceDKK: 0, free: true })).toMatchObject({ categories: [], free: true, priceMin: 0 });
    expect(one({ priceDKK: 75, free: false, soldOut: true })).toMatchObject({ priceMin: 75, free: false, extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the feed and maps its rows", async () => {
    const urls: string[] = [];
    const showing = (startDate: string, timeOfDay: string) => ({
      id: 70001, title: "Planted omvisning", description: "A &amp; B", url: "https://www.smk.dk/event/planted/", priceText: "75 kr. plus entré eller SMK Årskort",
      location: { name: "Statens Museum for Kunst", address1: "Sølvgade 48-50", zip: "1307", city: "København K" }, schedule: { startDate, endDate: startDate, timeOfDay },
    });
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return Response.json([showing("20.12.2030", "15:30-16:30"), showing("21.12.2030", "15:30-16:30")]);
    }) as unknown as typeof fetch;
    const r = await fetchDay("smk", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.smk.dk/wp-json/smk/v1/calendar_brugbyen"]);
    expect(r.items).toMatchObject([{ id: `smk:70001-${DATE}-1530`, title: "Planted omvisning", time: "15:30", endTime: "16:30", priceMin: 75, extra: { description: "A & B" } }]);
  });
});
