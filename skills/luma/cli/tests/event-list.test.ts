import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { candidates, copenhagen, isInside, placeOf, postcodeOf, priceOf, statusOf, textOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=utf-8" } });
const UA = "hvaskerder (+https://github.com/hoaj/hvaskerder)";

type E = { id?: string; name?: string; start?: string; end?: string | null; slug?: string; online?: boolean; place?: string; full?: string | null; country?: string; ticket?: object | null };
// An entry of a list, as captured.
const entry = (e: E = {}) => ({
  api_id: `calev-${e.id ?? "1"}`,
  event: {
    api_id: `evt-${e.id ?? "1"}`,
    name: e.name ?? "Planted Runners",
    start_at: e.start ?? "2030-12-24T06:00:00.000Z",
    end_at: e.end === undefined ? "2030-12-24T07:00:00.000Z" : e.end,
    url: e.slug ?? `planted${e.id ?? "1"}`,
    location_type: e.online ? "online" : "offline",
    timezone: "Europe/Copenhagen",
    geo_address_info: e.online
      ? null
      : { address: e.place ?? "Planted Bageri", full_address: e.full === undefined ? "Planted Bageri, Vesterbrogade 196, 1800 Frederiksberg, Denmark" : e.full, country_code: e.country ?? "DK", city: "Frederiksberg" },
    coordinate: e.online ? null : { latitude: 55.67, longitude: 12.53 },
    visibility: "public",
  },
  ticket_info: e.ticket === undefined ? { price: null, is_free: true, max_price: null, is_sold_out: false, spots_remaining: 30, require_approval: false } : e.ticket,
  calendar: { api_id: "cal-x" },
});
const list = (entries: unknown[], more = false, cursor: string | null = null) => ({ entries, has_more: more, ...(cursor ? { next_cursor: cursor } : {}) });
type D = { text?: string; categories?: string[]; soldOut?: boolean; tickets?: object[] };
const detail = (id: string, d: D = {}) => ({
  event: { api_id: `evt-${id}` },
  description_mirror: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: d.text ?? "Vi løber\u200b 5 km" }] }, { type: "paragraph", content: [{ type: "text", text: "Morgenmad 60 kr." }] }] },
  categories: (d.categories ?? ["Running"]).map((name) => ({ api_id: "cat-x", name })),
  sold_out: d.soldOut ?? false,
  ticket_types: d.tickets ?? [{ api_id: "ttype-x", name: "Standard", type: "free", membership_restriction: null, is_hidden: false, is_disabled: false }],
});

type Site = { place?: unknown[]; calendars?: Record<string, unknown[]>; details?: Record<string, D>; detailBody?: unknown };
const run = async (s: Site, args: Record<string, unknown>) => {
  const f = fakeFetch((c) => {
    const u = new URL(c.url);
    const cursor = Number(u.searchParams.get("pagination_cursor") ?? 0);
    if (u.pathname === "/discover/get-paginated-events") return json(s.place?.[cursor] ?? list([]));
    if (u.pathname === "/calendar/get-items") return json(s.calendars?.[u.searchParams.get("calendar_api_id")!]?.[cursor] ?? list([]));
    const id = u.searchParams.get("event_api_id")!.slice(4);
    return json(s.detailBody ?? detail(id, s.details?.[id]));
  });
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
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const KANI = "cal-b85oWKGMhn8kPzc";

describe("event list", () => {
  test("reads an entry and its page into a row: the Copenhagen page, then each calendar, then the event", async () => {
    const { out, calls } = await run({ place: [list([entry()])] }, PERIOD);
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.luma.com/discover/get-paginated-events?discover_place_api_id=discplace-CmmHAjPdBSsqmJf&pagination_limit=50",
      "https://api.luma.com/calendar/get-items?calendar_api_id=cal-b85oWKGMhn8kPzc&period=future&pagination_limit=50",
      "https://api.luma.com/calendar/get-items?calendar_api_id=cal-pem3s3a3N2qdjDJ&period=future&pagination_limit=50",
      "https://api.luma.com/calendar/get-items?calendar_api_id=cal-YL5ucbimhmz6nn0&period=future&pagination_limit=50",
      "https://api.luma.com/event/get?event_api_id=evt-1",
    ]);
    expect(calls.every((c) => c.method === "GET" && c.headers["user-agent"] === UA)).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "evt-1",
        title: "Planted Runners",
        date: "2030-12-24",
        time: "07:00",
        endTime: "08:00",
        venue: "Planted Bageri",
        address: "Vesterbrogade 196, 1800 Frederiksberg",
        point: { lat: 55.67, lng: 12.53 },
        area: "kbh",
        priceDKK: 0,
        free: true,
        priceText: "Gratis",
        soldOut: null,
        cancelled: false,
        categories: ["Running"],
        url: "https://luma.com/planted1",
        ticketUrl: "https://luma.com/planted1",
        description: "Vi løber 5 km Morgenmad 60 kr.",
      },
    ]);
  });

  test("two events on one day are two rows, soonest first; one in two lists is one row; only the period's", async () => {
    const late = entry({ id: "2", start: "2030-12-24T17:00:00.000Z", end: "2030-12-24T19:00:00.000Z" });
    const { out } = await run({ place: [list([late, entry({ id: "3", start: "2031-01-02T17:00:00.000Z" })])], calendars: { [KANI]: [list([entry(), late])] } }, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([["evt-1", "2030-12-24", "07:00"], ["evt-2", "2030-12-24", "18:00"]]);
  });

  test("Copenhagen clock time in summer, past midnight, and an event of several days", async () => {
    const body = [
      entry({ id: "1", start: "2030-06-30T22:30:00.000Z", end: "2030-07-01T01:00:00.000Z" }),
      entry({ id: "2", start: "2030-07-02T20:00:00.000Z", end: "2030-07-05T20:00:00.000Z" }),
    ];
    const { out } = await run({ place: [list(body)] }, { from: "2030-07-01", to: "2030-07-31" });
    expect(out.events.map((e: any) => [e.date, e.time, e.endTime])).toEqual([["2030-07-01", "00:30", "03:00"], ["2030-07-02", "22:00", null]]);
  });

  test("a paid ticket, sold out, and a cancelled event only with --include-cancelled", async () => {
    const paid = entry({ id: "1", name: "Rooftop Party", ticket: { price: { cents: 149900, currency: "dkk", is_flexible: false }, is_free: false, max_price: { cents: 200000, currency: "dkk" }, is_sold_out: true } });
    const off = entry({ id: "2", name: "CANCELLED: Quiz Night" });
    const { out } = await run({ place: [list([paid, off])] }, PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Rooftop Party", priceDKK: 1499, free: false, priceText: "1.499-2.000 kr.", soldOut: true });
    expect((await run({ place: [list([paid, off])] }, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ title: "Quiz Night", cancelled: true });
    // the event's own page may say sold out when the list does not
    expect((await run({ place: [list([entry()])], details: { "1": { soldOut: true } } }, PERIOD)).out.events[0].soldOut).toBe(true);
  });

  test("online events, events outside the two kommuner and events only for members are left out", async () => {
    const body = [
      entry({ id: "1", online: true }),
      entry({ id: "2", full: "Café, Gorch-Fock-Wall 4, 20354 Hamburg, Germany", country: "DE" }),
      entry({ id: "3", full: "Kastrup Strand, Amager Strandvej 301, 2770 Kastrup, Denmark" }),
      entry({ id: "4", full: "Planted, Strandvejen 1, 2900 Hellerup, Denmark" }),
      entry({ id: "5", full: null }),
      entry({ id: "6", full: "Zoku Copenhagen, Amagerfælledvej 108, 2300 København, Denmark", place: "Zoku Copenhagen" }),
      entry({ id: "7", full: "Valby, Toftegårds Plads 1, 2500 Valby, Denmark" }),
      entry({ id: "8" }),
      entry({ id: "9" }),
    ];
    const restricted = { membership_restriction: { tier_api_ids: ["tier-x"] }, is_hidden: false, is_disabled: false };
    const open = { membership_restriction: null, is_hidden: false, is_disabled: false };
    const details = { "8": { tickets: [restricted, { ...open, is_hidden: true }] }, "9": { tickets: [restricted, open] } };
    const { out, calls } = await run({ place: [list(body)], details }, PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["evt-6", "evt-7", "evt-9"]);
    expect(out.events[0]).toMatchObject({ venue: "Zoku Copenhagen", address: "Amagerfælledvej 108, 2300 København" });
    expect(out).toMatchObject({ total: 3, complete: true });
    // the list's price may be the members' ticket
    expect(out.events[2]).toMatchObject({ priceDKK: null, free: null, priceText: null });
    // no event page is asked for an event that is out anyway
    expect(calls.filter((c) => c.url.includes("/event/get")).map((c) => c.url.split("=")[1])).toEqual(["evt-6", "evt-7", "evt-8", "evt-9"]);
  });

  test("a calendar's links to events on other sites, which have no id, are no rows and break nothing; members-only events are out", async () => {
    // As Zoku's calendar has them: no api_id, no location type, no ticket_info.
    const external = {
      api_id: "calev-x",
      platform: "external",
      event: {
        name: "Planted PubQuiz", start_at: "2030-12-10T18:00:00.000Z", duration_interval: "P0Y0M0DT2H0M0S", url: "https://www.eventbrite.com/e/planted-1", host: "Planted",
        geo_address_info: { type: "manual", address: "108 Amagerfælledvej, 2300 København", mode: "shown" }, coordinate: { latitude: 55.65, longitude: 12.59 },
      },
    };
    const hidden = entry({ id: "2" });
    hidden.event.visibility = "members-only";
    const { out } = await run({ calendars: { [KANI]: [list([external, hidden, entry()])] } }, PERIOD);
    expect(out).toMatchObject({ total: 1, unreadable: 0, complete: true });
    expect((await run({ calendars: { [KANI]: [list([external])] } }, PERIOD)).out).toMatchObject({ events: [], unreadable: 0, complete: true });
    // an entry of Luma's own without an id is not such a link
    const { api_id: _, ...noId } = entry({ id: "3" }).event;
    expect((await run({ place: [list([entry(), { platform: "luma", event: noId }])] }, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await failure(run({ place: [list([{ platform: "luma", event: noId }])] }, PERIOD))).kind).toBe("drift");
  });

  test("--city: Copenhagen's lists unless asked, each row's area; a city Luma has nothing for is refused", async () => {
    const there = entry({ id: "2", full: "Planted Havn, Plantevej 1, 5700 Svendborg, Denmark" });
    const { out, calls } = await run({ place: [list([entry(), there])] }, { ...PERIOD, city: "kbh" });
    expect(out.events.map((e: any) => [e.id, e.area])).toEqual([["evt-1", "kbh"]]);
    expect(new URL(calls[0]!.url).searchParams.get("discover_place_api_id")).toBe("discplace-CmmHAjPdBSsqmJf");
    expect((eventList.args as any).safeParse({ city: "svendborg" }).success).toBe(false);
    // the postcodes are the city's
    expect(candidates([entry(), there], { ...PERIOD, today: "2030-12-01", city: "svendborg", includeCancelled: false }).rows.map((r) => [r.id, r.area])).toEqual([["evt-2", "svendborg"]]);
  });

  test("--query searches the title and the text", async () => {
    const body = [entry({ id: "1", name: "A" }), entry({ id: "2", name: "B" })];
    const { out } = await run({ place: [list(body)], details: { "2": { text: "Pub quiz på Nørrebro" } } }, { ...PERIOD, query: "NØRREBRO quiz" });
    expect(out.events.map((e: any) => e.title)).toEqual(["B"]);
  });

  test("pages are followed to the end of the period, and no further", async () => {
    const pages = [list([entry({ id: "1" })], true, "1"), list([entry({ id: "2", start: "2030-12-28T06:00:00.000Z" })], true, "2"), list([entry({ id: "3", start: "2031-01-05T06:00:00.000Z" })], true, "3")];
    const { out, calls } = await run({ calendars: { [KANI]: pages } }, PERIOD);
    expect(out).toMatchObject({ total: 2, complete: true });
    expect(calls.filter((c) => c.url.includes(KANI)).map((c) => new URL(c.url).searchParams.get("pagination_cursor"))).toEqual([null, "1", "2"]);
  });

  test("not complete: paging that stops early, an entry of the period that cannot be read, the limit, a period with today in it", async () => {
    const endless = Array.from({ length: 5 }, (_, n) => list([entry({ id: `${n + 1}`, start: `2030-12-0${n + 1}T06:00:00.000Z` })], true, `${n + 1}`));
    expect((await run({ calendars: { [KANI]: endless } }, PERIOD)).out).toMatchObject({ total: 4, complete: false });
    expect((await run({ calendars: { [KANI]: [list([entry()], true)] } }, PERIOD)).out).toMatchObject({ complete: false });
    expect((await run({ place: [list([entry(), entry({ id: "2", name: " " })])] }, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run({ place: [list([entry(), entry({ id: "2", start: "snart" })])] }, PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run({ place: [list([entry(), entry({ id: "2", name: " ", start: "2031-02-01T06:00:00.000Z" })])] }, PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    const two = await run({ place: [list([entry(), entry({ id: "2" })])] }, { ...PERIOD, limit: 1 });
    expect(two.out).toMatchObject({ total: 2, complete: false });
    expect(two.calls.filter((c) => c.url.includes("/event/get"))).toHaveLength(1);
    expect((await run({ place: [list([entry()])] }, { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("empty lists are an empty list; an answer of another shape, or no entry of which can be read, is Drift", async () => {
    expect((await run({}, PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ place: [{ events: [] }] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ place: [list([entry({ start: "tirsdag" })])] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ place: [list([entry()])], detailBody: { event: { api_id: "evt-1" } } }, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run({}, { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: free to register is free; kroner from øre; another currency gives no amount", () => {
    expect(priceOf({ is_free: true, price: null })).toEqual({ priceDKK: 0, free: true, priceText: "Gratis" });
    expect(priceOf({ is_free: false, price: { cents: 5000, currency: "dkk", is_flexible: true } })).toEqual({ priceDKK: 50, free: false, priceText: "Fra 50 kr. (betal hvad du vil)" });
    expect(priceOf({ is_free: false, price: { cents: 500, currency: "eur" } })).toEqual({ priceDKK: null, free: false, priceText: "5 EUR" });
    expect(priceOf({ is_free: true, price: null, max_price: { cents: 30000, currency: "dkk" } })).toEqual({ priceDKK: 0, free: true, priceText: "Gratis eller op til 300 kr." });
    expect(priceOf(null)).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("a place the host typed by hand, and one that is a street address", () => {
    const typed = { name: "A", start_at: "", location_type: "offline", geo_address_info: { address: "108 Amagerfælledvej, 2300 København" } };
    expect(isInside(typed, "kbh")).toBe(true);
    expect(placeOf(typed)).toEqual({ venue: "108 Amagerfælledvej", address: "108 Amagerfælledvej, 2300 København", point: null });
    expect(isInside({ ...typed, geo_address_info: { address: "Strandvejen 1, 2900 Hellerup" } }, "kbh")).toBe(false);
    const street = { ...typed, geo_address_info: { address: "Amagerfælledvej 108", full_address: "Amagerfælledvej 108, 2300 København, Denmark", country_code: "DK" } };
    expect(placeOf(street)).toEqual({ venue: "Amagerfælledvej 108", address: "Amagerfælledvej 108, 2300 København", point: null });
  });

  test("postcodes, clock times, text and status words", () => {
    expect(postcodeOf("Kani, Vesterbrogade 196, 1800 Frederiksberg, Denmark")).toBe(1800);
    expect(postcodeOf("Hus 1200, Planted Vej 3, 2770 Kastrup")).toBe(2770);
    expect(postcodeOf("Fælledparken")).toBe(null);
    expect(copenhagen("2030-12-24T06:00:00.000Z")).toEqual({ date: "2030-12-24", time: "07:00" });
    expect(copenhagen("2030-12-31T23:30:00.000Z")).toEqual({ date: "2031-01-01", time: "00:30" });
    expect(copenhagen("snart")).toBe(null);
    expect(textOf({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A" }, { type: "hard_break" }, { type: "text", text: "B" }] }] })).toBe("A B");
    expect(textOf(null)).toBe(null);
    expect(statusOf("Quiz Night (aflyst)")).toEqual({ title: "Quiz Night", cancelled: true });
    expect(statusOf("[Cancelled] Run club")).toEqual({ title: "Run club", cancelled: true });
    expect(statusOf("Cancellation party")).toEqual({ title: "Cancellation party", cancelled: false });
  });
});
