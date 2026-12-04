import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { clockOf, dayOf, toRows, type Entry } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const entry = (o: Partial<Entry> & { state?: string | null; date?: string } = {}): Entry => ({
  id: o.id ?? "e1",
  title: o.title ?? "Test Band",
  slug: o.slug ?? "test-band-2030-12-06",
  price: o.price === undefined ? 250 : o.price,
  genre: { name: "Rock" },
  secondaryGenre: { name: "Indie" },
  tertiaryGenre: null,
  venue: o.venue === undefined ? { name: "Lille VEGA" } : o.venue,
  // VEGA keeps the clock on another date than the concert's, here one in summer time
  dates: o.dates ?? [
    {
      date: o.date ?? "2030-12-06T12:00:00.000Z",
      doorsOpenAt: "2030-05-28T17:00:00.000Z",
      time: "2030-05-28T18:00:00.000Z",
      purchaseAtHref: "https://tickets.example/1",
      state: o.state === null ? null : { name: o.state ?? "Køb" },
    },
  ],
  meta: { description: "  A night of\n rock. " },
});
const page = (data: Entry[], p = 1, hasNextPage = false) =>
  new Response(JSON.stringify({ page: p, totalPages: hasNextPage ? p + 1 : p, totalDocs: data.length, hasNextPage, data }), {
    headers: { "content-type": "application/json" },
  });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};

describe("times", () => {
  test("a clock is read in Copenhagen time on the date it is stored with, as VEGA's pages show it", () => {
    expect(clockOf("2030-05-28T18:00:00.000Z")).toBe("20:00");
    expect(clockOf("2030-01-10T18:00:00.000Z")).toBe("19:00");
    expect(clockOf(null)).toBeNull();
  });
  test("the day is the Copenhagen date", () => {
    expect(dayOf("2030-12-06T12:00:00.000Z")).toBe("2030-12-06");
    expect(dayOf("2030-12-06T23:30:00.000Z")).toBe("2030-12-07");
  });
});

describe("rows", () => {
  test("an entry is a row with the hall, the clock of its start and doors, and both links", () => {
    expect(toRows(entry())[0]).toEqual({
      id: "e1-2030-12-06-2000",
      title: "Test Band",
      date: "2030-12-06",
      time: "20:00",
      doorsOpen: "19:00",
      venue: "Lille VEGA",
      address: "Enghavevej 40, 1674 København V",
      area: "cph",
      priceDKK: 250,
      genres: ["Rock", "Indie"],
      status: "Køb",
      soldOut: false,
      cancelled: false,
      url: "https://vega.dk/event/test-band-2030-12-06",
      ticketUrl: "https://tickets.example/1",
      description: "A night of rock.",
    });
  });
  test("Udsolgt is sold out; Aflyst and Flyttet are not held on the date", () => {
    expect(toRows(entry({ state: "Udsolgt" }))[0]).toMatchObject({ soldOut: true, cancelled: false });
    expect(toRows(entry({ state: "Aflyst" }))[0]).toMatchObject({ cancelled: true });
    expect(toRows(entry({ state: "Flyttet" }))[0]).toMatchObject({ cancelled: true });
    expect(toRows(entry({ state: null }))[0]).toMatchObject({ status: null, soldOut: false, cancelled: false });
  });
  test("two showings on one day are two rows", () => {
    const two = entry({
      dates: [
        { date: "2030-12-06T12:00:00.000Z", time: "2030-05-28T13:00:00.000Z", state: { name: "Køb" } },
        { date: "2030-12-06T12:00:00.000Z", time: "2030-05-28T18:00:00.000Z", state: { name: "Køb" } },
      ],
    });
    const ids = toRows(two).map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
  });
  test("no hall is VEGA; no price is null", () => {
    expect(toRows(entry({ venue: null, price: null }))[0]).toMatchObject({ venue: "VEGA", priceDKK: null });
  });
});

describe("event list", () => {
  test("asks the calendar's own JSON route for what is to come, in Danish on the main site", async () => {
    const { calls } = await run(() => page([entry()]));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(u.origin + u.pathname).toBe("https://vega.dk/api/events");
    expect(u.searchParams.get("direction")).toBe("future");
    expect(u.searchParams.get("page")).toBe("1");
    expect(JSON.parse(u.searchParams.get("config")!)).toEqual({ depth: 2, draft: false, siteContext: { locale: "da", subsite: "VEGA.dk" } });
  });
  test("follows the pages until the last one", async () => {
    const { out, calls } = await run((req) => {
      const p = Number(new URL(req.url).searchParams.get("page"));
      return page([entry({ id: `e${p}` })], p, p < 3);
    });
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["e1-2030-12-06-2000", "e2-2030-12-06-2000", "e3-2030-12-06-2000"]);
  });
  test("keeps the period, leaves cancelled concerts out unless asked, and sorts by start", async () => {
    const data = [
      entry({ id: "late", date: "2030-12-20T12:00:00.000Z" }),
      entry({ id: "off", state: "Aflyst" }),
      entry({ id: "outside", date: "2031-01-02T12:00:00.000Z" }),
      entry({ id: "early", date: "2030-12-02T12:00:00.000Z" }),
    ];
    const { out } = await run(() => page(data));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["early-2030-12-02-2000", "late-2030-12-20-2000"]);
    const all = await run(() => page(data), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true });
    expect(all.out.events).toHaveLength(3);
  });
  test("a day that has begun is never complete: a concert leaves the calendar once it has started", async () => {
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    const { out } = await run(() => page([entry()]), { from: today, to: today });
    expect(out.complete).toBe(false);
  });
  test("is not complete when the paging is cut off or a date cannot be read", async () => {
    const endless = await run((req) => page([entry({ id: `p${new URL(req.url).searchParams.get("page")}` })], Number(new URL(req.url).searchParams.get("page")), true));
    expect(endless.out.complete).toBe(false);
    const unreadable = await run(() => page([entry(), entry({ id: "bad", date: "not a date" }), entry({ id: "blank", title: "  " })]));
    expect(unreadable.out.complete).toBe(false);
    expect(unreadable.out.events).toHaveLength(1);
  });
  test("the output fits the command's own output schema", async () => {
    const { out } = await run(() => page([entry(), entry({ id: "x", venue: null, price: null, state: null })]));
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });
});
