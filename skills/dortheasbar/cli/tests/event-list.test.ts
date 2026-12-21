import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { hoursOf, inKommunerne, monthsOf, placeOf, plain, priceOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const ORIGIN = "https://billetter.dortheasbar.dk";
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

type E = { slug?: string; name?: string; time?: string; continued?: boolean; location?: string; reason?: string; subevent?: number };
// An event on a day of the organiser's calendar widget, as captured.
const event = (e: E = {}) => ({
  name: e.name ?? "Planted popquiz",
  time: e.time ?? "19:00 – 21:00",
  continued: e.continued ?? false,
  location: e.location ?? "Utterslevtorv 6, copenhagen",
  date_range: "22. december 2030 19:00 – 21:00",
  availability: { color: "green", text: "Køb nu", reason: e.reason ?? "ok" },
  event_url: `${ORIGIN}/${e.slug ?? "popquiz-99"}/`,
  subevent: e.subevent ?? null,
});
/** One month's calendar: its days, each with the events given for it. */
const calendar = (month: string, days: Record<string, unknown[]> = {}) => ({
  list_type: "calendar",
  meta_filter_fields: [],
  date: `${month}-01`,
  weeks: [
    [null, ...Array.from({ length: 28 }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`).map((date) => ({ day: Number(date.slice(8)), date, events: days[date] ?? [] }))],
  ],
});
type T = { text?: string | null; items?: { name: string; gross?: string; variations?: string[] }[] };
// An event's own ticket widget, as captured.
const tickets = (t: T = {}) => ({
  target_url: `${ORIGIN}/popquiz-99/`,
  subevent: null,
  currency: "DKK",
  error: null,
  name: "Planted popquiz",
  frontpage_text: t.text === undefined ? "<p>Hold på 6 &amp; præmier</p>" : t.text,
  location: "<p>Utterslevtorv 6, copenhagen</p>",
  items_by_category: [
    {
      id: null,
      name: null,
      items: (t.items ?? [{ name: "Tilmeld dit hold", gross: "25.00" }]).map((i, n) => ({
        id: n + 1,
        name: i.name,
        has_variations: !!i.variations,
        price: { gross: i.gross ?? "0.00", net: "0.00" },
        avail: [100, null],
        variations: (i.variations ?? []).map((g, k) => ({ id: k, value: `Variant ${k}`, price: { gross: g } })),
      })),
    },
  ],
});

type Answers = { months?: Record<string, unknown>; events?: Record<string, unknown> };
const run = async (a: Answers, args: Record<string, unknown>) => {
  const f = fakeFetch((r) => {
    const u = new URL(r.url);
    if (u.pathname === "/widget/product_list") return json(a.months?.[u.searchParams.get("date") ?? ""] ?? calendar(u.searchParams.get("date")!));
    return json(a.events?.[u.pathname.split("/")[1]!] ?? tickets());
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
const DEC = "2030-12";
const PERIOD = { from: "2030-12-01", to: "2030-12-28" };
const on = (days: Record<string, unknown[]>, events?: Record<string, unknown>): Answers => ({ months: { [DEC]: calendar(DEC, days) }, events });

describe("event list", () => {
  test("reads an event into a row: the month's calendar, then the event's own widget, with an honest user-agent", async () => {
    const { out, calls } = await run(on({ "2030-12-22": [event()] }), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ["GET", `${ORIGIN}/widget/product_list?style=calendar&date=2030-12`],
      ["GET", `${ORIGIN}/popquiz-99/widget/product_list`],
    ]);
    expect(calls.every((c) => c.headers["user-agent"] === "cph-activities (+https://github.com/hoaj/cph-activities)")).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "popquiz-99-2030-12-22-1900",
        title: "Planted popquiz",
        date: "2030-12-22",
        time: "19:00",
        endTime: "21:00",
        venue: "Dorthea's Bar",
        address: "Utterslev Torv 6, 2400 København NV",
        area: "cph",
        priceDKK: 25,
        free: false,
        priceText: "25 kr.",
        soldOut: null,
        cancelled: false,
        url: `${ORIGIN}/popquiz-99/`,
        ticketUrl: `${ORIGIN}/popquiz-99/`,
        description: "Hold på 6 & præmier",
      },
    ]);
  });

  test("two times on one day are two rows, soonest first; a period over two months reads both", async () => {
    const months = {
      [DEC]: calendar(DEC, { "2030-12-22": [event({ time: "21:00 – 23:00" }), event()], "2030-12-27": [event({ slug: "banko-1", name: "Banko!" })] }),
      "2031-01": calendar("2031-01", { "2031-01-03": [event({ slug: "bogklub-1", name: "Bogklub" })], "2031-01-09": [event({ slug: "late" })] }),
    };
    const { out, calls } = await run({ months }, { from: "2030-12-20", to: "2031-01-05" });
    expect(out.events.map((e: any) => e.id)).toEqual(["popquiz-99-2030-12-22-1900", "popquiz-99-2030-12-22-2100", "banko-1-2030-12-27-1900", "bogklub-1-2031-01-03-1900"]);
    expect(calls.filter((c) => c.url.includes("/widget/product_list?style=calendar")).map((c) => c.url.slice(-7))).toEqual(["2030-12", "2031-01"]);
  });

  test("an event in a series asks its date's widget; a day an event only continues on is no row", async () => {
    const { out, calls } = await run(on({ "2030-12-22": [event({ subevent: 7 })], "2030-12-23": [event({ subevent: 7, continued: true })] }), PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["popquiz-99-7-2030-12-22-1900"]);
    expect(calls[1]!.url).toBe(`${ORIGIN}/popquiz-99/widget/product_list?subevent=7`);
  });

  test("sold out and on the waiting list are sold out; a cancelled one only with --include-cancelled", async () => {
    const days = { "2030-12-22": [event({ reason: "waitinglist" }), event({ slug: "b", reason: "soldout", time: "20:00" }), event({ slug: "c", name: "AFLYST: Musikquiz", time: "21:00" })] };
    const { out } = await run(on(days), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.soldOut])).toEqual([["popquiz-99-2030-12-22-1900", true], ["b-2030-12-22-2000", true]]);
    expect((await run(on(days), { ...PERIOD, includeCancelled: true })).out.events[2]).toMatchObject({ title: "Musikquiz", cancelled: true, soldOut: null });
  });

  test("prices: a free sign-up is free, several prices are a range, a member price is left out", async () => {
    const events = {
      a: tickets({ items: [{ name: "Gratis billet", gross: "0.00" }] }),
      b: tickets({ items: [{ name: "Voksen", gross: "50.00" }, { name: "Barn", gross: "25.00" }] }),
      c: tickets({ items: [{ name: "Billet", gross: "60.00" }, { name: "Medlemspris", gross: "40.00" }] }),
      d: tickets({ items: [{ name: "Plads", variations: ["30.00", "37.50"] }] }),
      e: tickets({ items: [{ name: "Medlem", gross: "50.00" }, { name: "Ikke-medlem", gross: "100.00" }] }),
    };
    const days = { "2030-12-22": ["a", "b", "c", "d", "e"].map((slug, i) => event({ slug, time: `1${i}:00` })) };
    const { out } = await run(on(days, events), PERIOD);
    expect(out.events.map((e: any) => [e.priceDKK, e.free, e.priceText])).toEqual([
      [0, true, "Gratis"],
      [null, false, "25–50 kr."],
      [60, false, "60 kr."],
      [null, false, "30–37,50 kr."],
      // a non-member ticket is open to anyone
      [100, false, "100 kr."],
    ]);
  });

  test("an event for members only, and one outside the kommuner, are left out", async () => {
    const events = {
      m: tickets({ items: [{ name: "Medlemsbillet", gross: "0.00" }] }),
      t: tickets({ text: "<p>Kun for medlemmer af foreningen</p>" }),
    };
    const days = {
      "2030-12-22": [
        event({ slug: "m", time: "10:00" }),
        event({ slug: "t", time: "11:00" }),
        event({ slug: "n", name: "Medlemsaften", time: "12:00" }),
        event({ slug: "k", location: "Kastrup Strandpark\r\n2770 Kastrup", time: "13:00" }),
        event({ slug: "f", location: "Planted Hal\r\nPlantevej 1\r\n2000 Frederiksberg", time: "14:00" }),
      ],
    };
    const { out } = await run(on(days, events), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.venue, e.address])).toEqual([["f-2030-12-22-1400", "Planted Hal", "Planted Hal, Plantevej 1, 2000 Frederiksberg"]]);
  });

  test("--query searches the title", async () => {
    const days = { "2030-12-22": [event({ slug: "a", name: "Musikquiz" }), event({ slug: "b", name: "Bogklub", time: "20:00" })] };
    expect((await run(on(days), { ...PERIOD, query: "MUSIK" })).out.events.map((e: any) => e.title)).toEqual(["Musikquiz"]);
  });

  test("not complete: an event that cannot be read, the limit, and a period with today in it", async () => {
    const bad = { ...event({ slug: "x" }), event_url: "https://elsewhere.example/x/" };
    expect((await run(on({ "2030-12-22": [event(), bad] }), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(on({ "2030-12-22": [event(), event({ name: " " })] }), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one outside the period says nothing about it
    expect((await run(on({ "2030-12-22": [event()], "2030-12-28": [bad] }), { from: "2030-12-01", to: "2030-12-27" })).out).toMatchObject({ unreadable: 0, complete: true });
    const two = await run(on({ "2030-12-22": [event(), event({ slug: "b", time: "20:00" })] }), { ...PERIOD, limit: 1 });
    expect(two.out).toMatchObject({ total: 2, complete: false });
    expect(two.out.events).toHaveLength(1);
    expect(two.calls).toHaveLength(2);
    const now = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    expect((await run({}, { from: now })).out).toMatchObject({ complete: false });
  });

  test("an empty month is an empty list; an answer of another shape, or one none of which can be read, is Drift", async () => {
    expect((await run(on({}), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ months: { [DEC]: { list_type: "list", events: [] } } }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ months: { [DEC]: { weeks: [] } } }, PERIOD))).kind).toBe("drift");
    const unreadable = { ...event(), event_url: "/popquiz-99/" };
    expect((await failure(run(on({ "2030-12-22": [unreadable] }), PERIOD))).kind).toBe("drift");
    expect((await failure(run(on({ "2030-12-22": [event()] }, { "popquiz-99": { error: "Not found" } }), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run({}, { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
    expect((await failure(run({}, { from: "2030-12-01", to: "2031-03-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("hours, months, text and status words", () => {
    expect(hoursOf("19:30 – 21:30")).toEqual({ time: "19:30", endTime: "21:30" });
    expect(hoursOf("9.00")).toEqual({ time: "09:00", endTime: null });
    expect(hoursOf("")).toEqual({ time: null, endTime: null });
    expect(monthsOf("2030-12-20", "2031-01-03")).toEqual(["2030-12", "2031-01"]);
    expect(monthsOf("2030-12-20", "2030-12-20")).toEqual(["2030-12"]);
    expect(plain("<p>J&amp;K&#8217;s<br>\n værk</p>")).toBe("J&K’s værk");
    expect(statusOf("Musikquiz – UDSOLGT")).toEqual({ title: "Musikquiz", soldOut: true, cancelled: false });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
  });

  test("places: the bar however its address is written; postcodes in and outside the kommuner", () => {
    for (const l of ["Utterslevtorv 6, copenhagen", "Utterslev Torv 6\r\n2400 København NV", "", null]) expect(placeOf(l)).toEqual({ venue: "Dorthea's Bar", address: "Utterslev Torv 6, 2400 København NV" });
    expect(placeOf("Amager Strandpark\r\n2300 København S")).toEqual({ venue: "Amager Strandpark", address: "Amager Strandpark, 2300 København S" });
    expect(placeOf("Dragør Havn\r\n2791 Dragør")).toBe(null);
    expect(placeOf("Nørrebrogade 1, 2200 København N")).toEqual({ venue: "Nørrebrogade 1, 2200 København N", address: "Nørrebrogade 1, 2200 København N" });
    expect(placeOf("Kastrup Strandpark, 2770 Kastrup")).toBe(null);
    expect([1000, 2000, 2300, 2450, 2500, 2700, 2720].every(inKommunerne)).toBe(true);
    expect([999, 2600, 2770, 2791].some(inKommunerne)).toBe(false);
  });

  test("a price with no tickets is unknown", () => {
    expect(priceOf({ items_by_category: [] })).toEqual({ priceDKK: null, free: null, priceText: null });
  });
});
