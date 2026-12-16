import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import queryOccurrences from "../src/operations/queryOccurrences";
import { addDays, inCopenhagen, SOURCE_ID, WIDGET_ID } from "../src/lib/events";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const TOKEN = "made.up.token";
const boot = (source = SOURCE_ID) => ({
  status: 1,
  data: { widgets: { [WIDGET_ID]: { status: 1, data: { app: "event-calendar", settings: { source }, public_widget_token: TOKEN } } } },
});
const ELIAS = { id: "loc-elias", name: "Eliaskirken", address: "Vesterbrogade 49, 1620 København", website: null };
const SHIP = { id: "loc-ship", name: "The Church Ship", address: "Topstykket 20, 2450 København SV", website: null };
const BEACH = { id: "loc-beach", name: "Amager Strand", address: "55°39'42.3\"N 12°37'59.5\"E", website: null };
const filters = {
  payload: {
    date: [], eventType: [], location: [], host: [], tag: [],
    catalog: {
      eventType: [{ id: "t-sun", name: "Sunday service", color: "transparent", icon: null }, { id: "t-kids", name: "Kids and families", color: "transparent", icon: null }],
      location: [ELIAS, SHIP, BEACH],
      host: [], tag: [],
    },
  },
};
type O = { eventId: string; date: string; time?: string | null; end?: string; tz?: string; type?: string };
const occ = (o: O) => ({
  eventId: o.eventId,
  occurrenceId: `${o.eventId}-1`,
  start: { date: o.date, time: o.time === null ? null : `${o.time ?? "13:00"}:00`, type: o.type ?? "datetime" },
  end: { date: o.date, time: `${o.end ?? "14:00"}:00`, type: "datetime" },
  timeZone: o.tz ?? "Africa/Ceuta",
});
type E = { id: string; name?: string; description?: string; types?: string[]; places?: string[]; hidden?: boolean; allDay?: boolean };
const event = (e: E) => ({
  id: e.id,
  name: e.name ?? "Sunday Jazz Service",
  description: e.description ?? "<div>Experience a Danish National Church service in English.&nbsp;</div><br><div>Free entrance.</div>",
  isAllDay: e.allDay ?? false,
  isHidden: e.hidden ?? false,
  timeZone: "Africa/Ceuta",
  eventTypeIds: e.types ?? ["t-sun"],
  locationIds: e.places ?? ["loc-elias"],
  actions: [],
});
const page = (past: unknown[], upcoming: unknown[], nextCursor: string | null = null) => ({
  payload: { upcoming: { none: upcoming }, past, pageInfo: { nextCursor, hasNextPage: nextCursor !== null }, counts: {} },
});

type Answers = { pages: ReturnType<typeof page>[]; events: ReturnType<typeof event>[]; boot?: unknown; bootAnswer?: () => Response };
const handler = (a: Answers) => (req: Recorded) => {
  const url = new URL(req.url);
  if (url.hostname === "core.service.elfsight.com") return a.bootAnswer ? a.bootAnswer() : json(a.boot ?? boot());
  if (req.headers["x-widget-token"] !== TOKEN) return json({ payload: [], code: 401, message: "Signature verification failed" }, 401);
  if (url.pathname.endsWith("/query/filters")) return json(filters);
  if (url.pathname.endsWith("/query")) {
    const n = Number(url.searchParams.get("cursor") ?? 0);
    return json(a.pages[n]);
  }
  if (url.pathname.endsWith("/items")) {
    const ids = url.searchParams.get("ids")!.split(",");
    return json({ payload: a.events.filter((e) => ids.includes(e.id)) });
  }
  return json({}, 404);
};

const run = async (a: Answers, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler(a));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  eventList.output!.parse(out);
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

describe("event list", () => {
  test("reads an occurrence, its event and its place into a row, with the widget's token", async () => {
    const { out, calls } = await run({ pages: [page([], [occ({ eventId: "e1", date: "2030-12-15" })])], events: [event({ id: "e1" })] });
    const boot = new URL(calls[0]!.url);
    expect(boot.origin + boot.pathname).toBe("https://core.service.elfsight.com/p/boot/");
    expect(boot.searchParams.get("w")).toBe(WIDGET_ID);
    const query = new URL(calls[1]!.url);
    expect(query.pathname).toBe(`/api/event-calendar/v1/sources/${SOURCE_ID}/query`);
    expect(Object.fromEntries(query.searchParams)).toEqual({
      timeZone: "Europe/Copenhagen", "selection[mode]": "range", "selection[from]": "2030-11-30", "selection[to]": "2031-01-01",
    });
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "e1:2030-12-15:1300",
      title: "Sunday Jazz Service",
      date: "2030-12-15",
      time: "13:00",
      endTime: "14:00",
      venue: "Eliaskirken",
      address: "Vesterbrogade 49, 1620 København",
      area: "cph",
      types: ["Sunday service"],
      priceDKK: null,
      free: true,
      priceText: null,
      soldOut: null,
      cancelled: false,
      description: "Experience a Danish National Church service in English.\nFree entrance.",
      url: `https://www.kobenhavnsstift.dk/ffi/calendar#calendar-${WIDGET_ID}-event-e1`,
      ticketUrl: null,
    });
  });

  test("a repeating event is one row per start; past starts in the range count too", async () => {
    const { out } = await run({
      pages: [page([occ({ eventId: "e1", date: "2030-12-01" })], [occ({ eventId: "e1", date: "2030-12-08" }), occ({ eventId: "e1", date: "2030-12-15" })])],
      events: [event({ id: "e1" })],
    });
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["e1:2030-12-01:1300", "e1:2030-12-08:1300", "e1:2030-12-15:1300"]);
    expect(out.complete).toBe(true);
  });

  test("follows the cursor to the next page; complete is false when pages remain after the last one read", async () => {
    const first = page([], [occ({ eventId: "e1", date: "2030-12-15" })], "1");
    const second = page([], [occ({ eventId: "e2", date: "2030-12-16", time: "09:30" })]);
    const { out, calls } = await run({ pages: [first, second], events: [event({ id: "e1" }), event({ id: "e2", name: "Playroom" })] });
    expect(calls.filter((c) => new URL(c.url).pathname.endsWith("/query"))).toHaveLength(2);
    expect(out).toMatchObject({ total: 2, complete: true });
    const endless = Array.from({ length: 20 }, (_, i) => page([], [occ({ eventId: "e1", date: "2030-12-15" })], String(i + 1)));
    expect((await run({ pages: endless, events: [event({ id: "e1" })] })).out.complete).toBe(false);
  });

  test("a sign-up link, a place, the event type and a cancelled or sold-out mark come from the event", async () => {
    const { out } = await run(
      {
        pages: [page([], [occ({ eventId: "a", date: "2030-12-04", time: "09:30" }), occ({ eventId: "b", date: "2030-12-05", time: "18:00" })])],
        events: [
          event({ id: "a", name: "Playroom - CANCELLED", types: ["t-kids"], places: ["loc-ship"], description: "<div>Play.</div>" }),
          event({ id: "b", name: "Thanksgiving Dinner - Sold Out", description: '<div>Sign up <a href="https://forms.churchdesk.com/f/abc">here</a>.</div><div><a href="https://www.kobenhavnsstift.dk/ffi">FFI</a></div>' }),
        ],
      },
      { from: "2030-12-01", to: "2030-12-31", includeCancelled: true },
    );
    expect(out.events[0]).toMatchObject({ title: "Playroom", cancelled: true, soldOut: null, venue: "The Church Ship", types: ["Kids and families"], free: null });
    expect(out.events[1]).toMatchObject({ title: "Thanksgiving Dinner", cancelled: false, soldOut: true, ticketUrl: "https://forms.churchdesk.com/f/abc" });
  });

  test("a cancelled event is left out unless --include-cancelled", async () => {
    const answers = { pages: [page([], [occ({ eventId: "a", date: "2030-12-04" })])], events: [event({ id: "a", name: "Playroom - CANCELLED" })] };
    expect((await run(answers)).out).toMatchObject({ total: 0, complete: true });
  });

  test("a hidden event is left out; one whose event did not come back is unreadable", async () => {
    const { out } = await run({
      pages: [page([], [occ({ eventId: "h", date: "2030-12-04" }), occ({ eventId: "gone", date: "2030-12-05" }), occ({ eventId: "e1", date: "2030-12-06" })])],
      events: [event({ id: "h", hidden: true }), event({ id: "e1" })],
    });
    expect(out).toMatchObject({ total: 1, complete: false, unreadable: 1 });
  });

  test("a place given as coordinates has no address; an event with no place is FFI's", async () => {
    const { out } = await run({
      pages: [page([], [occ({ eventId: "a", date: "2030-12-04" }), occ({ eventId: "b", date: "2030-12-05" })])],
      events: [event({ id: "a", places: ["loc-beach"] }), event({ id: "b", places: [] })],
    });
    expect(out.events.map((e: { venue: string; address: string | null }) => [e.venue, e.address])).toEqual([
      ["Amager Strand", null],
      ["Folkekirken for Internationals", null],
    ]);
  });

  test("keeps only the asked dates, soonest first, in Copenhagen's clock", async () => {
    const { out } = await run(
      {
        pages: [page([], [
          occ({ eventId: "late", date: "2030-12-10", time: "19:00" }),
          occ({ eventId: "early", date: "2030-12-10", time: "09:30" }),
          occ({ eventId: "next", date: "2030-12-11" }),
          // 23:30 in London is 00:30 the next day in Copenhagen
          occ({ eventId: "uk", date: "2030-12-09", time: "23:30", end: "23:45", tz: "Europe/London" }),
        ])],
        events: [event({ id: "late" }), event({ id: "early" }), event({ id: "next" }), event({ id: "uk" })],
      },
      { from: "2030-12-10", to: "2030-12-10" },
    );
    expect(out.events.map((e: { id: string; time: string }) => [e.id, e.time])).toEqual([
      ["uk:2030-12-10:0030", "00:30"],
      ["early:2030-12-10:0930", "09:30"],
      ["late:2030-12-10:1900", "19:00"],
    ]);
  });

  test("no occurrences is an empty, complete list, without asking for events or places", async () => {
    const { out, calls } = await run({ pages: [page([], [])], events: [] });
    expect(out).toMatchObject({ total: 0, complete: true, events: [] });
    expect(calls).toHaveLength(2);
  });

  test("more rows than --limit is not complete", async () => {
    const { out } = await run(
      { pages: [page([], [occ({ eventId: "a", date: "2030-12-04" }), occ({ eventId: "b", date: "2030-12-05" })])], events: [event({ id: "a" }), event({ id: "b" })] },
      { from: "2030-12-01", to: "2030-12-31", limit: 1 },
    );
    expect(out).toMatchObject({ total: 2, complete: false });
    expect(out.events).toHaveLength(1);
  });

  test("a widget that reads another event source, is gone or answers another shape is Drift, not a bug", async () => {
    const none = { pages: [page([], [])], events: [] };
    for (const answer of [boot("another-source"), { status: 1, data: { widgets: {} } }, { status: 1, data: { apps: [] } }]) {
      const e = await failure(run({ ...none, boot: answer }));
      expect([e.kind, e.fingerprint?.startsWith("cph-activities:ffi:GET /p/boot/:")]).toEqual(["drift", true]);
    }
    expect((await failure(run({ ...none, bootAnswer: () => new Response("Not found", { status: 404 }) }))).kind).toBe("drift");
  });

  test("Elfsight's boot call down, busy or out of reach is a network failure, not a bug", async () => {
    const none = { pages: [page([], [])], events: [] };
    for (const status of [500, 503, 429]) {
      const e = await failure(run({ ...none, bootAnswer: () => new Response("busy", { status }) }));
      expect([status, e.kind]).toEqual([status, "network"]);
    }
    const e = await failure(run({ ...none, bootAnswer: () => { throw new TypeError("fetch failed"); } }));
    expect(e.kind).toBe("network");
  });

  test("an occurrence in the day of padding on each side whose event did not come back leaves the asked days whole", async () => {
    const { out } = await run(
      { pages: [page([], [occ({ eventId: "gone", date: "2030-12-09" }), occ({ eventId: "e1", date: "2030-12-10" }), occ({ eventId: "gone", date: "2030-12-11" })])], events: [event({ id: "e1" })] },
      { from: "2030-12-10", to: "2030-12-10" },
    );
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
  });

  test("an all-day event has no clock and keeps its date, whatever its time zone", async () => {
    const { out } = await run(
      {
        pages: [page([], [
          occ({ eventId: "d", date: "2030-12-10", time: null, type: "date", tz: "America/New_York" }),
          occ({ eventId: "m", date: "2030-12-10", time: "00:00", type: "date", tz: "UTC" }),
          occ({ eventId: "a", date: "2030-12-10", time: "23:30", tz: "UTC" }),
        ])],
        events: [event({ id: "d" }), event({ id: "m" }), event({ id: "a", allDay: true })],
      },
      { from: "2030-12-10", to: "2030-12-10" },
    );
    expect(out.events.map((e: { id: string; date: string; time: string | null; endTime: string | null }) => [e.id, e.date, e.time, e.endTime])).toEqual([
      ["d:2030-12-10:", "2030-12-10", null, null],
      ["m:2030-12-10:", "2030-12-10", null, null],
      ["a:2030-12-10:", "2030-12-10", null, null],
    ]);
  });

  test("an answer of another shape is Drift", async () => {
    const e = await failure(run({ pages: [{ payload: { items: [] } } as any], events: [] }));
    expect(e.kind).toBe("drift");
  });

  test("--to before --from is an input failure", async () => {
    const e = await failure(run({ pages: [page([], [])], events: [] }, { from: "2030-12-10", to: "2030-12-01" }));
    expect(e.kind).toBe("input");
  });
});

describe("queryOccurrences", () => {
  test("check reads a window around today, so it never goes stale", () => {
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    const needs = queryOccurrences.needs as Record<string, { value: string }>;
    // A week back and four ahead of the day check runs, not dates fixed when the skill was written.
    expect([needs.from!.value, needs.to!.value]).toEqual([addDays(today, -7), addDays(today, 28)]);
  });
});

describe("inCopenhagen", () => {
  test("Ceuta's and Madrid's clocks are Copenhagen's, summer and winter", () => {
    expect(inCopenhagen({ date: "2030-12-15", time: "13:00:00" }, "Africa/Ceuta")).toEqual({ date: "2030-12-15", time: "13:00" });
    expect(inCopenhagen({ date: "2030-07-15", time: "13:00:00" }, "Europe/Madrid")).toEqual({ date: "2030-07-15", time: "13:00" });
  });
  test("another zone's clock is moved; no clock or an unknown zone keeps what is given", () => {
    expect(inCopenhagen({ date: "2030-07-15", time: "12:00:00" }, "UTC")).toEqual({ date: "2030-07-15", time: "14:00" });
    expect(inCopenhagen({ date: "2030-07-15", time: null }, "UTC")).toEqual({ date: "2030-07-15", time: null });
    expect(inCopenhagen({ date: "2030-07-15", time: "12:00:00" }, "Nowhere/Else")).toEqual({ date: "2030-07-15", time: "12:00" });
  });
});
