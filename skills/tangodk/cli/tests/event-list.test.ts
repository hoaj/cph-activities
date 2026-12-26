import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { readCalendar } from "../src/lib/calendar";
import { hoursOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const run = async (body: string, args: Record<string, unknown>) => {
  const f = fakeFetch(() => html(body));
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

// The markup of the calendar, as captured: weeks of seven days, a day two columns wide. 2030-12-16 is a Monday.
const DAYS = ["2030-12-16", "2030-12-17", "2030-12-18", "2030-12-19", "2030-12-20", "2030-12-21", "2030-12-22"];
const NEXT = ["2030-12-23", "2030-12-24", "2030-12-25", "2030-12-26", "2030-12-27", "2030-12-28", "2030-12-29"];
type E = { title: string; time?: string | null; kind?: string; id?: number | null; href?: string };
const event = ({ title, time = "19:00 - 23:30", kind = "Milonga", id = 7001, href }: E) =>
  `<div class="CalEvent c_${kind} has_details"  style="">${time ? `<div class="TimeLabel">${time}</div>` : ""}` +
  (href ? `<a href="${href}" target="_blank" rel="nofollow" style="">${title}</a>` : `<div class="EventLink"><a href="JavaScript:PopupWindow ('tangodk_mil_kbh', '2030/12/16', '${id}', '', '350', '400')" title="click for details" style="">${title}</a></div>`) +
  `</div>`;
const cell = (events: E[] = [], rowspan = 1) => `<td class="Day" rowspan="${rowspan}" height="80" colspan="2" valign="top"> <div >${events.map(event).join("") || "&nbsp;"}</div></td>`;
const banner = (e: E, days: number) => `<td  colspan="${days * 2}"><table border="0"><tr><td class="Bannered" align="center">${event(e)}</td></tr></table></td>`;
const header = (days: string[]) =>
  `<tr class="DayHeaderRow">${days.map((d) => `<td class="DayHeader"  colspan="2"><span class="DayNumber"><a href="https://www.brownbearsw.com/cal/tangodk_mil_kbh?Op=ShowDay;Date=${d}">${Number(d.slice(8))}</a></span></td>`).join("")}</tr>`;
const row = (cells: string[]) => `<tr class="DayRow">${cells.join("")}</tr>`;
const table = (rows: string[], zone = "Europe/Copenhagen") =>
  `<!DOCTYPE html><html><body><table class="CalBlock"><tr class="WeekHeader"><th colspan="2">Monday</th></tr>${rows.join("")}</table><span id="-tz-trigger" class="tz-label">${zone}</span></body></html>`;
/** Two weeks, with the entries of the days given. */
const page = (on: Record<string, E[]>) => table([header(DAYS), row(DAYS.map((d) => cell(on[d]))), header(NEXT), row(NEXT.map((d) => cell(on[d])))]);
const PERIOD = { from: "2030-12-16", to: "2030-12-29" };
const titles = (out: any) => out.events.map((e: any) => `${e.date} ${e.title}`);

describe("event list", () => {
  test("reads an entry into a row with one load of the plain page, saying what it is", async () => {
    const { out, calls } = await run(page({ "2030-12-21": [{ title: "Taba Tango Milonga", time: "19:00 - 23:59" }] }), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://www.brownbearsw.com/cal/tangodk_mil_kbh"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0, shownTo: "2030-12-29", unplaced: [] });
    expect(out.events).toEqual([
      {
        id: "7001-2030-12-21",
        title: "Taba Tango Milonga",
        kind: "milonga",
        date: "2030-12-21",
        time: "19:00",
        endTime: "23:59",
        venue: "Kedelhallen",
        address: "Nyelandsvej 75C, 2000 Frederiksberg",
        area: "kbh",
        priceDKK: null,
        free: null,
        priceText: null,
        soldOut: null,
        cancelled: false,
        url: "https://www.brownbearsw.com/cal/tangodk_mil_kbh?Op=PopupWindow&CalendarName=tangodk_mil_kbh&Date=2030/12/21&ID=7001",
        ticketUrl: null,
        description: null,
      },
    ]);
  });

  test("a practica that links to its organiser, over two lines and with no id of its own", async () => {
    const { out } = await run(page({ "2030-12-22": [{ title: "Tangoforeningens<br>practicaer", time: "15:00 - 18:00", kind: "practica", href: "https://planted.example/practica" }] }), PERIOD);
    expect(out.events[0]).toMatchObject({ id: "planted-example-practica-2030-12-22", title: "Tangoforeningens practicaer", kind: "practica", venue: "Vesterbro Ny Skole, Multihallen", url: "https://planted.example/practica" });
  });

  test("two on one day, and one series on two days, are rows of their own; soonest first", async () => {
    const taba = (time: string) => ({ title: "Taba Tango", time });
    const { out } = await run(page({ "2030-12-21": [taba("20:00 - 23:00"), taba("15:00 - 17:00")], "2030-12-28": [taba("20:00 - 23:00")] }), PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["7001-2030-12-21-1500", "7001-2030-12-21", "7001-2030-12-28"]);
  });

  test("an evening past midnight is a banner over two days: its first day is its date, also over a week's end", async () => {
    const taba: E = { title: "Taba Tango", time: "20:00 - 01:00" };
    const inWeek = table([header(DAYS), row([cell([], 2), cell([], 2), cell([], 2), cell([], 2), cell([], 2), banner(taba, 2)]), row([cell([{ title: "Tangoamor", id: 7002 }]), cell()]), header(NEXT), row(NEXT.map(() => cell()))]);
    expect(titles((await run(inWeek, PERIOD)).out)).toEqual(["2030-12-21 Tangoamor", "2030-12-21 Taba Tango"]);
    const overEnd = table([header(DAYS), row([...DAYS.slice(1).map(() => cell()), banner(taba, 1)]), header(NEXT), row([banner(taba, 1), ...NEXT.slice(1).map(() => cell())])]);
    expect(titles((await run(overEnd, PERIOD)).out)).toEqual(["2030-12-22 Taba Tango"]);
    // the page's first Monday shows the end of the Sunday before it
    const before = table([header(DAYS), row([banner(taba, 1), ...DAYS.slice(1).map(() => cell())])]);
    expect((await run(before, { from: "2030-12-16", to: "2030-12-22" })).out).toMatchObject({ events: [], complete: true });
  });

  test("cancelled ones come only with --include-cancelled, without hours; a full one is sold out", async () => {
    const body = page({ "2030-12-22": [{ title: "Tangoforeningens<br>practica - aflyst", time: null, kind: "aflyst" }, { title: "Taba Tango", kind: "overtegnet" }] });
    expect((await run(body, PERIOD)).out.events).toMatchObject([{ title: "Taba Tango", soldOut: true, cancelled: false }]);
    const all = (await run(body, { ...PERIOD, includeCancelled: true })).out;
    expect(all).toMatchObject({ complete: true, total: 2 });
    expect(all.events[1]).toMatchObject({ id: "7001-2030-12-22", title: "Tangoforeningens practica", kind: "practica", time: null, cancelled: true });
  });

  test("an evening keeps its id when it is cancelled, though its hours go and its name changes", async () => {
    const href = "https://planted.example/?page_id=1";
    const id = async (e: E) => (await run(page({ "2030-12-22": [{ ...e, href }] }), { ...PERIOD, includeCancelled: true })).out.events[0].id;
    expect(await id({ title: "Tangoforeningens<br>practicaer", kind: "practica" })).toBe(await id({ title: "Tangoforeningens<br>practica - aflyst", time: null, kind: "aflyst" }));
  });

  test("two evenings at one hour that link to one page are both rows", async () => {
    const href = "https://planted.example/";
    const { out } = await run(page({ "2030-12-21": [{ title: "Taba Tango", href }, { title: "Tangoamor", href }, { title: "Tangoamor", href }] }), PERIOD);
    expect(titles(out)).toEqual(["2030-12-21 Taba Tango", "2030-12-21 Tangoamor"]);
    expect(new Set(out.events.map((e: any) => e.id)).size).toBe(2);
  });

  test("other towns, lessons, notices without hours and members' evenings are left out", async () => {
    const { out } = await run(
      page({
        "2030-12-20": [{ title: "ROSKILDE<br>Tangoforeningens practica" }, { title: "KØGE<br>Milonga" }, { title: "MALMØ<br>Planted" }, { title: "Baila el Tango" }, { title: "Tangonord Practica" }],
        "2030-12-21": [{ title: "Workshop i Kuppelsalen", kind: "workshop_idag" }, { title: "Workshop hos Tango Urquiza", kind: "spec_arrangement" }, { title: "Taba intro", kind: "introduktion" }, { title: "Planted holdplan", time: null, kind: "spec_arrangement" }, { title: "Taba Medlemsmilonga" }],
      }),
      PERIOD,
    );
    expect(out).toMatchObject({ events: [], complete: true, unreadable: 0, unplaced: [] });
  });

  test("--city: Copenhagen unless asked, each row's area; a city whose evenings the CLI does not know is refused", async () => {
    const body = page({ "2030-12-21": [{ title: "Taba Tango" }, { title: "SVENDBORG<br>Planted Milonga" }] });
    const { out } = await run(body, { ...PERIOD, city: "kbh" });
    expect(out.events.map((e: any) => [e.title, e.area])).toEqual([["Taba Tango", "kbh"]]);
    expect(out).toEqual((await run(body, PERIOD)).out);
    expect((eventList.args as any).safeParse({ city: "svendborg" }).success).toBe(false);
  });

  test("an evening whose place is not known is named, once, and is no row; the rows are complete without it", async () => {
    const body = page({ "2030-12-18": [{ title: "Planted Social" }], "2030-12-25": [{ title: "Planted Social" }] });
    expect((await run(body, PERIOD)).out).toMatchObject({ events: [], unplaced: ["Planted Social"], unreadable: 0, complete: true });
    expect((await run(body, { from: "2030-12-19", to: "2030-12-20" })).out).toMatchObject({ unplaced: [], complete: true });
  });

  test("not complete: hours that cannot be read, the limit, today, and days past the page", async () => {
    const taba = { title: "Taba Tango" };
    const body = page({ "2030-12-20": [taba, { ...taba, id: 7002 }] });
    expect((await run(page({ "2030-12-20": [taba, { ...taba, time: "aften" }] }), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page({ "2030-12-20": [{ ...taba, time: null }] }), PERIOD)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    expect((await run(body, PERIOD)).out).toMatchObject({ total: 2, complete: true });
    expect((await run(body, { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(body, { to: "2030-12-29" })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(body, { ...PERIOD, to: "2030-12-30" })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(body, { from: "2030-12-15", to: "2030-12-20" })).out).toMatchObject({ complete: false });
  });

  test("--query searches the title, the kind and the venue", async () => {
    const body = page({ "2030-12-20": [{ title: "Tangoamor Milonga" }], "2030-12-22": [{ title: "Tangoforeningens practica", kind: "practica" }] });
    expect(titles((await run(body, { ...PERIOD, query: "PRACTICA" })).out)).toEqual(["2030-12-22 Tangoforeningens practica"]);
    expect(titles((await run(body, { ...PERIOD, query: "dansekapellet milonga" })).out)).toEqual(["2030-12-20 Tangoamor Milonga"]);
  });

  test("a page without the table, a table laid out another way, or hours of another time zone, is Drift", async () => {
    const drift = async (body: string) => (await failure(run(body, PERIOD))).kind;
    expect(await drift("<!doctype html><html><body><p>New design</p></body></html>")).toBe("drift");
    expect(await drift(table([]))).toBe("drift");
    expect(await drift(table([header(DAYS), row(DAYS.slice(1).map(() => cell()))]))).toBe("drift");
    expect(await drift(table([header(DAYS.slice(1)), row(DAYS.map(() => cell()))]))).toBe("drift");
    expect(await drift(table([header(DAYS), row(DAYS.map(() => cell()))], "America/New_York"))).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page({}), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(hoursOf("9:30 - 12:00")).toEqual({ time: "09:30", endTime: "12:00" });
  expect(hoursOf("21:00")).toEqual({ time: "21:00", endTime: null });
  expect([hoursOf("25:00 - 26:00"), hoursOf("aften"), hoursOf(null)]).toEqual([null, null, null]);
  expect(statusOf("Practica -aflyst")).toEqual({ title: "Practica", cancelled: true });
  expect(statusOf("Taba Tango aflyses")).toEqual({ title: "Taba Tango", cancelled: true });
  expect(statusOf("AFLYST: Taba Tango")).toEqual({ title: "Taba Tango", cancelled: true });
  expect(statusOf("Taba Tango")).toEqual({ title: "Taba Tango", cancelled: false });
  expect(readCalendar([])).toBeNull();
});
