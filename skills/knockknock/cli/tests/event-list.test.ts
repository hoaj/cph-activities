import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { EVENTS_APP } from "../src/operations/getHome";
import { copenhagen, priceOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

// The front page as Wix sends it: the widgets' data in one inline JSON script.
const page = (warmup: unknown) =>
  `<!DOCTYPE html><html><head></head><body><div id="SITE_CONTAINER"></div><script type="application/json" id="wix-warmup-data">${JSON.stringify(warmup)}</script></body></html>`;
const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
const warmup = (...widgets: { events: unknown[]; hasMore?: boolean }[]) => ({
  appsWarmupData: { [EVENTS_APP]: Object.fromEntries(widgets.map((w, i) => [`widgetcomp-${i}`, { events: { events: w.events, hasMore: w.hasMore ?? false }, categories: {} }])) },
});
const run = async (body: unknown, args: Record<string, unknown>) => {
  const f = fakeFetch(() => html(typeof body === "string" ? body : page(body)));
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

type E = { id?: string; title?: string; start?: string | null; end?: string; slug?: string; status?: number; reg?: object; tbd?: boolean; description?: string };
// An event in a widget, as captured.
const event = (e: E = {}) => ({
  id: e.id ?? "planted-0001",
  title: e.title ?? "Planted Mic",
  description: e.description ?? "En aften med  planted\n comedians.",
  about: "",
  slug: e.slug ?? "planted-mic-stand-up-comedy-show-22-12-30",
  status: e.status ?? 0,
  language: "da",
  location: {
    name: "Knock Knock Comedy Club",
    coordinates: { lat: 55.6, lng: 12.5 },
    address: "Vimmelskaftet 41, 1161 København, Danmark",
    type: 0,
    fullAddress: { country: "DK", city: "København", postalCode: "1161", streetAddress: { number: "41", name: "Vimmelskaftet", apt: "" } },
  },
  scheduling: {
    config: { scheduleTbd: e.tbd ?? false, startDate: e.start === undefined ? "2030-12-22T18:30:00.000Z" : e.start, endDate: e.end ?? "2030-12-22T20:00:00.603Z", timeZoneId: "Europe/Copenhagen" },
    formatted: "22. december 2030 19.30–21.00",
  },
  registration: e.reg ?? {
    type: 2,
    status: 5,
    ticketing: { lowestTicketPrice: { amount: "35.88", currency: "DKK" }, highestTicketPrice: { amount: "35.88", currency: "DKK" }, soldOut: false },
  },
  categories: [],
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const LATER = event({ id: "planted-later", start: "2031-01-15T18:00:00.000Z", end: "2031-01-15T19:00:00.000Z" });

describe("event list", () => {
  test("reads an event into a row, in Copenhagen time, with one request for the front page", async () => {
    const { out, calls } = await run(warmup({ events: [event(), LATER] }), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://www.knockknockcomedyclub.com/"]]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-0001",
        title: "Planted Mic",
        date: "2030-12-22",
        time: "19:30",
        endTime: "21:00",
        venue: "Knock Knock Comedy Club",
        address: "Vimmelskaftet 41, 1161 København",
        area: "cph",
        priceDKK: 35.88,
        free: false,
        priceText: "35,88 kr. inkl. gebyr",
        soldOut: null,
        cancelled: false,
        url: "https://www.knockknockcomedyclub.com/events/planted-mic-stand-up-comedy-show-22-12-30",
        ticketUrl: "https://www.knockknockcomedyclub.com/events/planted-mic-stand-up-comedy-show-22-12-30",
        description: "En aften med planted comedians.",
      },
    ]);
  });

  test("two shows on one evening are two rows, soonest first; one in both widgets is one row", async () => {
    const early = event({ id: "planted-early", start: "2030-12-22T17:00:00.000Z", end: "2030-12-22T18:00:00.000Z" });
    const late = event({ id: "planted-late", title: "Late Night", start: "2030-12-22T21:30:00.000Z", end: "2030-12-22T23:05:00.000Z" });
    const { out } = await run(warmup({ events: [late, early, LATER], hasMore: true }, { events: [early, late, LATER] }), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([["planted-early", "18:00", "19:00"], ["planted-late", "22:30", "00:05"]]);
    // summer time: two hours ahead of UTC
    expect(copenhagen("2030-06-20T18:00:00.000Z")).toEqual({ date: "2030-06-20", time: "20:00" });
    expect(copenhagen("2030-12-31T23:30:00.000Z")).toEqual({ date: "2031-01-01", time: "00:30" });
  });

  test("a sold-out show has no ticket link; a cancelled one only with --include-cancelled", async () => {
    const soldOut = event({ id: "sold", reg: { type: 2, status: 1, ticketing: { lowestTicketPrice: { amount: "179.38" }, highestTicketPrice: { amount: "179.38" }, soldOut: true } } });
    const cancelled = event({ id: "off", status: 3, start: "2030-12-23T18:30:00.000Z", end: "2030-12-23T20:00:00.000Z" });
    const { out } = await run(warmup({ events: [soldOut, cancelled, LATER] }), PERIOD);
    expect(out.events).toEqual([expect.objectContaining({ id: "sold", soldOut: true, priceDKK: 179.38, ticketUrl: null })]);
    expect((await run(warmup({ events: [soldOut, cancelled, LATER] }), { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ id: "off", cancelled: true });
  });

  test("--query searches the title and the text", async () => {
    const body = warmup({ events: [event({ id: "a", title: "English Mic", description: "Stand-up in English" }), event({ id: "b", title: "Mandags Grin", description: "På dansk" }), LATER] });
    expect((await run(body, { ...PERIOD, query: "ENGLISH stand-up" })).out.events.map((e: any) => e.id)).toEqual(["a"]);
  });

  test("not complete: today in the period, past the last event listed, an event it cannot read, the limit", async () => {
    // the list may be cut after its last event: that day and later are not complete, whatever a widget says
    expect((await run(warmup({ events: [event()] }), PERIOD)).out).toMatchObject({ total: 1, complete: false });
    expect((await run(warmup({ events: [event(), LATER], hasMore: true }), { from: "2031-01-15" })).out).toMatchObject({ total: 1, complete: false });
    expect((await run(warmup({ events: [event(), LATER], hasMore: true }), { from: "2031-01-14" })).out).toMatchObject({ total: 0, complete: true });
    expect((await run(warmup({ events: [event(), LATER] }), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    expect((await run(warmup({ events: [event(), event({ id: "x", start: "Snart" }), LATER] }), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(warmup({ events: [event(), event({ id: "x", tbd: true }), LATER] }), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(warmup({ events: [event(), event({ id: "x", title: " " }), LATER] }), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one dated outside the period says nothing about it
    expect((await run(warmup({ events: [event(), event({ id: "x", title: "", start: "2031-01-03T18:00:00.000Z" }), LATER] }), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(warmup({ events: [event(), event({ id: "y" }), LATER] }), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
  });

  test("an empty programme is an empty list, whole only when no widget has more; another page or no readable event is Drift", async () => {
    expect((await run(warmup({ events: [] }), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await run(warmup({ events: [], hasMore: true }), PERIOD)).out).toMatchObject({ events: [], complete: false });
    expect((await failure(run({ appsWarmupData: {} }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ appsWarmupData: { [EVENTS_APP]: { "widgetcomp-0": { events: { items: [] } } } } }, PERIOD))).kind).toBe("drift");
    expect((await failure(run(warmup({ events: [event({ start: null })] }), PERIOD))).kind).toBe("drift");
    expect((await failure(run("<!DOCTYPE html><html><body><p>Ny side</p></body></html>", PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ from: "22-12-2030" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    const f = await failure(run(warmup({ events: [] }), { from: "2030-12-02", to: "2030-12-01" }));
    expect(f.kind).toBe("input");
  });
});

describe("prices", () => {
  const tickets = (low: string, high = low) => ({ type: 2, status: 5, ticketing: { lowestTicketPrice: { amount: low }, highestTicketPrice: { amount: high }, soldOut: false } });
  test("the price with the fee, two prices as text only, free only when the tickets cost nothing", () => {
    expect(priceOf(tickets("87.13"))).toEqual({ priceDKK: 87.13, free: false, priceText: "87,13 kr. inkl. gebyr" });
    expect(priceOf(tickets("150.00"))).toEqual({ priceDKK: 150, free: false, priceText: "150 kr. inkl. gebyr" });
    expect(priceOf(tickets("35.88", "87.13"))).toEqual({ priceDKK: null, free: false, priceText: "35,88–87,13 kr. inkl. gebyr" });
    expect(priceOf(tickets("0.00"))).toEqual({ priceDKK: 0, free: true, priceText: "Gratis" });
    expect(priceOf(tickets("0.00", "50.00"))).toMatchObject({ priceDKK: null, free: null });
    // a free sign-up is a condition, not free for all
    expect(priceOf({ type: 1, status: 3 })).toEqual({ priceDKK: null, free: null, priceText: "Gratis med tilmelding" });
    expect(priceOf({ type: 3, status: 6 })).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf(null)).toEqual({ priceDKK: null, free: null, priceText: null });
  });
});
