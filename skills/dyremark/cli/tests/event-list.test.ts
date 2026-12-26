import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { areaOf, toRows, type Entry } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => {
  home = tempHome();
});
afterEach(() => home.cleanup());

const FARM = { venue: "Børnenes Dyremark", address: "Wagnersvej 19", zip: "2450", city: "København SV" };

const entry = (o: Partial<Entry> = {}): Entry => ({
  id: 1,
  title: "Juletræssalg på Børnenes Dyremark",
  description: "<p>Vi gentager juletræssalg &amp; café.</p>",
  url: "https://boernenesdyremark.dk/event/juletraessalg-paa-boernenes-dyremark/",
  all_day: false,
  start_date: "2030-03-20 10:00:00",
  end_date: "2030-03-20 17:00:00",
  cost: "",
  hide_from_listings: false,
  venue: FARM,
  ...o,
});
const page = (events: Entry[], totalPages = 1) =>
  new Response(JSON.stringify({ events, total: events.length, total_pages: totalPages }), { headers: { "content-type": "application/json" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-03-01", to: "2030-03-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};

describe("rows", () => {
  test("a one-day entry is one row with its hours, place, price and text", () => {
    expect(toRows(entry({ cost: "50 kr." }), "2030-03-01", "2030-03-31")).toEqual([
      {
        id: "1@2030-03-20",
        title: "Juletræssalg på Børnenes Dyremark",
        date: "2030-03-20",
        time: "10:00",
        endTime: "17:00",
        firstDate: "2030-03-20",
        lastDate: "2030-03-20",
        venue: "Børnenes Dyremark",
        address: "Wagnersvej 19, 2450 København SV",
        area: "kbh",
        price: "50 kr.",
        cancelled: false,
        url: "https://boernenesdyremark.dk/event/juletraessalg-paa-boernenes-dyremark/",
        description: "Vi gentager juletræssalg & café.",
      },
    ]);
  });
  test("an entry over several days is a row per day inside the period, each with its own id", () => {
    const rows = toRows(entry({ start_date: "2030-03-18 10:00:00", end_date: "2030-03-25 17:00:00" }), "2030-03-20", "2030-03-22")!;
    expect(rows.map((r) => [r.id, r.date, r.time, r.endTime])).toEqual([
      ["1@2030-03-20", "2030-03-20", "10:00", "17:00"],
      ["1@2030-03-21", "2030-03-21", "10:00", "17:00"],
      ["1@2030-03-22", "2030-03-22", "10:00", "17:00"],
    ]);
    expect(rows[0]).toMatchObject({ firstDate: "2030-03-18", lastDate: "2030-03-25" });
  });
  test("one run past midnight is one row on its first day, not the same hours each day", () => {
    expect(toRows(entry({ start_date: "2030-03-24 22:00:00", end_date: "2030-03-25 01:00:00" }), "2030-03-01", "2030-03-31")!.map((r) => [r.date, r.time, r.endTime])).toEqual([
      ["2030-03-24", "22:00", "01:00"],
    ]);
    expect(toRows(entry({ start_date: "2030-03-24 22:00:00", end_date: "2030-03-25 01:00:00" }), "2030-03-25", "2030-03-25")).toEqual([]);
    const camp = toRows(entry({ start_date: "2030-03-22 16:00:00", end_date: "2030-03-24 12:00:00" }), "2030-03-01", "2030-03-31")!;
    expect(camp.map((r) => [r.date, r.time, r.endTime, r.lastDate])).toEqual([["2030-03-22", "16:00", null, "2030-03-24"]]);
  });
  test("one that ends at midnight is over the day before; all-day has no hours; no place is null; unreadable is null", () => {
    expect(toRows(entry({ start_date: "2030-03-20 18:00:00", end_date: "2030-03-21 00:00:00" }), "2030-03-01", "2030-03-31")!.map((r) => [r.date, r.endTime])).toEqual([
      ["2030-03-20", null],
    ]);
    expect(toRows(entry({ all_day: true, start_date: "2030-03-20 00:00:00", end_date: "2030-03-20 23:59:59" }), "2030-03-01", "2030-03-31")![0]).toMatchObject({
      time: null,
      endTime: null,
    });
    expect(toRows(entry({ venue: [] }), "2030-03-01", "2030-03-31")![0]).toMatchObject({ venue: null, address: null, area: "kbh" });
    expect(toRows(entry({ start_date: "soon" }), "2030-03-01", "2030-03-31")).toBeNull();
    expect(toRows(entry({ title: " " }), "2030-03-01", "2030-03-31")).toBeNull();
  });
  test("the postcode decides Copenhagen", () => {
    expect(areaOf("2450")).toBe("kbh");
    expect(areaOf("1620")).toBe("kbh");
    expect(areaOf("2650")).toBe("outside");
    expect(areaOf(null)).toBe("kbh");
  });
});

describe("event list", () => {
  test("asks for the events running in the period, from the day before to the day after, 50 at a time", async () => {
    const { calls } = await run(() => page([entry()]), { from: "2030-03-20", to: "2030-03-20" });
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(u.origin + u.pathname).toBe("https://boernenesdyremark.dk/wp-json/tribe/events/v1/events");
    expect(Object.fromEntries(u.searchParams)).toEqual({ ends_after: "2030-03-19", starts_before: "2030-03-21", per_page: "50", page: "1" });
  });
  test("leaves the waitlist sign-up evenings out, always", async () => {
    const data = [entry({ id: 1 }), entry({ id: 2, title: "Ventelisteopskrivning", start_date: "2030-03-02 17:00:00", end_date: "2030-03-02 18:00:00" })];
    const { out } = await run(() => page(data));
    expect(out.events.map((e: { title: string }) => e.title)).toEqual(["Juletræssalg på Børnenes Dyremark"]);
    expect(out).toMatchObject({ total: 1, complete: true });
    const all = await run(() => page(data), { from: "2030-03-01", to: "2030-03-31", includeCancelled: true });
    expect(all.out.events).toHaveLength(1);
  });
  test("follows the pages until the last one, and never past it", async () => {
    const { out, calls } = await run((req) => page([entry({ id: Number(new URL(req.url).searchParams.get("page")) })], 3));
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["1@2030-03-20", "2@2030-03-20", "3@2030-03-20"]);
    expect(out.complete).toBe(true);
  });
  test("an empty period is complete with no rows", async () => {
    const { out, calls } = await run(() => new Response(JSON.stringify({ events: [], total: 0, total_pages: 0 }), { headers: { "content-type": "application/json" } }));
    expect(calls).toHaveLength(1);
    expect(out).toMatchObject({ total: 0, complete: true, events: [] });
  });
  test("keeps the period's days, leaves hidden events out and cancelled ones unless asked, and sorts by start", async () => {
    const data = [
      entry({ id: 1, start_date: "2030-03-25 10:00:00", end_date: "2030-03-25 17:00:00" }),
      entry({ id: 2, title: "Aflyst: Fastelavn" }),
      entry({ id: 3, start_date: "2030-04-01 10:00:00", end_date: "2030-04-01 17:00:00" }),
      entry({ id: 4, start_date: "2030-03-02 09:30:00", end_date: "2030-03-02 12:00:00" }),
      entry({ id: 5, hide_from_listings: true }),
    ];
    const { out } = await run(() => page(data));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["4@2030-03-02", "1@2030-03-25"]);
    const all = await run(() => page(data), { from: "2030-03-01", to: "2030-03-31", includeCancelled: true });
    expect(all.out.events).toHaveLength(3);
  });
  test("is not complete when the paging is cut off, an event cannot be read, or there are more rows than --limit", async () => {
    const endless = await run((req) => page([entry({ id: Number(new URL(req.url).searchParams.get("page")) })], 999));
    expect(endless.out.complete).toBe(false);
    expect(endless.calls).toHaveLength(20);
    const unreadable = await run(() => page([entry(), entry({ id: 2, start_date: "never" })]));
    expect(unreadable.out).toMatchObject({ complete: false, unreadable: 1 });
    expect(unreadable.out.events).toHaveLength(1);
    const many = await run(() => page([entry({ start_date: "2030-03-20 10:00:00", end_date: "2030-03-21 17:00:00" })]), { from: "2030-03-01", to: "2030-03-31", limit: 1 });
    expect(many.out).toMatchObject({ total: 2, complete: false });
    expect(many.out.events).toHaveLength(1);
  });
  test("the output fits the command's own output schema", async () => {
    const { out } = await run(() => page([entry(), entry({ id: 2, venue: [], description: null, cost: null, title: "Fastelavn" })]));
    expect(out.events).toHaveLength(2);
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });
});
