import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dateOf, isMatch, priceOf, statusOf, timeOf, withDates } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
/** Answers the Live Music filter with `music` and the Events filter with `events`. */
const run = async (events: string, args: Record<string, unknown>, music = page([], "Live Music")) => {
  const f = fakeFetch((r) => html(new URL(r.url).searchParams.get("show") === "80" ? music : events));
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

type E = { month?: string; day?: string; weekday?: string; title?: string; time?: string; text?: string };
// The markup of an item on the events page, as captured: the month and the day stand only on the first item of each.
const event = (e: E) =>
  `<div class="globe-item event">${e.month ? `<div class="globe-item-header month-label">${e.month}</div>` : ""}${e.day ? `<div class="globe-item-header day-label"> ${e.day}<span class="pull-right">${e.weekday}</span></div>` : ""}<div class="globe-item-header">${e.title ?? "PLANTED QUIZ"}</div><div class="globe-item-meta"><div class="pull-right"><span class="starts"><span class="time">${e.time ?? "19:15"}</span></span></div></div>${e.text === undefined ? "" : `<div class="globe-item-description">${e.text}</div>`}</div>`;
const page = (events: E[], filter = "Events") => `<!doctype html><html><body><aside id="page-list-all-events"><div class="widget-title">All Upcoming Events</div><div class="widget-inside">
  <div id="filter-listed-items"><div class="list-filter">Filter events:</div><div class="list-filter"><a href="/events/">All</a></div><div class="list-filter current-item"><span>${filter}</span></div></div>
  ${events.map(event).join("") || "<p>No events found.</p>"}</div></aside></body></html>`;
// 22 December 2030 is a Sunday
const DAY = { month: "2030 December", day: "December 22nd", weekday: "Sunday" };
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const QUIZ = "<p>1st Prize 1200kr<br />\nRollover 1500 kr</p>\n<p>MAX 5 PER TEAM<br />\n50 KR CASH PER PERSON</p>";

describe("event list", () => {
  test("reads an item into a row, with one load each of the page's Events and Live Music, saying what it is", async () => {
    const { out, calls } = await run(page([{ ...DAY, text: QUIZ }]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://www.the-globe.dk/events/?show=80", "https://www.the-globe.dk/events/?show=82"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "2030-12-22-1915-planted-quiz",
        title: "PLANTED QUIZ",
        category: "Events",
        date: "2030-12-22",
        time: "19:15",
        endTime: null,
        venue: "The Globe Irish Pub",
        address: "Nørregade 43-45, 1165 København K",
        area: "cph",
        priceDKK: 50,
        free: false,
        priceText: "50 KR CASH PER PERSON",
        soldOut: null,
        cancelled: false,
        url: "https://www.the-globe.dk/events/",
        ticketUrl: null,
        description: "1st Prize 1200kr\nRollover 1500 kr\nMAX 5 PER TEAM\n50 KR CASH PER PERSON",
      },
    ]);
  });

  test("an item with no day of its own is on the day above it; two starts on one day are two rows", async () => {
    const { out } = await run(page([DAY, { time: "21:30" }, { day: "December 23rd", weekday: "Monday" }]), PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["2030-12-22-1915-planted-quiz", "2030-12-22-2130-planted-quiz", "2030-12-23-1915-planted-quiz"]);
  });

  test("live music joins the events, soonest first, and an item under both filters is one row", async () => {
    const music = page([{ ...DAY, title: "Planted Band", time: "18:00", text: "<p>Free entry!</p>" }, { title: "Both" }], "Live Music");
    const { out } = await run(page([{ ...DAY, title: "Both" }]), PERIOD, music);
    expect(out.events.map((e: any) => [e.title, e.category, e.free, e.description])).toEqual([["Planted Band", "Live Music", true, "Free entry!"], ["Both", "Live Music", null, null]]);
  });

  test("a match on the screens is left out when it is filed under Events, and the item after it keeps its day", async () => {
    const { out } = await run(page([{ ...DAY, title: "Planted FC Vs Other United" }, {}]), PERIOD);
    expect(out).toMatchObject({ total: 1, complete: true, events: [{ title: "PLANTED QUIZ", date: "2030-12-22" }] });
  });

  test("sold out leaves the title, cancelled ones come only with --include-cancelled", async () => {
    const body = page([{ ...DAY, title: "A &#8211; SOLD OUT" }, { title: "CANCELLED: B" }]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["A", true, false], ["B", null, true]]);
  });

  test("only the period's, and --query searches the title, the category and the text", async () => {
    const body = page([{ ...DAY, title: "One", text: "<p>Planted words</p>" }, { title: "Two" }, { month: "2031 January", day: "January 2nd", weekday: "Thursday", title: "Next year" }]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["One", "Two"]);
    expect((await run(body, { ...PERIOD, query: "WORDS one" })).out.events.map((e: any) => e.title)).toEqual(["One"]);
  });

  test("not complete: an unreadable item of the period, the limit, and a period with today in it", async () => {
    expect((await run(page([DAY, { title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // the weekday does not fit the date: that item, and the one under it, have no day
    expect((await run(page([DAY, { day: "December 23rd", weekday: "Friday" }, {}]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 2, complete: false });
    expect((await run(page([DAY, { month: "2031 January", day: "January 2nd", weekday: "Thursday", title: "" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([DAY, { time: "21:30" }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([DAY]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty list is empty; a list that is gone, a filter the page no longer knows, or items none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    for (const body of [
      "<!doctype html><html><body><p>New design</p></body></html>",
      page([DAY], "Sports"),
      page([DAY]).replace(" current-item", ""),
      page([{ day: "22/12", weekday: "Sunday" }]),
      page([{ ...DAY, time: "" }, { time: "" }, { time: "" }]),
    ])
      expect((await failure(run(body, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a day's year is the one beside its month, else this year or the next, where the weekday fits", () => {
    expect(dateOf("January 7thThursday", "Thursday", [2026, 2027])).toBe("2027-01-07");
    expect([dateOf("January 7th", "Friday", [2026, 2027]), dateOf("February 30th", "Monday", [2026]), dateOf("Soon", null, [2026])]).toEqual([null, null, null]);
    const item = (e: object) => ({ month: null, day: null, weekday: null, title: "x", time: null, text: null, ...e });
    const list = [item({ month: "December", day: "December 21st", weekday: "Monday" }), item({}), item({ month: "2027 January", day: "January 7th", weekday: "Thursday" })];
    expect(withDates(list, "2026-12-21").map((d) => d.date)).toEqual(["2026-12-21", "2026-12-21", "2027-01-07"]);
  });

  test("the price is what coming costs, never a prize", () => {
    expect(priceOf(["1st Prize 1200kr", "50 KR CASH PER PERSON"])).toEqual({ priceDKK: 50, free: false, priceText: "50 KR CASH PER PERSON" });
    expect(priceOf(["1st Prize 1200kr", "Win 2 tickets worth 900 kr"])).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf(["Entry 100 kr, 50 kr before 20"])).toEqual({ priceDKK: null, free: false, priceText: "Entry 100 kr, 50 kr before 20" });
    expect(priceOf(["Tickets 1.200 kr"]).priceDKK).toBeNull();
    expect([priceOf(["Free entry"]).free, priceOf(["Free entry before 22"]).free]).toEqual([true, null]);
  });

  test("statuses, matches and times", () => {
    for (const t of ["Quiz (CANCELLED)", "QUIZ CANCELLED", "Cancelled Quiz", "Quiz **CANCELLED**", "CANCELLED!!! Quiz"])
      expect(statusOf(t)).toEqual({ title: expect.stringMatching(/^quiz$/i), soldOut: null, cancelled: true });
    expect(statusOf("QUIZ SOLD OUT")).toEqual({ title: "QUIZ", soldOut: true, cancelled: false });
    expect(statusOf("CANCELLED")).toEqual({ title: "CANCELLED", soldOut: null, cancelled: true });
    expect(statusOf("Uncancelled Quiz")).toMatchObject({ title: "Uncancelled Quiz", cancelled: false });
    expect([isMatch("Ulster vs Connacht"), isMatch("Italy Vs. Wales"), isMatch("Guinness Pub Quiz!"), isMatch(null)]).toEqual([true, true, false, false]);
    expect([timeOf("9:05"), timeOf("25:00"), timeOf(null)]).toEqual(["09:05", null, null]);
  });
});
