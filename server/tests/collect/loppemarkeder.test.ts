/** Loppemarkeder.dk: flea and Christmas markets from the national calendar, kept to Copenhagen. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2026-12-06";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-loppemarkeder-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const market = (over: Record<string, unknown> = {}) => ({
  id: "7-2026-12-06", title: "Planted Loppemarked", date: DATE, time: "10:00", endTime: "16:00", endDate: DATE, venue: "Planted Hal, Plantedvej 1, 2100 Kbh Ø",
  address: "Planted Hal, Plantedvej 1, 2100 Kbh Ø", area: "cph", categories: ["Storkøbenhavn"], price: null, cancelled: false,
  url: "https://loppemarkeder.dk/loppemarked/planted/", website: "https://www.facebook.com/events/planted/", description: "Planted stalls.", ...over,
});

describe("loppemarkeder", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("loppemarkeder");
  });

  test("a flea market with its hours, place, the organiser's page and its own", () => {
    const [it] = itemsOf("loppemarkeder", { events: [market()] }, DATE);
    expect(it).toMatchObject({
      id: "loppemarkeder:7-2026-12-06", source: "loppemarkeder", kind: "event", title: "Planted Loppemarked", date: DATE, time: "10:00", endTime: "16:00",
      venue: "Planted Hal", address: "Planted Hal, Plantedvej 1, 2100 Kbh Ø", priceText: null, priceMin: null, free: null, categories: ["Loppemarked"], indoor: null,
      url: "https://loppemarkeder.dk/loppemarked/planted/", extra: { description: "Planted stalls.", home: "https://www.facebook.com/events/planted/" },
    });
  });

  test("the site's Julemarked is a Christmas market; cancelled says so; no organiser's page is null", () => {
    expect(itemsOf("loppemarkeder", { events: [market({ categories: ["Julemarked", "Storkøbenhavn"] })] }, DATE)[0]!.categories).toEqual(["Julemarked"]);
    expect(itemsOf("loppemarkeder", { events: [market({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("loppemarkeder", { events: [market({ website: null })] }, DATE)[0]!.extra.home).toBeNull();
  });

  test("a place that is only a street keeps it as both", () => {
    expect(itemsOf("loppemarkeder", { events: [market({ venue: "Vanløse Torv", address: "Vanløse Torv" })] }, DATE)[0]).toMatchObject({ venue: "Vanløse Torv", address: "Vanløse Torv" });
  });

  test("only the asked day", () => {
    expect(itemsOf("loppemarkeder", { events: [market()] }, "2026-12-07")).toEqual([]);
  });

  test("fetchDay runs the real command on the calendar's API and maps the asked day of a market over two days", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const events = [
        {
          id: 7, title: "Planted Loppemarked &#8211; vinter", description: "<p>Planted.</p>", url: "https://loppemarkeder.dk/loppemarked/planted/", all_day: false,
          start_date: "2026-12-05 10:00:00", end_date: "2026-12-06 15:00:00", cost: "", website: "", hide_from_listings: false,
          categories: [{ name: "Storkøbenhavn" }], venue: { venue: "Plantedvej 1, 2100 Kbh Ø", address: "Plantedvej 1, 2100 Kbh Ø" },
        },
        {
          id: 8, title: "Planted marked i Bagsværd", url: "https://loppemarkeder.dk/loppemarked/bagsvaerd/", all_day: false,
          start_date: "2026-12-06 10:00:00", end_date: "2026-12-06 14:00:00", categories: [{ name: "Storkøbenhavn" }],
          venue: { venue: "Plantedvej 2, 2880 Bagsværd", address: "Plantedvej 2, 2880 Bagsværd" },
        },
      ];
      return new Response(JSON.stringify({ events, total: 2, total_pages: 1 }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("loppemarkeder", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(new URL(urls[0]!).pathname).toBe("/wp-json/tribe/events/v1/events");
    expect(r.items).toMatchObject([{ id: "loppemarkeder:7-2026-12-06", source: "loppemarkeder", title: "Planted Loppemarked – vinter", time: "10:00", endTime: "15:00", venue: "Plantedvej 1" }]);
  });
});
