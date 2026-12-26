import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { hoursOf, leftOut, placeOf, plain, priceOf, statusOf, textOf } from "../src/lib/events";
import listEvents from "../src/operations/listEvents";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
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

const HALL = "Planted Allé 3A, 1823 Frederiksberg";
// An event in the page's JSON, as captured; `address` stands in the list only.
const event = ({ address, ...over }: Record<string, unknown> = {}) => ({
  address: address === undefined ? HALL : address,
  json: {
    id: 9001, kind: "event", title: "Planted Social Dance", special: false, cancelled: false, url: "https://swingshoes.dk/events/planted-social-2030-12-22/",
    venue: "Planted Hall", venues: ["Planted Hall"], when: "Sun 22 Dec, 19:30 - 22:00", fee: "Free", feeType: "free", dancing: "yes", dancingLabel: "Yes",
    genres: ["lindy-hop"], genreNames: ["Lindy hop"], comment: "## Hello\n\n**No class**, just [dancing](https://example.com).\n\n- Bring shoes", excerpt: "", attendance: [],
    organiser: "swingshoes", organiserLabel: "SwingShoes", hearted: false, organising: false, chore: false, date: "2030-12-22", ts: 1924198200, endTs: 1924207200, lat: 55.67, lng: 12.54,
    ...over,
  },
});
type E = ReturnType<typeof event>;
const page = (events: E[]) => `<!doctype html><html><body>
  <script type="application/json" class="ss-events-json">${JSON.stringify(events.map((e) => e.json))}</script>
  <script type="application/json" class="ss-events-cal-past-json">[]</script>
  <div class="ss-events-list">${events.map((e) => `<div class="ss-events-row" data-id="${e.json.id}"><h3 class="ss-events-row-title">x</h3>${e.address ? `<p class="ss-events-row-address ss-events-muted">${e.address}</p>` : ""}</div>`).join("")}</div></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const titles = (out: any) => out.events.map((e: any) => e.title);

describe("event list", () => {
  test("reads an event into a row with one load of the calendar, saying what it is", async () => {
    const { out, calls } = await run(page([event()]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://swingshoes.dk/events/"]]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "9001",
        title: "Planted Social Dance",
        kind: "dance",
        genres: ["Lindy hop"],
        organiser: "SwingShoes",
        date: "2030-12-22",
        // from the text shown, not from `ts`, which is an hour off
        time: "19:30",
        endTime: "22:00",
        venue: "Planted Hall",
        address: HALL,
        point: { lat: 55.67, lng: 12.54 },
        area: "kbh",
        priceDKK: 0,
        free: true,
        priceText: "Free",
        soldOut: null,
        cancelled: false,
        url: "https://swingshoes.dk/events/planted-social-2030-12-22/",
        ticketUrl: null,
        description: "Hello\nNo class, just dancing.\nBring shoes",
      },
    ]);
  });

  test("a concert, a paid party past midnight and a workshop with its shop page", async () => {
    const shop = "https://swingshoes.dk/product/planted-workshop/";
    const { out } = await run(
      page([
        event({ id: 1, title: "Planted Trio", dancing: "maybe", fee: "75 kr.", when: "Sun 22 Dec, 20:00" }),
        event({ id: 2, title: "Planted Party", fee: "From 150 DKK", when: "Sun 22 Dec, 21:00 - 02:00" }),
        event({ id: 3, title: "Planted Workshop", kind: "workshop", dancing: "no", fee: "275 DKK", when: "Sun 22 Dec, 11:00 - 14:00", url: shop }),
      ]),
      PERIOD,
    );
    expect(out.events).toMatchObject([
      { kind: "workshop", time: "11:00", priceDKK: 275, free: false, url: shop, ticketUrl: shop },
      { kind: "music", time: "20:00", endTime: null, priceDKK: 75, free: false, priceText: "75 kr." },
      { kind: "dance", time: "21:00", endTime: "02:00", priceDKK: 150, priceText: "From 150 DKK", ticketUrl: null },
    ]);
  });

  test("each date and each start is a row of its own, soonest first, only the period's", async () => {
    const { out } = await run(
      page([event({ id: 4, date: "2031-01-03" }), event({ id: 3, date: "2030-12-29" }), event({ id: 2, when: "Sun 22 Dec, 19:30 - 22:00" }), event({ id: 1, when: "Sun 22 Dec, 13:00 - 15:00" })]),
      PERIOD,
    );
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([["1", "2030-12-22", "13:00"], ["2", "2030-12-22", "19:30"], ["3", "2030-12-29", "19:30"]]);
  });

  test("an event entered twice is one row; two dances in two rooms of one house are two", async () => {
    const twice = [event({ id: 12, title: "Planted woogie Social dance", venue: `Another Hall, ${HALL}, Danmark`, address: null, lat: null, lng: null }), event({ id: 11, title: "Planted Woogie – Social Dance" })];
    expect((await run(page(twice), PERIOD)).out.events).toMatchObject([{ id: "11", venue: "Planted Hall" }]);
    // the organiser's name for it and SwingShoes', the one in the house, the other in its hall
    const renamed = [event({ id: 21, venue: "Hall, Planted House" }), event({ id: 22, title: "Monday Social", venue: "Planted House", genreNames: ["Lindy hop", "Swing"] })];
    expect((await run(page(renamed), PERIOD)).out.events).toMatchObject([{ id: "21" }]);
    const rooms = [event({ id: 31, title: "Fast Feet", venue: "Hall, Planted House", genreNames: ["Balboa"] }), event({ id: 32, title: "Blues", venue: "Lounge, Planted House", genreNames: ["Blues"] })];
    expect(titles((await run(page(rooms), PERIOD)).out)).toEqual(["Fast Feet", "Blues"]);
    // a cancelled one does not hide the other
    expect(titles((await run(page([event({ id: 1, cancelled: true }), event({ id: 2 })]), PERIOD)).out)).toHaveLength(1);
  });

  test("a sold-out one; a cancelled one only with --include-cancelled", async () => {
    const body = page([event({ id: 1, title: "SOLD OUT: Planted Party" }), event({ id: 2, title: "Blues", cancelled: true, when: "Sun 22 Dec, 20:00" }), event({ id: 3, title: "Shag – AFLYST", when: "Sun 22 Dec, 21:00" })]);
    const { out } = await run(body, PERIOD);
    expect(out.events).toMatchObject([{ title: "Planted Party", soldOut: true, cancelled: false }]);
    expect(out).toMatchObject({ total: 1, complete: true });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events.slice(1)).toMatchObject([{ title: "Blues", cancelled: true }, { title: "Shag", cancelled: true }]);
  });

  test("never a row: a meeting, what needs a membership, a course, and what is outside the two kommuner", async () => {
    const { out } = await run(
      page([
        event({ id: 1, title: "General Assembly for Planted" }),
        event({ id: 2, title: "Sunday Swing – Social Dance", venue: "Kulturhuset Indre By - Salen", address: "Planted Plads 3, 1359 København K" }),
        event({ id: 3, title: "Live party", comment: "* Price: DKK 150 + membership" }),
        event({ id: 4, kind: "course" }),
        event({ id: 5, address: "Planted Vej 1, 2900 Hellerup" }),
        event({ id: 6, address: "Planted Vej 18", lat: 55.7268, lng: 12.4388 }),
        event({ id: 7, title: "The one" }),
      ]),
      PERIOD,
    );
    expect(titles(out)).toEqual(["The one"]);
    expect(out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("--city: another city's events alone, by postcode; without one, a point outside it is outside", async () => {
    const body = page([
      event({ id: 1 }),
      event({ id: 2, title: "Planted Swing", address: "Planted Vej 1, 5700 Svendborg" }),
      event({ id: 3, address: "Planted Vej 2, 5900 Rudkøbing" }),
      event({ id: 4, address: "Planted Vej 18" }),
    ]);
    const { out } = await run(body, { ...PERIOD, city: "svendborg" });
    expect(out).toMatchObject({ total: 1, unreadable: 0, events: [{ title: "Planted Swing", area: "svendborg" }] });
    expect((await run(body, PERIOD)).out).toMatchObject({ unreadable: 1, events: [{ id: "1", area: "kbh" }] });
  });

  test("--query searches the title, the genres, the organiser, the venue and the text", async () => {
    const body = page([event({ id: 1, title: "A", genreNames: ["Balboa"], venue: "Café Planted" }), event({ id: 2, title: "B", when: "Sun 22 Dec, 13:00" })]);
    expect(titles((await run(body, { ...PERIOD, query: "cafe BALBOA shoes" })).out)).toEqual(["A"]);
  });

  test("not complete: an event of the period that cannot be read or placed, the limit, and a period with today in it", async () => {
    const other = { id: 2, when: "Sun 22 Dec, 13:00" };
    expect((await run(page([event(), event({ ...other, title: "" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([event(), event({ ...other, date: "soon" })]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([event(), event({ ...other, address: null, venue: "Somewhere" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([event(), event({ ...other, title: "", date: "2031-01-03" })]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([event(), event(other)]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([event()]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty calendar is an empty list; another page, another shape, or none of it readable is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    for (const body of [
      "<!doctype html><html><body><h1>Events</h1></body></html>",
      page([event({ date: "22/12/2030" })]),
      page([event({ when: "Sunday" })]),
      page([event({ address: null })]),
      page([event({ cancelled: undefined })]),
      page([event()]).replace("ss-events-list", "ss-list"),
    ])
      expect((await failure(run(body, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: free only when that is all it says", () => {
    expect(priceOf("Free")).toEqual({ priceDKK: 0, free: true, priceText: "Free" });
    expect(priceOf("1.250 kr.")).toMatchObject({ priceDKK: 1250, free: false });
    for (const text of ["Free for members", "100-150 kr.", "Donation"]) expect(priceOf(text)).toEqual({ priceDKK: null, free: null, priceText: text });
    expect(priceOf("")).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("a place: the address beside it, or the one written as the venue", () => {
    const at = { lat: null, lng: null };
    expect(placeOf({ venue: "Planted Hus, Planted Gade 4, 1. sal, 1758 København, Danmark", ...at }, null)).toEqual({ venue: "Planted Hus", address: "Planted Gade 4, 1. sal, 1758 København", point: null, area: "kbh" });
    expect(placeOf({ venue: "Planted Gade 4, 2720 Vanløse", ...at }, null)).toMatchObject({ venue: "Planted Gade 4, 2720 Vanløse", address: "Planted Gade 4, 2720 Vanløse", area: "kbh" });
    for (const [town, area] of [["2300 København S", "kbh"], ["2450 København SV", "kbh"], ["2500 Valby", "kbh"], ["2700 Brønshøj", "kbh"], ["2600 Glostrup", "outside"], ["2770 Kastrup", "outside"], ["2791 Dragør", "outside"], ["4000 Roskilde", "outside"]])
      expect(placeOf({ venue: "X", ...at }, `Vej 1, ${town}`)?.area).toBe(area as "kbh");
    // inside the box around both, and no postcode to say which kommune
    expect(placeOf({ venue: "X", lat: 55.67, lng: 12.54 }, "Vej 1")).toBe(null);
  });

  test("a membership needed, and one not", () => {
    const needs = (comment: string) => leftOut(event({ comment }).json);
    for (const text of ["100 kr. (+ membership)", "Members only", "Kun for medlemmer", "Membership is required", "Kræver medlemskab"]) expect(needs(text)).toBe(true);
    for (const text of ["No membership required", "Members 50 kr., others 75 kr.", "New band members", "DJ + members of the band"]) expect(needs(text)).toBe(false);
  });

  test("hours, text and status words", () => {
    expect(hoursOf("Fri 5 Feb, 23:00")).toEqual({ time: "23:00", endTime: null });
    expect(hoursOf("Fri 5 Feb, 18:00 - Sun 7 Feb, 16:00")).toEqual({ time: "18:00", endTime: null });
    expect(hoursOf("Fri 5 Feb")).toEqual({ time: null, endTime: null });
    expect(plain(" J&amp;K&#8217;s\n dans &ukendt; ")).toBe("J&K’s dans &ukendt;");
    expect(textOf("\n \n")).toBe(null);
    expect(textOf("# A\n. * 15.00: Doors\n1. One")).toBe("A\n15.00: Doors\n1. One");
    expect(statusOf("Planted (sold out)")).toEqual({ title: "Planted", soldOut: true, cancelled: false });
    expect(statusOf("Cancelled plans")).toEqual({ title: "Cancelled plans", soldOut: null, cancelled: false });
  });
});

test("the host's \"One moment, please...\" page is Imunify360 refusing the address, never Drift (#420)", async () => {
  const wall = `<!DOCTYPE html><html lang="en"><head><title>One moment, please...</title></head><body><div id="outer-container"><div id="container"><div class="throbber"><svg class="spinner"></svg></div><div id="text">Please wait while your request is being verified...</div></div></div></body></html>`;
  const e = await failure(new Client(site, makeDeps(fakeFetch(() => new Response(wall, { headers: { "content-type": "text/html" } })).fetch, home.dir).deps, { confirm: false }).call(listEvents, {}));
  expect([e.kind, e.details.blocked]).toEqual(["network", "imunify360"]);
});
