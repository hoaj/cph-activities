import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { copenhagen, daySlug, instagramOf, isIn, priceOf, ticketOf, timing } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => {
  home = tempHome();
  timing.pauseMs = 0;
  timing.maxMs = 80_000;
});
afterEach(() => home.cleanup());

type E = Record<string, unknown>;
// An event as MATO's listing holds it, as captured; values planted.
const event = (e: E = {}) => ({
  id: "planted-1",
  title: "Planted Saunagus",
  slug: "planted-saunagus-22-dec-2030",
  description: "Short line",
  longDescription: "A planted sauna evening.",
  dayPeriod: 1,
  startDate: "2030-12-22T17:15:00.000+01:00",
  endDate: "2030-12-22T20:00:00.000+01:00",
  hasStartTime: true,
  hasEndTime: true,
  startTimeEstimated: false,
  endTimeEstimated: false,
  price: "85",
  priceNumeric: 85,
  isFreePrice: false,
  username: "plantedsauna",
  shortcode: "PlAnTeD123",
  dates: "Sun, Dec 22",
  displayTime: "17:15-20:00",
  venueName: "Planted Sauna",
  venueAddress: "Plantevej 23, 2400 København NV",
  venueUsername: "plantedsauna",
  venueLocation: "Planted Sauna",
  city: "Copenhagen",
  currencySymbol: "kr",
  categories: [{ id: "c1", name: "Wellness", slug: "wellness" }],
  ...e,
});

/** A listing page as ma.to sends it: the data in `self.__next_f.push` scripts. */
const page = (events: unknown[], total = events.length, chunks = "") => {
  const flight =
    `4c:["$","div",null,{"children":[["$","h2",null,{"children":"All events in Copenhagen"}],["$","$L52",null,{"query":"$4c:props","events":${JSON.stringify(events)},` +
    `"pagination":{"page":1,"limit":18,"total":${total},"totalPages":${Math.ceil(total / 18)},"hasNext":${total > 18},"hasPrev":false},"promotedCard":null}]]}]\n${chunks}`;
  const half = Math.floor(flight.length / 2);
  // the data comes in several chunks, split anywhere
  const push = (s: string) => `<script>self.__next_f.push(${JSON.stringify([1, s])})</script>`;
  return new Response(`<!DOCTYPE html><html><body><h2>All events in Copenhagen</h2><script>self.__next_f.push([0])</script>${push(flight.slice(0, half))}${push(flight.slice(half))}</body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
};

/** Answers each path from `pages` (path -> [events, total]); any other day is empty. */
const run = async (pages: Record<string, [unknown[], number?]>, args: Record<string, unknown>) => {
  const f = fakeFetch((r) => {
    const path = decodeURIComponent(new URL(r.url).pathname);
    const [events, total] = pages[path] ?? [[]];
    return page(events, total);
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
const UA = "hvaskerder (+https://github.com/hoaj/hvaskerder)";
const DAY = "/events/copenhagen/22-dec-2030";
const ONE = { from: "2030-12-22" };
const many = (n: number, over: (i: number) => E = () => ({})) => Array.from({ length: n }, (_, i) => event({ id: `p${i}`, title: `Planted ${i}`, ...over(i) }));

describe("event list", () => {
  test("reads a day into rows with its page and the night before's, linking to the Instagram post", async () => {
    const { out, calls } = await run({ [DAY]: [[event()]] }, ONE);
    expect(calls.map((c) => [c.method, c.url, c.headers["user-agent"]])).toEqual([["GET", "https://ma.to/events/copenhagen/22-dec-2030", UA], ["GET", "https://ma.to/events/copenhagen/21-dec-2030/party%2Blive-music", UA]]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-1",
        title: "Planted Saunagus",
        date: "2030-12-22",
        time: "17:15",
        endTime: "20:00",
        venue: "Planted Sauna",
        address: "Plantevej 23, 2400 København NV",
        area: "kbh",
        priceDKK: 85,
        free: false,
        priceText: "85 kr.",
        soldOut: null,
        cancelled: false,
        url: "https://www.instagram.com/p/PlAnTeD123/",
        ticketUrl: null,
        categories: ["Wellness"],
        description: "A planted sauna evening.",
      },
    ]);
  });

  test("links go to Instagram, never to ma.to: the post, else the account; a ticket link of the event's own", async () => {
    const body = [
      event({ id: "a", title: "A", shortcode: null }),
      event({ id: "b", title: "B", shortcode: "", username: null, venueUsername: "plantedvenue" }),
      event({ id: "c", title: "C", ticketLink: { href: "https://tickets.example/planted", kind: "found", sponsored: false } }),
      event({ id: "d", title: "D", ticketLink: { href: "https://ma.to/event/planted-saunagus-22-dec-2030", kind: "found", sponsored: false } }),
      event({ id: "e", title: "E", shortcode: null, username: null, venueUsername: null }),
    ];
    const { out } = await run({ [DAY]: [body] }, ONE);
    expect(out.events.map((e: any) => [e.id, e.url, e.ticketUrl])).toEqual([
      ["a", "https://www.instagram.com/plantedsauna/", null],
      ["b", "https://www.instagram.com/plantedvenue/", null],
      ["c", "https://www.instagram.com/p/PlAnTeD123/", "https://tickets.example/planted"],
      ["d", "https://www.instagram.com/p/PlAnTeD123/", null],
    ]);
    // one with no Instagram link at all is no row: it would have to link to ma.to
    expect(out).toMatchObject({ unreadable: 1, complete: false });
    for (const e of out.events) expect(`${e.url} ${e.ticketUrl}`).not.toContain("ma.to");
  });

  test("two showings of one evening are two rows, soonest first, in Copenhagen's clock", async () => {
    const body = [
      event({ id: "late", startDate: "2030-12-22T20:00:00.000Z", endDate: "2030-12-22T22:00:00.000Z" }),
      event({ id: "early", startDate: "2030-12-22T18:00:00.000+01:00", endDate: "2030-12-22T20:00:00.000+01:00" }),
    ];
    const { out } = await run({ [DAY]: [body] }, ONE);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([
      ["early", "18:00", "20:00"],
      ["late", "21:00", "23:00"],
    ]);
  });

  test("a night's event after midnight, which MATO lists on the day before only, is on its own date", async () => {
    const NIGHT = "/events/copenhagen/21-dec-2030/party+live-music";
    const night = [event({ id: "eve", title: "Eve", startDate: "2030-12-21T23:00:00.000+01:00" }), event({ id: "small", title: "Small hours", startDate: "2030-12-22T00:30:00.000+01:00" })];
    const { out } = await run({ [DAY]: [[event()]], [NIGHT]: [night] }, ONE);
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([["small", "2030-12-22", "00:30"], ["planted-1", "2030-12-22", "17:15"]]);
    expect(out).toMatchObject({ complete: true });
    // a night with more than its page shows may hold more of them
    expect((await run({ [DAY]: [[event()]], [NIGHT]: [night, 20] }, ONE)).out).toMatchObject({ total: 2, complete: false });
  });

  test("a time MATO only estimated is no time; an end it estimated is no end", async () => {
    const { out } = await run({ [DAY]: [[event({ id: "x", title: "Planted Yoga", hasStartTime: false, startTimeEstimated: true }), event({ id: "y", endTimeEstimated: true })]] }, ONE);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([
      ["y", "17:15", null],
      ["x", null, null],
    ]);
  });

  test("one event from two posts is one row, the one with the start; another venue or start is another event", async () => {
    const guessed = { hasStartTime: false, startTimeEstimated: true };
    const body = [
      event({ id: "guess", shortcode: "Other1", ...guessed }),
      event({ id: "timed" }),
      event({ id: "again", title: "PLANTED saunagus", shortcode: "Other2" }),
      event({ id: "later", startDate: "2030-12-22T20:00:00.000+01:00" }),
      event({ id: "elsewhere", venueName: "Another Sauna", ...guessed }),
    ];
    const { out } = await run({ [DAY]: [body] }, ONE);
    expect(out.events.map((e: any) => e.id)).toEqual(["timed", "later", "elsewhere"]);
    expect(out).toMatchObject({ total: 3, complete: true });
  });

  test("a long text the page holds as a chunk of its own, a missing one and a leading $ are read as they are", async () => {
    const long = "Rødgrød med fløde på Plantevej, for members only.";
    const chunk = `54:T${new TextEncoder().encode(long).length.toString(16)},${long}`;
    const body = [
      event({ id: "a", title: "$$5 night", longDescription: "$55", venueAddress: "$undefined" }),
      event({ id: "b", title: "Chunked", longDescription: "$54" }),
    ];
    const f = fakeFetch(() => page(body, 2, `${chunk}55:T5,æøx56:["$","p",null,{}]\n`));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const out = (await eventList.run((eventList.args as any).parse(ONE), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
    // the second is for members only, which only its long text says
    expect(out.events).toEqual([expect.objectContaining({ id: "a", title: "$5 night", address: null, description: "æøx" })]);
  });

  test("a cancelled event only with --include-cancelled; sold out from the title", async () => {
    const body = [event({ id: "c", title: "CANCELLED: Planted Saunagus" }), event({ id: "s", title: "Planted Party (sold out)" })];
    expect((await run({ [DAY]: [body] }, ONE)).out.events.map((e: any) => [e.title, e.soldOut])).toEqual([["Planted Party (sold out)", true]]);
    expect((await run({ [DAY]: [body] }, { ...ONE, includeCancelled: true })).out.events[0]).toMatchObject({ title: "CANCELLED: Planted Saunagus", cancelled: true });
  });

  test("only Københavns and Frederiksberg Kommune, and never members only", async () => {
    const body = [
      event({ id: "nv", title: "nv", venueAddress: "Plantevej 23, 2400 København NV" }),
      event({ id: "frb", title: "frb", venueAddress: "Plantevej 2, 2000 Frederiksberg" }),
      event({ id: "valby", title: "valby", venueAddress: "Plantevej 2, 2500 Valby" }),
      event({ id: "noaddress", title: "noaddress", venueAddress: "" }),
      event({ id: "street", title: "street", venueAddress: "Plantevej 3, Copenhagen" }),
      event({ id: "hellerup", title: "hellerup", venueAddress: "Plantevej 2, 2900 Hellerup" }),
      event({ id: "kastrup", title: "kastrup", venueAddress: "Plantevej 2, Kastrup" }),
      event({ id: "lyngby", title: "lyngby", venueAddress: "Plantevej 2, 2800 Kongens Lyngby" }),
      event({ id: "kro", title: "kro", venueName: "Søllerød Kro", venueAddress: "" }),
      event({ id: "hotel", title: "hotel", venueName: "Kurhotel Skodsborg", venueAddress: "" }),
      event({ id: "malmo", title: "malmo", venueName: "Planted Live, Malmö", venueAddress: null }),
      event({ id: "noplace", title: "noplace", venueName: "", venueLocation: null, venueAddress: "" }),
      event({ id: "members", title: "Members only: Planted Saunagus" }),
    ];
    const { out } = await run({ [DAY]: [body] }, ONE);
    expect(out.events.map((e: any) => e.id).sort()).toEqual(["frb", "noaddress", "nv", "street", "valby"]);
    expect(out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("--city: Copenhagen's listing unless asked, each row's area; a city MATO does not have is refused", async () => {
    const body = [event(), event({ id: "there", title: "There", venueAddress: "Plantevej 1, 5700 Svendborg" })];
    const { out, calls } = await run({ [DAY]: [body] }, { ...ONE, city: "kbh" });
    expect(calls.map((c) => new URL(c.url).pathname.split("/")[2])).toEqual(["copenhagen", "copenhagen"]);
    expect(out.events.map((e: any) => [e.id, e.area])).toEqual([["planted-1", "kbh"]]);
    expect((eventList.args as any).safeParse({ city: "svendborg" }).success).toBe(false);
    // the postcodes are the city's
    expect([isIn("svendborg", "Plantevej 1, 5700 Svendborg"), isIn("svendborg", "Plantevej 23, 2400 København NV")]).toEqual([true, false]);
  });

  test("a day with more events than its page shows is read again by halves of the categories", async () => {
    const shown = many(18);
    const food = many(3, (i) => ({ id: `f${i}`, title: `Food ${i}` }));
    const music = many(2, (i) => ({ id: `m${i}`, title: `Music ${i}` }));
    const { out, calls } = await run(
      {
        [DAY]: [shown, 23],
        [`${DAY}/food-and-drinks+sports+wellness+party+community+kids+workshops`]: [[shown[0], ...food]],
        [`${DAY}/live-music+film+performing-arts+talks+comedy+visual-arts+markets`]: [[shown[1], ...music]],
      },
      { ...ONE, limit: 300 },
    );
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
      "/events/copenhagen/22-dec-2030",
      "/events/copenhagen/21-dec-2030/party%2Blive-music",
      "/events/copenhagen/22-dec-2030/food-and-drinks%2Bsports%2Bwellness%2Bparty%2Bcommunity%2Bkids%2Bworkshops",
      "/events/copenhagen/22-dec-2030/live-music%2Bfilm%2Bperforming-arts%2Btalks%2Bcomedy%2Bvisual-arts%2Bmarkets",
    ]);
    expect(out).toMatchObject({ total: 23, complete: true });
  });

  test("a half that is cut is split again; the first half that fills the day ends it", async () => {
    const shown = many(18);
    const rest = many(4, (i) => ({ id: `r${i}`, title: `Rest ${i}` }));
    const { out, calls } = await run(
      {
        [DAY]: [shown, 22],
        [`${DAY}/food-and-drinks+sports+wellness+party+community+kids+workshops`]: [shown, 19],
        [`${DAY}/live-music+film+performing-arts+talks+comedy+visual-arts+markets`]: [[rest[0]!, rest[1]!]],
        [`${DAY}/food-and-drinks+sports+wellness+party`]: [[rest[2]!, rest[3]!]],
      },
      { ...ONE, limit: 300 },
    );
    expect(calls.map((c) => decodeURIComponent(new URL(c.url).pathname).split("/")[4] ?? "day")).toEqual([
      "day",
      "party+live-music",
      "food-and-drinks+sports+wellness+party+community+kids+workshops",
      "live-music+film+performing-arts+talks+comedy+visual-arts+markets",
      "food-and-drinks+sports+wellness+party",
    ]);
    expect(out).toMatchObject({ total: 22, complete: true });
  });

  test("not complete: today in the period, a row that cannot be read, a day not read whole, the run's last page, the limit", async () => {
    expect((await run({ [DAY]: [[event(), event({ id: "bad", title: "" })]] }, ONE)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run({ [DAY]: [[event(), event({ id: "bad", startDate: "soon" })]] }, ONE)).out).toMatchObject({ unreadable: 1, complete: false });
    // events in no category: the halves never show them
    expect((await run({ [DAY]: [many(18), 20] }, { ...ONE, limit: 300 })).out).toMatchObject({ total: 18, complete: false });
    // a single category with more than a page
    const cut: Record<string, [unknown[], number?]> = { [DAY]: [many(18), 40] };
    for (const group of ["food-and-drinks+sports+wellness+party+community+kids+workshops", "food-and-drinks+sports+wellness+party", "food-and-drinks+sports", "food-and-drinks"]) cut[`${DAY}/${group}`] = [many(18), 30];
    expect((await run(cut, { ...ONE, limit: 300 })).out).toMatchObject({ complete: false });
    // more days than the run reads pages: the last ones are not asked
    const long = await run({}, { from: "2030-11-01", to: "2030-12-31" });
    expect(long.calls).toHaveLength(50);
    expect(long.out).toMatchObject({ events: [], complete: false });
    // nor is a page asked once the run has taken its time: the day's own page is kept
    timing.maxMs = 0;
    const slow = await run({ [DAY]: [many(18), 23] }, { ...ONE, limit: 300 });
    expect(slow.calls).toHaveLength(1);
    expect(slow.out).toMatchObject({ total: 18, complete: false });
    timing.maxMs = 80_000;
    expect((await run({ [DAY]: [[event(), event({ id: "two", title: "Two" })]] }, { ...ONE, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run({}, { to: "2099-12-31" })).out).toMatchObject({ complete: false });
  });

  test("an empty day is an empty list; a page without the listing, or none of whose events can be read, is Drift", async () => {
    expect((await run({}, ONE)).out).toMatchObject({ events: [], complete: true });
    const f = fakeFetch(() => new Response("<html><body><script>self.__next_f.push([1,\"0:[]\"])</script></body></html>", { headers: { "content-type": "text/html" } }));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const drift = await failure(eventList.run((eventList.args as any).parse(ONE), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} }) as Promise<unknown>);
    expect(drift.kind).toBe("drift");
    expect((await failure(run({ [DAY]: [[{ ...event(), id: 7 }]] }, ONE))).kind).toBe("drift");
    expect((await failure(run({ [DAY]: [[event({ title: null, shortcode: null, username: null, venueUsername: null })]] }, ONE))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ from: "22-12-2030" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    const f = fakeFetch(() => page([]));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const args = (eventList.args as any).parse({ from: "2030-12-02", to: "2030-12-01" });
    expect((await failure(eventList.run(args, { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} }) as Promise<unknown>)).kind).toBe("input");
    expect(f.calls).toHaveLength(0);
  });
});

describe("helpers", () => {
  test("prices: free, an amount in kroner, or unknown", () => {
    expect(priceOf({ price: "Free", priceNumeric: 0, isFreePrice: true })).toEqual({ priceDKK: 0, free: true, priceText: "Free" });
    expect(priceOf({ price: "149.95", priceNumeric: 149.95, isFreePrice: false, currencySymbol: "kr" })).toEqual({ priceDKK: 149.95, free: false, priceText: "149.95 kr." });
    expect(priceOf({ price: "", priceNumeric: 0, isFreePrice: false })).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf({ price: "20", priceNumeric: 20, isFreePrice: false, currencySymbol: "€" })).toEqual({ priceDKK: null, free: null, priceText: "20" });
  });

  test("days, clock times, places and links", () => {
    expect([daySlug("2030-12-22"), daySlug("2031-01-03")]).toEqual(["22-dec-2030", "03-jan-2031"]);
    expect(copenhagen("2030-07-01T22:30:00.000Z")).toEqual({ date: "2030-07-02", time: "00:30" });
    expect(copenhagen("soon")).toBe(null);
    expect([isIn("kbh", "Vej 1, 2720 Vanløse"), isIn("kbh", "Vej 1, 2770 Kastrup"), isIn("kbh", "Strøget"), isIn("kbh", null), isIn("kbh", "Vej 1, Gentofte"), isIn("kbh", "Vej 4A, 1466, Copenhagen"), isIn("kbh", "Vej 4A, 2820, Gentofte"), isIn("kbh", "Vej 4, 2900"), isIn("kbh", "Lyngbyvej 4"), isIn("kbh", "Vej 4, 2100 København Ø", "Hellerup Yoga")]).toEqual([true, false, true, true, false, true, false, false, true, true]);
    expect(instagramOf({ shortcode: "x/../y", username: "planted" })).toBe("https://www.instagram.com/planted/");
    expect([ticketOf("http://tickets.example/1"), ticketOf("https://www.ma.to/e"), ticketOf("not a url"), ticketOf("https://billetto.example/1")]).toEqual([null, null, null, "https://billetto.example/1"]);
  });
});
