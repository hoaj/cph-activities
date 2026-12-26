/** Børnenes Dyremark: its open days from The Events Calendar's public REST API on boernenesdyremark.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-07";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-dyremark-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: `3411@${DATE}`, title: "Planted Juletræssalg", date: DATE, time: "10:00", endTime: "17:00", firstDate: "2030-11-28", lastDate: "2030-12-21",
  venue: "Børnenes Dyremark", address: "Wagnersvej 19, 2450 København SV", area: "kbh", price: null, cancelled: false,
  url: "https://boernenesdyremark.dk/event/planted/", description: "Planted text about the sale.", ...over,
});

describe("dyremark", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("dyremark");
  });

  test("a day of an event with its hours, place, page and text, outdoors", () => {
    expect(itemsOf("dyremark", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `dyremark:3411@${DATE}`, source: "dyremark", kind: "event", title: "Planted Juletræssalg", date: DATE, time: "10:00", endTime: "17:00",
        venue: "Børnenes Dyremark", address: "Wagnersvej 19, 2450 København SV", area: "kbh", priceText: null, priceMin: null, priceMax: null,
        indoor: false, url: "https://boernenesdyremark.dk/event/planted/", extra: { description: "Planted text about the sale." },
      }),
    ]);
  });

  test("a price is read, cancelled says so; only the asked day", () => {
    expect(itemsOf("dyremark", { events: [row({ price: "50 kr." })] }, DATE)[0]).toMatchObject({ priceText: "50 kr.", priceMin: 50, priceMax: 50 });
    expect(itemsOf("dyremark", { events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("dyremark", { events: [row()] }, "2030-12-08")).toEqual([]);
  });

  test("fetchDay runs the real command against the calendar's API: a day of a long event, never the waitlist sign-up", async () => {
    const urls: string[] = [];
    const farm = { venue: "Børnenes Dyremark", address: "Wagnersvej 19", zip: "2450", city: "København SV" };
    const entries = [
      {
        id: 3411, title: "Planted Juletræssalg", url: "https://boernenesdyremark.dk/event/planted/", all_day: false, start_date: "2030-11-28 10:00:00",
        end_date: "2030-12-21 17:00:00", cost: "", hide_from_listings: false, venue: farm, description: "<p>Planted text about the sale.</p>",
      },
      {
        id: 3550, title: "Ventelisteopskrivning", url: "https://boernenesdyremark.dk/event/planted-venteliste/", all_day: false, start_date: `${DATE} 17:00:00`,
        end_date: `${DATE} 18:00:00`, cost: "", hide_from_listings: false, venue: farm, description: "<p>Planted.</p>",
      },
    ];
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return new Response(JSON.stringify({ events: entries, total: 2, total_pages: 1 }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("dyremark", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/wp-json/tribe/events/v1/events"]);
    expect(Object.fromEntries(new URL(urls[0]!).searchParams)).toMatchObject({ ends_after: "2030-12-06", starts_before: "2030-12-08" });
    expect(r.items).toMatchObject([
      { id: `dyremark:3411@${DATE}`, source: "dyremark", title: "Planted Juletræssalg", date: DATE, time: "10:00", endTime: "17:00", venue: "Børnenes Dyremark", indoor: false },
    ]);
  });
});
