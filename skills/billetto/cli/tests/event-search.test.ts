import { describe, expect, test } from "bun:test";
import search from "../src/commands/event-search";
import searchEvents from "../src/operations/searchEvents";

// Values are planted.
const unix = (iso: string) => Date.parse(iso) / 1000;
const hit = (over: Record<string, unknown> = {}) => ({
  id: 1, kind: "regular", local_dates: [20261205], event_availability: "high", name: "Planted", short_description: "Planted sho", description: "The whole planted text.",
  url: "https://billetto.test/1", starts_at: "05 dec 2026 kl. 19:00", start_time: unix("2026-12-05T19:00:00+01:00"), end_time: unix("2026-12-05T21:00:00+01:00"),
  venue_name: "Huset", location: "Huset, København", city: "København", postal_code: 1456, _geoloc: { lat: 55.68, lng: 12.57 }, price: 100, price_range: "100 DKK", on_sale: true, ...over,
});
const run = async (hits: unknown[], args: Record<string, unknown> = {}) => {
  const answer = { nbHits: hits.length, page: 0, nbPages: 1, hits };
  const parsed = search.args.parse({ from: "2026-12-05", to: "2026-12-05", ...args });
  return (await search.run(parsed as never, { call: async () => answer, note: () => {} } as never)) as { total: number; events: Record<string, unknown>[] };
};

describe("event search", () => {
  test("gives the point, sold out and days; the whole text only when asked", async () => {
    const { events } = await run([hit()]);
    expect(events).toMatchObject([{ point: { lat: 55.68, lng: 12.57 }, soldOut: false, days: ["2026-12-05"], timeMayDiffer: false, ongoing: false, description: "Planted sho" }]);
    expect(events[0]).not.toHaveProperty("text");
    expect((await run([hit()], { fullText: true })).events[0]!.text).toBe("The whole planted text.");
  });
  test("an organizer's address is not in the text", async () => {
    const { events } = await run([hit({ description: "Skriv til planted.person+x@example.co.uk eller ring." })], { fullText: true });
    expect(events[0]!.text).toBe("Skriv til [e-mail] eller ring.");
    const two = await run([hit({ description: "søren@example.dk og info@blågården.example" })], { fullText: true });
    expect(two.events[0]!.text).toBe("[e-mail] og [e-mail]");
  });
  test("sold out by availability, or by not being on sale", async () => {
    expect((await run([hit({ event_availability: "sold_out" })])).events[0]!.soldOut).toBe(true);
    expect((await run([hit({ event_availability: null, on_sale: false })])).events[0]!.soldOut).toBe(true);
  });
  test("a series is left out on a day it does not list, and is the day's own on one it does", async () => {
    const series = hit({ kind: "scheduled", local_dates: [20261203, 20261210], start_time: unix("2026-10-01T19:00:00+02:00"), end_time: unix("2026-12-10T21:00:00+01:00") });
    expect((await run([series])).total).toBe(0);
    expect((await run([series], { from: "2026-12-10", to: "2026-12-10" })).events).toMatchObject([{ startsAt: "2026-12-10T19:00", ongoing: false, timeMayDiffer: true }]);
  });
  test("what began before the search and has no days is ongoing", async () => {
    expect((await run([hit({ local_dates: [20261001, 20261231], start_time: unix("2026-10-01T10:00:00+02:00"), end_time: unix("2026-12-31T17:00:00+01:00") })])).events).toMatchObject([{ ongoing: true, days: null }]);
  });
  test("--city: searched around its centre, and its postcodes decide", async () => {
    const hits = [hit({ postal_code: 5700 }), hit({ id: 2, postal_code: 5900 }), hit({ id: 3, venue_name: "Planted Two", postal_code: null })].map((h) => ({ ...h, _geoloc: { lat: 55.06, lng: 10.61 } }));
    const asked: any[] = [];
    const ask = async (city?: string) => (await search.run(search.args.parse({ from: "2026-12-05", to: "2026-12-05", ...(city && { city }) }) as never, { call: async (_: unknown, v: unknown) => (asked.push(v), { nbHits: 3, page: 0, nbPages: 1, hits }), note: () => {} } as never)) as any;
    expect((await ask("svendborg")).events.map((e: any) => [e.postcode, e.area]).sort()).toEqual([["5700", "svendborg"], [null, "unknown"]].sort());
    expect((await ask()).total).toBe(0);
    expect(asked.map((a) => [a.aroundLatLng, a.aroundRadius])).toEqual([["55.0598,10.6073", 20000], ["55.6761,12.5683", 10000]]);
    expect(search.args.safeParse({ city: "svenborg" }).success).toBe(false);
  });
  test("the placeholder is no point, so the postcode decides the area", async () => {
    const placeholder = { _geoloc: { lat: 55.6761, lng: 12.5683 } };
    expect((await run([hit({ ...placeholder, postal_code: 4600 })])).total).toBe(0);
    expect((await run([hit({ ...placeholder, postal_code: 1456 })])).events).toMatchObject([{ point: null, area: "kbh" }]);
  });
});

describe("the Contract", () => {
  const ok = (over: Record<string, unknown>) => searchEvents.response!.safeParse({ nbHits: 1, page: 0, nbPages: 1, hits: [hit(over)] }).success;
  test("takes what Billetto answers, and a date far ahead", () => {
    expect([ok({}), ok({ event_availability: null }), ok({ local_dates: [30000101] }), ok({ local_dates: [] })]).toEqual([true, true, true, true]);
  });
  test("a renamed kind or availability, or no dates, is Drift and not a wrong answer", () => {
    expect([ok({ kind: "recurring" }), ok({ event_availability: "soldout" }), ok({ local_dates: undefined }), ok({ kind: undefined })]).toEqual([false, false, false, false]);
  });
});
