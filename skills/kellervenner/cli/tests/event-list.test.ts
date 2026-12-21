import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { plain, priceOf, statusOf, ticketUrlOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=UTF-8" } });
const page = (events: unknown[], totalPages = 1) => ({ events, rest_url: "https://kellervenner.dk/", total: events.length, total_pages: events.length ? totalPages : 0 });
/** Runs the command on the answers, one per page asked for. */
const run = async (answers: unknown[], args: Record<string, unknown>) => {
  let i = 0;
  const f = fakeFetch(() => json(answers[Math.min(i++, answers.length - 1)]));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const list = async (events: unknown[], args: Record<string, unknown> = PERIOD) => (await run([page(events)], args)).out;
const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof Failure) return e;
    throw e;
  }
  throw new Error("expected a Failure");
};

// An entry of the calendar, as captured.
const event = (over: Record<string, unknown> = {}) => ({
  id: 9001,
  status: "publish",
  title: "PLANTED BAND &#038; gæster",
  description: '<div class="x1">Planted <span>musik</span> i kælderen <img src="https://example.com/e.png" alt="x" /></div>\n<div>Fri &amp; glad<br class="b" />aften</div>',
  url: "https://kellervenner.dk/event/planted-band/",
  all_day: false,
  start_date: "2030-12-20 21:00:00",
  end_date: over.start_date ?? "2030-12-20 21:00:00",
  timezone: "Europe/Copenhagen",
  cost: "120,00kr.",
  cost_details: { currency_symbol: "kr.", values: ["120.00"] },
  website: "https://place2book.com/da/sw2/sales/planted",
  hide_from_listings: false,
  categories: [{ name: "Live musik", id: 1 }],
  tags: [],
  venue: { id: 201, venue: "Kellervenner", address: "Hollænderdybet 1", zip: "2300", city: "København S" },
  organizer: [],
  ...over,
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an entry into a row, with one honest request for the period", async () => {
    const { out, calls } = await run([page([event()])], PERIOD);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]!.url);
    expect([calls[0]!.method, url.pathname, Object.fromEntries(url.searchParams)]).toEqual([
      "GET",
      "/wp-json/tribe/events/v1/events",
      { ends_after: "2030-11-29", starts_before: "2030-12-31", per_page: "50", page: "1" },
    ]);
    expect(new Headers(calls[0]!.headers as any).get("user-agent")).toBe("cph-activities (+https://github.com/hoaj/cph-activities)");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "9001",
        title: "PLANTED BAND & gæster",
        date: "2030-12-20",
        time: "21:00",
        endTime: null,
        venue: "Kellervenner",
        address: "Hollænderdybet 1, 2300 København S",
        area: "cph",
        categories: ["Live musik"],
        priceDKK: 120,
        free: false,
        priceText: "120 kr.",
        soldOut: null,
        cancelled: false,
        url: "https://kellervenner.dk/event/planted-band/",
        ticketUrl: "https://place2book.com/da/sw2/sales/planted",
        description: "Planted musik i kælderen Fri & glad aften",
      },
    ]);
  });

  test("an entry with no place is in the bar; its own end is kept, also the next morning", async () => {
    const out = await list([event({ venue: [], end_date: "2030-12-21 02:00:00" })]);
    expect(out.events[0]).toMatchObject({ venue: "Kellervenner", address: "Hollænderdybet 1, 2300 København S", time: "21:00", endTime: "02:00" });
  });

  test("two showings a day are two rows, soonest first; only the period's", async () => {
    const out = await list([
      event({ id: 2, start_date: "2030-12-20 21:30:00" }),
      event({ id: 1, start_date: "2030-12-20 19:00:00" }),
      event({ id: 3, start_date: "2030-11-30 21:00:00" }),
      // the calendar's day ends at 04:00, so its answer may hold the night after the period
      event({ id: 4, start_date: "2031-01-01 01:00:00" }),
    ]);
    expect(out.events.map((e: any) => [e.id, e.time])).toEqual([["1", "19:00"], ["2", "21:30"]]);
    expect(out.complete).toBe(true);
  });

  test("closed days and private parties are no events, and leave the list whole", async () => {
    const out = await list([
      event(),
      event({ id: 2, title: "LUKKET", start_date: "2030-12-21 00:00:00", end_date: "2031-01-06 00:00:00", cost: "Gratis", categories: [], venue: [] }),
      event({ id: 3, title: "LUKKET FOR PRIVAT ARRANGEMENT", cost: "" }),
      event({ id: 4, title: "Planted fødselsdag", categories: [{ name: "Privat event" }] }),
      event({ id: 5, title: "Privatfest", categories: [] }),
      event({ id: 6, hide_from_listings: true }),
      event({ id: 7, title: "Bag lukkede døre" }),
    ]);
    expect(out.events.map((e: any) => e.id)).toEqual(["9001", "7"]);
    expect(out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("a period in which the bar is only closed is a whole, empty list, not Drift", async () => {
    const closed = event({ title: "LUKKET", start_date: "2030-12-21 00:00:00", end_date: "2031-01-06 00:00:00", cost: "Gratis" });
    expect(await list([closed], { from: "2030-12-24", to: "2030-12-24" })).toMatchObject({ events: [], unreadable: 0, complete: true });
  });

  test("an event in another house: kept in Copenhagen, left out outside it", async () => {
    const place = (zip: string, city: string) => ({ venue: "Planted Hus", address: "Plantevej 1", zip, city });
    const out = await list([event({ venue: place("2720", "Vanløse") }), event({ id: 2, venue: place("2770", "Kastrup") })]);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ venue: "Planted Hus", address: "Plantevej 1, 2720 Vanløse" });
  });

  test("sold out from the title; cancelled only with --include-cancelled", async () => {
    const events = [event({ title: "PLANTED COMEDY &#038; gæster &#8211; UDSOLGT!" }), event({ id: 2, title: "AFLYST: Planted quiz" })];
    const out = await list(events);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "PLANTED COMEDY & gæster", soldOut: true, cancelled: false });
    expect((await list(events, { ...PERIOD, includeCancelled: true })).events[1]).toMatchObject({ title: "Planted quiz", cancelled: true });
  });

  test("--query searches the title, the categories and the text", async () => {
    const events = [event({ id: 1, title: "A", categories: [{ name: "Comedy" }] }), event({ id: 2, title: "B", description: null })];
    expect((await list(events, { ...PERIOD, query: "COMEDY kaelderen" })).events).toEqual([]);
    expect((await list(events, { ...PERIOD, query: "COMEDY Kælderen" })).events.map((e: any) => e.id)).toEqual(["1"]);
  });

  test("follows the pages, and never asks past the last one", async () => {
    const { out, calls } = await run([page([event({ id: 1 })], 2), page([event({ id: 2 }), event({ id: 1 })], 2)], PERIOD);
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2"]);
    expect(out).toMatchObject({ total: 2, complete: true });
  });

  test("not complete: an entry that cannot be read, the limit, pages left, and a period with today in it", async () => {
    expect(await list([event(), event({ id: 2, title: "" })])).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect(await list([event(), event({ id: 2, start_date: "Snart" })])).toMatchObject({ unreadable: 1, complete: false });
    // one over several days, whose hours the calendar does not say, counts when it touches the period
    expect(await list([event(), event({ id: 2, start_date: "2030-11-29 12:00:00", end_date: "2030-12-02 18:00:00" })])).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect(await list([event(), event({ id: 2, title: "", start_date: "2030-11-30 21:00:00" })])).toMatchObject({ unreadable: 0, complete: true });
    expect(await list([event(), event({ id: 2 })], { ...PERIOD, limit: 1 })).toMatchObject({ total: 2, complete: false });
    const { out, calls } = await run([page([event()], 99)], PERIOD);
    expect(calls).toHaveLength(6);
    expect(out).toMatchObject({ total: 1, complete: false });
    expect(await list([event()], { to: "2030-12-31" })).toMatchObject({ total: 1, complete: false });
  });

  test("an empty period is an empty list; another answer, or one none of which can be read, is Drift", async () => {
    expect(await list([])).toMatchObject({ events: [], complete: true });
    expect((await failure(run([[]], PERIOD))).kind).toBe("drift");
    expect((await failure(run([page([event({ start_date: "20.12.2030" })])], PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run([page([])], { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: one amount, free only when it says so alone", () => {
    for (const text of ["Gratis", "FREE", "Fri entré"]) expect(priceOf(text)).toEqual({ priceDKK: 0, free: true, priceText: "Gratis" });
    expect(priceOf("30,00kr.")).toEqual({ priceDKK: 30, free: false, priceText: "30 kr." });
    expect(priceOf("100kr.")).toEqual({ priceDKK: 100, free: false, priceText: "100 kr." });
    expect(priceOf("1.250,00kr.")).toEqual({ priceDKK: 1250, free: false, priceText: "1.250 kr." });
    expect(priceOf("100,00kr. &#8211; 150,00kr.")).toEqual({ priceDKK: null, free: false, priceText: "100 kr. – 150 kr." });
    expect(priceOf("Gratis for studerende")).toEqual({ priceDKK: null, free: null, priceText: "Gratis for studerende" });
    expect(priceOf("")).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("the ticket link out of Facebook's, without its tracking", () => {
    expect(ticketUrlOf("https://l.facebook.com/l.php?u=https%3A%2F%2Fshop.example.dk%2Ftickets%2F1%3F_gl%3D1*a%26fbclid%3DIw&amp;h=AU")).toBe("https://shop.example.dk/tickets/1");
    expect(ticketUrlOf("https://place2book.com/da/sw2/sales/planted")).toBe("https://place2book.com/da/sw2/sales/planted");
    for (const none of ["", null, "planted", "https://l.facebook.com/l.php?h=AU"]) expect(ticketUrlOf(none)).toBe(null);
  });

  test("text and status words", () => {
    expect(plain(" J&amp;K&#8217;s\n v\u00e6rk &ukendt; ")).toBe("J&K’s værk &ukendt;");
    expect(plain("<div></div>")).toBe(null);
    expect(statusOf("Planted (aflyst pga. sygdom)")).toEqual({ title: "Planted", soldOut: null, cancelled: true });
    expect(statusOf("UDSOLGT Planted")).toEqual({ title: "Planted", soldOut: true, cancelled: false });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
    expect(statusOf("Planted – SOLD OUT!")).toEqual({ title: "Planted", soldOut: true, cancelled: false });
    expect(statusOf("PLANTED – NÆSTEN UDSOLGT")).toEqual({ title: "PLANTED – NÆSTEN UDSOLGT", soldOut: null, cancelled: false });
    for (const off of ["Planted – AFLYST PGA. SYGDOM", "Planted – udskudt til 14. marts", "AFLYST", "*AFLYST* Planted"]) expect(statusOf(off)).toEqual({ title: off, soldOut: null, cancelled: true });
    // the new date's own entry
    for (const on of ["UDSKUDT FRA 3. MARTS: Planted", "Planted (udskudt fra 3. marts)", "Festen er aflyst"]) expect(statusOf(on)).toEqual({ title: on, soldOut: null, cancelled: false });
  });
});
