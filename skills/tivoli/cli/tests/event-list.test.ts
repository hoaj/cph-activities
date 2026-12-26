import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { alsoAt, copenhagen, dayBefore, priceOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=utf-8" } });
const run = async (body: unknown, args: Record<string, unknown>) => {
  const f = fakeFetch(() => json(body));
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

const slot = (start: string, end: string | null = null) => ({
  content: { contentType: "eventTimeslot", id: `slot-${start}`, properties: { startTime: start, endTime: end } },
  settings: null,
});
type E = { id?: string; name?: string; title?: string | null; path?: string; slots?: object[]; low?: number | null; high?: number | null; labels?: string[]; ticket?: string | null; place?: string };
// An event in the content API, as captured: start and end in UTC, with seven zeros.
const entity = (e: E = {}) => ({
  contentType: "eventEntity",
  name: e.name ?? "Planted show 2030",
  id: e.id ?? "aaaa-1111",
  route: { path: e.path ?? "/program/events/planted-show" },
  properties: {
    entityName: e.title === undefined ? "Planted show" : e.title,
    shortDescription: "Kort om showet",
    meta_description: "Et planted show over søen",
    priceLow: e.low ?? null,
    priceHigh: e.high ?? null,
    priceExtraInfo: e.labels ? e.labels.map((label) => ({ contentType: "priceInfoItem", properties: { label } })) : null,
    ticketLink: e.ticket === null ? null : { name: "Tivolikort", url: e.ticket ?? "/shop/tivolikort" },
    place: [{ contentType: "venueEntity", name: e.place ?? "Haven" }],
    crmData: [
      {
        contentType: "crmEvent",
        properties: { category: "Events", timeslots: { items: e.slots ?? [slot("2030-12-22T19:45:00.0000000Z", "2030-12-22T20:00:00.0000000Z")] } },
      },
    ],
  },
});
const answer = (...items: object[]) => ({ total: items.length, items });
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an event into a row, in Copenhagen time, with one request filtered like the events page", async () => {
    const { out, calls } = await run(answer(entity()), PERIOD);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]!.url);
    expect([calls[0]!.method, url.origin + url.pathname]).toEqual(["GET", "https://www.tivoli.dk/api/content/umbraco/delivery/api/v2/content"]);
    expect(url.searchParams.getAll("filter")).toEqual(["contentType:eventEntity", "tags:5bd793e9-7e4f-4db1-85d1-f588b726392c", "showtimeStart:2030-11-30T00:00:00.000Z|"]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "aaaa-1111-2030-12-22",
        title: "Planted show",
        date: "2030-12-22",
        time: "20:45",
        endTime: "21:00",
        venue: "Tivoli",
        address: "Vesterbrogade 3, 1630 København V",
        area: "kbh",
        priceDKK: null,
        free: null,
        priceText: "Gratis med entré til Tivoli",
        soldOut: null,
        cancelled: false,
        url: "https://www.tivoli.dk/program/events/planted-show",
        ticketUrl: "https://www.tivoli.dk/shop/tivolikort",
        description: "Et planted show over søen. I Tivoli: Haven.",
      },
    ]);
  });

  test("showings on two days are two rows; several on one day are one, at the first, the others in the text", async () => {
    const slots = [
      slot("2030-12-22T20:30:00.0000000Z", "2030-12-22T20:45:00.0000000Z"),
      slot("2030-12-22T18:30:00.0000000Z", "2030-12-22T18:45:00.0000000Z"),
      slot("2030-12-22T19:30:00.0000000Z", "2030-12-22T19:45:00.0000000Z"),
      slot("2030-12-23T18:30:00.0000000Z", "2030-12-23T18:45:00.0000000Z"),
      slot("2031-01-03T18:30:00.0000000Z"),
    ];
    const { out } = await run(answer(entity({ slots })), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime, e.description])).toEqual([
      ["aaaa-1111-2030-12-22", "19:30", "19:45", "Et planted show over søen. I Tivoli: Haven. Også kl. 20.30 og 21.30."],
      ["aaaa-1111-2030-12-23", "19:30", "19:45", "Et planted show over søen. I Tivoli: Haven."],
    ]);
  });

  test("a showing late in the evening in UTC is on the next day in Copenhagen; summer time is two hours ahead", async () => {
    const { out } = await run(answer(entity({ slots: [slot("2030-12-31T23:30:00.0000000Z")] }), entity({ id: "b", slots: [slot("2030-07-01T18:00:00.0000000Z")] })), { from: "2030-07-01", to: "2031-01-01" });
    expect(out.events.map((e: any) => [e.date, e.time, e.endTime])).toEqual([["2030-07-01", "20:00", null], ["2031-01-01", "00:30", null]]);
  });

  test("only /program/events: a concert in the same answer is left out", async () => {
    const { out } = await run(answer(entity(), entity({ id: "dj", title: "Planted DJ", path: "/program/musik/planted-dj" })), PERIOD);
    expect(out.events.map((e: any) => e.title)).toEqual(["Planted show"]);
  });

  test("a sold-out event with its own price; a cancelled one only with --include-cancelled", async () => {
    const body = answer(
      entity({ title: "UDSOLGT: Planted middag", low: 495, labels: ["Inkl. entré til Tivoli"], ticket: "https://billet.example/1" }),
      entity({ id: "c", title: "Planted show – AFLYST" }),
    );
    const { out } = await run(body, PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Planted middag", soldOut: true, priceDKK: 495, free: false, priceText: "495 kr. Inkl. entré til Tivoli", ticketUrl: "https://billet.example/1" });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ title: "Planted show", cancelled: true });
  });

  test("--query searches the title and the text", async () => {
    const body = answer(entity({ id: "a", title: "Julefyrværkeri" }), entity({ id: "b", title: "Ildfluer", place: "Boblespringvandet" }));
    expect((await run(body, { ...PERIOD, query: "BOBLESPRINGVANDET ildfluer" })).out.events.map((e: any) => e.title)).toEqual(["Ildfluer"]);
  });

  test("not complete: an event of the period that cannot be read, a short page, the limit, and a period with today in it", async () => {
    expect((await run(answer(entity(), entity({ id: "b", title: "" })), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(answer(entity(), entity({ id: "b", slots: [slot("Snart")] })), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // one with no title whose showings are all after the period says nothing about it
    expect((await run(answer(entity(), entity({ id: "b", title: "", slots: [slot("2031-02-01T18:00:00.0000000Z")] })), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run({ total: 2, items: [entity()] }, PERIOD)).out).toMatchObject({ total: 1, complete: false });
    expect((await run(answer(entity(), entity({ id: "b" })), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(answer(entity()), { to: "2099-12-31" })).out).toMatchObject({ complete: false });
  });

  test("an empty programme is an empty list; an answer of another shape, or none of whose events can be read, is Drift", async () => {
    expect((await run(answer(), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ events: [] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run(answer(entity({ slots: [slot("22.12.2030 20:45")] })), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    expect((await failure(run(answer(), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: none is the entrance's, which is not free; one or two amounts", () => {
    expect(priceOf({})).toEqual({ priceDKK: null, free: null, priceText: "Gratis med entré til Tivoli" });
    expect(priceOf({ priceLow: 195, priceHigh: 375, priceExtraInfo: [{ properties: { label: "Inkl. billetgebyr" } }] })).toEqual({ priceDKK: null, free: null, priceText: "195–375 kr. Inkl. billetgebyr" });
    expect(priceOf({ priceLow: 45 })).toEqual({ priceDKK: 45, free: false, priceText: "45 kr." });
    expect(priceOf({ priceExtraInfo: [{ properties: { label: "Inkluderet i Turpas" } }] })).toMatchObject({ priceDKK: null, free: null, priceText: "Inkluderet i Turpas" });
  });

  test("times, days, the other starts and status words", () => {
    expect(copenhagen("2030-12-25T19:45:00.0000000Z")).toEqual({ date: "2030-12-25", time: "20:45" });
    expect(copenhagen("2030-12-31T22:00:00Z")).toEqual({ date: "2030-12-31", time: "23:00" });
    expect([copenhagen("2030-12-25 19:45"), copenhagen(null), copenhagen("2030-02-30T10:00:00Z")]).toEqual([null, null, null]);
    expect(dayBefore("2031-01-01")).toBe("2030-12-31");
    expect([alsoAt([]), alsoAt(["20:30"]), alsoAt(["20:30", "21:30", "22:30"])]).toEqual([null, "Også kl. 20.30.", "Også kl. 20.30, 21.30 og 22.30."]);
    expect(statusOf("AFLYST: Julefyrværkeri")).toEqual({ title: "Julefyrværkeri", soldOut: null, cancelled: true });
    expect(statusOf("Planted middag (udsolgt)")).toEqual({ title: "Planted middag", soldOut: true, cancelled: false });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
  });
});
