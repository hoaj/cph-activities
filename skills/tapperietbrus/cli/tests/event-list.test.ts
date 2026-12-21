import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { isCphPostcode, plain, priceOf, statusOf, toRows, type Entry } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const BRUS = { venue: "BRUS", address: "Guldbergsgade 29F", zip: "2200", city: "Copenhagen" };
// An event in the calendar, as captured: a DJ night from 22:00 to 02:00 the next morning.
const entry = (o: Partial<Entry> = {}): Entry => ({
  id: 9001,
  title: "Planted DJ",
  description: "<p>Planted DJ plays &amp; spins</p>",
  url: "https://tapperietbrus.dk/event/planted-dj/",
  all_day: false,
  start_date: "2030-12-20 22:00:00",
  end_date: "2030-12-21 02:00:00",
  cost: "",
  website: "",
  hide_from_listings: false,
  categories: [{ name: "DJ Lineup" }],
  venue: BRUS,
  ...o,
});
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=UTF-8" } });
const page = (events: Entry[], totalPages = 1) => json({ events, total: events.length, total_pages: totalPages });
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = PERIOD) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof Failure) return e;
    throw e;
  }
  throw new Error("expected a Failure");
};
const ids = (out: any) => out.events.map((e: any) => e.id);

describe("event list", () => {
  test("reads a DJ night into one row on its evening, with one request that says what it is", async () => {
    const { out, calls } = await run(() => page([entry()]));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(u.origin + u.pathname).toBe("https://tapperietbrus.dk/wp-json/tribe/events/v1/events");
    expect(Object.fromEntries(u.searchParams)).toEqual({ ends_after: "2030-11-30", starts_before: "2031-01-01", per_page: "50", page: "1" });
    expect(calls[0]!.headers["user-agent"]).toBe("cph-activities (+https://github.com/hoaj/cph-activities)");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "9001-2030-12-20",
        title: "Planted DJ",
        date: "2030-12-20",
        time: "22:00",
        endTime: "02:00",
        venue: "Tapperiet BRUS",
        address: "Guldbergsgade 29F, 2200 København N",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: null,
        soldOut: null,
        cancelled: false,
        category: "DJ Lineup",
        url: "https://tapperietbrus.dk/event/planted-dj/",
        ticketUrl: null,
        description: "Planted DJ plays & spins",
      },
    ]);
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });

  test("two showings are two rows, soonest first; a beer day is all day; only the period's", async () => {
    const body = [
      entry({ id: 2, title: "Late tasting", start_date: "2030-12-22 20:00:00", end_date: "2030-12-22 22:00:00" }),
      entry({ id: 1, title: "Early tasting", start_date: "2030-12-22 16:00:00", end_date: "2030-12-22 18:00:00" }),
      entry({ id: 3, title: "Planted Porter Day", all_day: true, start_date: "2030-12-23 00:00:00", end_date: "2030-12-23 23:59:59", venue: [], categories: [{ name: "Special Events" }] }),
      entry({ id: 4, start_date: "2031-01-02 22:00:00", end_date: "2031-01-03 02:00:00" }),
    ];
    const { out } = await run(() => page(body));
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([["1-2030-12-22", "16:00", "18:00"], ["2-2030-12-22", "20:00", "22:00"], ["3-2030-12-23", null, null]]);
    expect(out.events[2]).toMatchObject({ venue: "Tapperiet BRUS", address: "Guldbergsgade 29F, 2200 København N", category: "Special Events" });
  });

  test("a street party over four days is a row per day with its hours, cut to the period", async () => {
    const party = entry({ id: 5, title: "Street Party", start_date: "2030-12-29 12:00:00", end_date: "2031-01-01 23:00:00", cost: "Free" });
    const { out } = await run(() => page([party]));
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([["5-2030-12-29", "12:00", "23:00"], ["5-2030-12-30", "12:00", "23:00"], ["5-2030-12-31", "12:00", "23:00"]]);
    expect(out.events[0]).toMatchObject({ priceDKK: 0, free: true, priceText: "Free" });
  });

  test("sold out and cancelled from the title; cancelled only with --include-cancelled; a price and a ticket link", async () => {
    const body = [
      entry({ id: 1, title: "SOLD OUT: Beer dinner", cost: "395 DKK", website: "https://tickets.example/1" }),
      entry({ id: 2, title: "Quiz &#8211; AFLYST", start_date: "2030-12-21 19:00:00", end_date: "2030-12-21 21:00:00" }),
    ];
    const { out } = await run(() => page(body));
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Beer dinner", soldOut: true, priceDKK: 395, free: false, ticketUrl: "https://tickets.example/1" });
    expect((await run(() => page(body), { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ title: "Quiz", cancelled: true });
  });

  test("leaves out a closing notice, the weeks-long Christmas menu, a members' session and a place outside the kommuner", async () => {
    const body = [
      entry({ id: 1 }),
      entry({ id: 2, title: "CLOSED FOR A PRIVATE EVENT", start_date: "2030-12-04 14:00:00", end_date: "2030-12-05 02:00:00" }),
      entry({ id: 3, title: "Christmas at Brus", description: "<p>A Christmas menu</p>", start_date: "2030-11-17 17:00:00", end_date: "2030-12-23 20:00:00", categories: [] }),
      entry({ id: 4, title: "Tap takeover", description: "<p>Members only: the To Øl club</p>" }),
      entry({ id: 5, title: "Beer at the airport", venue: { venue: "Lufthavnen", address: "Lufthavnsboulevarden 6", zip: "2770", city: "Kastrup" } }),
      entry({ id: 6, title: "Member discount night", description: "<p>10% rabat for medlemmer</p>" }),
      // said past the 500 characters the row keeps
      entry({ id: 8, title: "Club tasting", description: `<p>${"Planted beer. ".repeat(50)}Members only.</p>` }),
      entry({ id: 7, title: "Pop-up", venue: { venue: "Planted Hall", address: "Plantedvej 1", zip: "2300", city: "København S" } }),
    ];
    const { out } = await run(() => page(body));
    // same start, so by title: Member discount night, Planted DJ, Pop-up
    expect(ids(out)).toEqual(["6-2030-12-20", "1-2030-12-20", "7-2030-12-20"]);
    expect(out.events.find((e: any) => e.id === "7-2030-12-20")).toMatchObject({ venue: "Planted Hall", address: "Plantedvej 1, 2300 København S" });
    expect(out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("--query searches the title and the text", async () => {
    const body = [entry({ id: 1, title: "A", description: "<p>Baltic porters to sample</p>" }), entry({ id: 2, title: "B", description: null })];
    expect(ids((await run(() => page(body), { ...PERIOD, query: "PORTERS baltic" })).out)).toEqual(["1-2030-12-20"]);
  });

  test("follows the pages until the last one, and never past it", async () => {
    const { out, calls } = await run((req) => page([entry({ id: Number(new URL(req.url).searchParams.get("page")) })], 3));
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(ids(out)).toEqual(["1-2030-12-20", "2-2030-12-20", "3-2030-12-20"]);
    expect(out.complete).toBe(true);
  });

  test("not complete: paging that never ends, an event that cannot be read, the limit, and a period with today in it", async () => {
    const endless = await run((req) => page([entry({ id: Number(new URL(req.url).searchParams.get("page")) })], 999));
    expect(endless.calls).toHaveLength(10);
    expect(endless.out.complete).toBe(false);
    expect((await run(() => page([entry(), entry({ id: 2, start_date: "soon" })]))).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(() => page([entry(), entry({ id: 2, title: " " })]))).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(() => page([entry(), entry({ id: 2 })]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(() => page([entry()]), { to: "2030-12-31" })).out).toMatchObject({ complete: false });
  });

  test("an empty calendar is an empty list; another answer, or one none of whose events can be read, is Drift", async () => {
    const empty = await run(() => json({ events: [], total: 0, total_pages: 0 }));
    expect(empty.calls).toHaveLength(1);
    expect(empty.out).toMatchObject({ events: [], total: 0, complete: true });
    expect((await failure(run(() => json([entry()])))).kind).toBe("drift");
    expect((await failure(run(() => json({ events: [{ id: 1, title: "x" }], total: 1, total_pages: 1 })))).kind).toBe("drift");
    expect((await failure(run(() => page([entry({ start_date: "20.12.2030" })])))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ from: "20.12.2030" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    const f = fakeFetch(() => page([]));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const err = await failure(eventList.run((eventList.args as any).parse({ from: "2030-12-02", to: "2030-12-01" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} }) as Promise<unknown>);
    expect(err.kind).toBe("input");
    expect(f.calls).toHaveLength(0);
  });
});

describe("helpers", () => {
  test("a price: Free alone is free, an amount is an amount, anything else is text", () => {
    expect(priceOf("Free")).toEqual({ priceDKK: 0, free: true, priceText: "Free" });
    expect(priceOf("Gratis entré")).toMatchObject({ priceDKK: 0, free: true });
    expect(priceOf("150 DKK")).toMatchObject({ priceDKK: 150, free: false });
    expect(priceOf("DKK 150")).toMatchObject({ priceDKK: 150, free: false });
    expect(priceOf("150,-")).toMatchObject({ priceDKK: 150, free: false });
    expect(priceOf("Free with a ticket")).toEqual({ priceDKK: null, free: null, priceText: "Free with a ticket" });
    expect(priceOf("Gratis med entré")).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf("100 – 150 DKK")).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf("")).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("the kommuner by postcode", () => {
    for (const zip of ["1000", "1799", "2000", "2100", "2200", "2300", "2450", "2500", "2700", "2720"]) expect(isCphPostcode(zip)).toBe(true);
    for (const zip of ["2770", "2791", "2800", "2610", "2650"]) expect(isCphPostcode(zip)).toBe(false);
  });

  test("status words, text and the days of a run", () => {
    expect(statusOf("Beer dinner (cancelled)")).toEqual({ title: "Beer dinner", soldOut: null, cancelled: true });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
    expect(plain("<h2>A</h2><p>B&#8230;</p>")).toBe("A B…");
    // a party that ends at midnight is its first day only; a run of two nights to 02:00 is two evenings
    expect(toRows(entry({ start_date: "2030-06-05 12:00:00", end_date: "2030-06-06 00:00:00" }), "2030-01-01", "2030-12-31")!.map((r) => [r.date, r.endTime])).toEqual([["2030-06-05", "00:00"]]);
    expect(toRows(entry({ start_date: "2030-06-05 22:00:00", end_date: "2030-06-07 02:00:00" }), "2030-01-01", "2030-12-31")!.map((r) => r.date)).toEqual(["2030-06-05", "2030-06-06"]);
    // a start with no end of its own has no end time
    expect(toRows(entry({ start_date: "2030-06-05 20:00:00", end_date: "2030-06-05 20:00:00" }), "2030-01-01", "2030-12-31")![0]).toMatchObject({ time: "20:00", endTime: null });
  });
});
