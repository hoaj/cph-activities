import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listEvents from "../src/operations/listEvents";
import { dateOf, priceOf, statusOf, timeOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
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

// The calendar has no year, so what is planted is dated from today.
const DAY = 86_400_000;
const iso = (inDays: number) => new Date(Date.now() + inDays * DAY).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const part = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

type E = { date?: string; weekday?: string; time?: string; slug?: string; title?: string; text?: string; price?: string; ticket?: string };
// The markup of an event in the calendar, as captured.
const event = (e: E) => {
  const date = e.date ?? iso(30);
  return `<div class="row up-event-item"> <div class="col-md-2"> <div class="ebm-event-date"> <div class="ebm-event-daytxt">${e.weekday ?? part(date, { weekday: "short" })}</div> <div class="ebm-event-day">${Number(date.slice(8))}</div> <div class="ebm-event-month">${part(date, { month: "short" }).slice(0, 3)}</div> <div class="ebm-event-time">${e.time ?? "21:00"}</div> </div> </div>
  <div class="col-md-10"> <a class="url ebm-event-link" href="/comming-events/${e.slug ?? "planted-band-3"}"> <img src="/x.jpg" alt="x" class="ebm-event-thumb">
    ${e.title ?? "PLANTED BAND"} </a> <br /> <span class="ebm-event-short-description">${e.text ?? "<p><em>A planted line</em></p>"}</span>
    <div class="ebm-event-price-container"><span class="ebm-event-price">${e.price ?? "Free entry"}</span></div>
    <div class="youtube_button"> <a target="_blank" href="https://www.youtube.com/watch?v=planted"></a> </div>
    ${e.ticket ? `<div class="ticket_button"> <a title="Buy Ticket" target="_blank" href="${e.ticket}"></a> </div>` : ""} </div> </div>`;
};
const page = (events: E[]) => `<!doctype html><html><body><div class="ebm-upcoming-events ebm-upcoming-events-improved">${events.map(event).join("")}</div></body></html>`;
const PERIOD = { from: iso(1), to: iso(60) };

describe("event list", () => {
  test("reads an event into a row with one plain load of the calendar", async () => {
    const { out, calls } = await run(page([{}]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://mojo.dk/calendar"]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: `planted-band-3-${iso(30)}`,
        title: "PLANTED BAND",
        date: iso(30),
        time: "21:00",
        venue: "Mojo Blues Bar",
        address: "Løngangstræde 21C, 1468 København K",
        area: "cph",
        priceDKK: 0,
        free: true,
        priceText: "Free entry",
        soldOut: null,
        cancelled: false,
        url: "https://mojo.dk/comming-events/planted-band-3",
        ticketUrl: null,
        description: "A planted line",
      },
    ]);
  });

  test("a paid, sold-out concert: the price, the ticket link and the title without the status", async () => {
    const { out } = await run(page([{ title: "Planted Trio (USA) &#8211; UDSOLGT", price: "250,-", ticket: "https://tikkio.example/events/1 ", text: "" }]), PERIOD);
    expect(out.events[0]).toMatchObject({ title: "Planted Trio (USA)", priceDKK: 250, free: false, soldOut: true, ticketUrl: "https://tikkio.example/events/1", description: null });
  });

  test("soonest first, only the period's, and cancelled ones only with --include-cancelled", async () => {
    const body = page([{ date: iso(9), slug: "late" }, { date: iso(5), slug: "b", time: "23:00", title: "B" }, { date: iso(5), slug: "a", time: "19.00", title: "A" }, { date: iso(5), slug: "c", title: "AFLYST: C" }]);
    const titles = async (a: object) => (await run(body, { from: iso(5), ...a })).out.events.map((e: any) => [e.title, e.time, e.cancelled]);
    expect(await titles({})).toEqual([["A", "19:00", false], ["B", "23:00", false]]);
    expect(await titles({ includeCancelled: true })).toEqual([["A", "19:00", false], ["C", "21:00", true], ["B", "23:00", false]]);
  });

  test("--query searches the title and the line", async () => {
    const body = page([{ slug: "a", title: "A", text: "Café jazz" }, { slug: "b", title: "B" }]);
    expect((await run(body, { ...PERIOD, query: "cafe JAZZ" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: an unreadable entry, the limit, and a period with today in it", async () => {
    expect((await run(page([{}, { weekday: "", slug: "b" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { slug: "b" }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{}]), { from: iso(0), to: iso(60) })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty calendar is an empty list; one that is gone, or none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ weekday: "" }, { weekday: "?" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("the year is the one whose weekday fits", () => {
    expect(dateOf({ weekday: 0, day: 20, month: 12 }, "2026-12-20")).toBe("2026-12-20");
    expect(dateOf({ weekday: 5, day: 1, month: 1 }, "2026-12-20")).toBe("2027-01-01");
    expect(dateOf({ weekday: 4, day: 31, month: 12 }, "2027-01-02")).toBe("2026-12-31");
    // a leap day is in no other year near it
    expect(dateOf({ weekday: 2, day: 29, month: 2 }, "2027-12-20")).toBe("2028-02-29");
    expect(dateOf({ weekday: 3, day: 20, month: 12 }, "2026-12-20")).toBe(null);
  });

  test("prices, times and status words", () => {
    expect(priceOf("1.000,-")).toMatchObject({ priceDKK: 1000, free: false });
    expect([priceOf("130.00 kr").priceDKK, priceOf("130,00 kr.").priceDKK, priceOf("0,-").free, priceOf("1 000,-").free]).toEqual([130, 130, true, null]);
    expect(priceOf("Ring til baren")).toEqual({ priceDKK: null, free: null, priceText: "Ring til baren" });
    expect(priceOf(null)).toEqual({ priceDKK: null, free: null, priceText: null });
    expect([timeOf("21:00"), timeOf("9.30"), timeOf("25:00"), timeOf("TBA")]).toEqual(["21:00", "09:30", null, null]);
    expect(statusOf("Aflyste drømme")).toEqual({ title: "Aflyste drømme", soldOut: null, cancelled: false });
    expect(statusOf("Sold Out Band")).toEqual({ title: "Sold Out Band", soldOut: null, cancelled: false });
  });

  test("the Contract asks only for the calendar page", () => {
    expect(listEvents.rest).toEqual({ method: "GET", path: "/calendar" });
  });
});
