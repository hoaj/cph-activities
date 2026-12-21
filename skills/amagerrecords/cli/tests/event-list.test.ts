import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { cphOf, inCph, PER_PAGE, plain, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=utf-8" } });

type T = { name?: string; price?: number; fee?: number; soldOut?: boolean; disabled?: boolean };
// An event's sale page answer, as captured: prices in øre.
const detail = (code: string, tickets: T[] = [{}], over: Record<string, unknown> = {}) => ({
  id: 900001,
  type: "normal_event",
  active: true,
  beginAt: "2030-12-22T18:30:00Z",
  endAt: "2030-12-22T18:30:00Z",
  currencyUnit: "DKK",
  eventDetail: { id: 1, capacity: 40, descriptionLong: "<p>Planted trio p&aring; Amager &ndash; jazz.</p>\r\n<p><strong>Lineup:</strong><br />A &amp; B</p>", descriptionShort: null },
  name: "Planted Trio",
  seccode: code,
  state: "published",
  tickets: tickets.map((t, i) => ({
    id: 960000 + i,
    priceType: "normal",
    description: null,
    quantities: 40,
    soldOut: t.soldOut ?? false,
    name: t.name ?? "Standard ",
    priceAmount: t.price ?? 10000,
    vatAmount: 0,
    fee: t.fee ?? 694,
    totalAmount: (t.price ?? 10000) + (t.fee ?? 694),
    category: "",
    ticketsDisabled: t.disabled ?? false,
    remainingTickets: 27,
  })),
  venueName: "Amager Records",
  soldOut: false,
  ...over,
});

const run = async (body: unknown, args: Record<string, unknown>, details: Record<string, unknown> = {}) => {
  const f = fakeFetch((rec) => {
    const code = /\/da\/sales\/api\/v2\/events\/([a-z0-9]+)$/i.exec(new URL(rec.url).pathname)?.[1];
    return json(code ? (details[code] ?? detail(code)) : body);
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

type E = { id?: string; code?: string; name?: string; begin?: string; end?: string; soldOut?: boolean; left?: number | null; venue?: string; address?: object | null };
// An event in place2book's list, as captured.
const event = (e: E = {}) => ({
  seccode: e.code ?? "plant3d001",
  openHoursEnabled: false,
  doorsOpenEnabled: true,
  doorsOpenAt: "2030-12-22T19:00:00.000+01:00",
  venueAddress: e.address === undefined ? { address1: "Amagerbrogade 135", address2: "", city: "København S", globalizeCountryCode: "DK", postal: "2300", mapsLink: "", id: "1", type: "address" } : e.address,
  id: e.id ?? "900001",
  type: "event",
  eventType: "standard",
  name: e.name ?? "Planted Trio",
  summaryImage: null,
  venueName: e.venue ?? "Amager Records",
  opensTime: null,
  closesTime: null,
  websiteUrl: "https://amagerrecords.dk",
  showVatInfo: true,
  timezone: "Europe/Copenhagen",
  beginAt: e.begin ?? "2030-12-22T18:30:00Z",
  endAt: e.end ?? e.begin ?? "2030-12-22T18:30:00Z",
  saleOpenAt: "2030-11-01T10:00:00Z",
  saleCloseAt: "2030-12-22T18:29:00Z",
  soldOut: e.soldOut ?? false,
  waitingList: false,
  ticketsLeft: e.left === undefined ? null : e.left,
  dayTicketsEnabled: false,
  saleUrl: `/da/sw2/sales/${e.code ?? "plant3d001"}`,
  eventMakerSeccode: "onpt7deinm",
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an event into a row with the list and its sale page, in Copenhagen time", async () => {
    const { out, calls } = await run([event()], PERIOD);
    expect(calls).toHaveLength(2);
    const url = new URL(calls[0]!.url);
    expect([calls[0]!.method, url.origin + url.pathname]).toEqual(["GET", "https://place2book.com/sales/api/v3/events"]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      event_maker_seccode: "onpt7deinm",
      "filter[not_ended]": "true",
      "filter[show_on_event_list]": "true",
      "filter[active]": "true",
      "filter[state][0]": "published",
      "filter[state][1]": "passive",
      order_by: "begin_at",
      per_page: String(PER_PAGE),
      page: "1",
    });
    expect([calls[1]!.method, calls[1]!.url]).toEqual(["GET", "https://place2book.com/da/sales/api/v2/events/plant3d001"]);
    expect(calls.every((c) => c.headers["user-agent"] === "cph-activities (+https://github.com/hoaj/cph-activities)")).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "900001",
        title: "Planted Trio",
        date: "2030-12-22",
        time: "19:30",
        endTime: null,
        venue: "Amager Records",
        address: "Amagerbrogade 135, 2300 København S",
        area: "cph",
        priceDKK: 100,
        free: false,
        priceText: "100 kr. + 6,94 kr. gebyr",
        soldOut: null,
        cancelled: false,
        url: "https://place2book.com/da/sw2/sales/plant3d001",
        ticketUrl: "https://place2book.com/da/sw2/sales/plant3d001",
        description: "Planted trio på Amager – jazz. Lineup: A & B",
      },
    ]);
  });

  test("two showings on one day are two rows, soonest first, only the period's; summer time is +2", async () => {
    const body = [
      event({ id: "900002", code: "plant3d002", begin: "2030-12-22T20:30:00Z" }),
      event(),
      event({ id: "900003", code: "plant3d003", begin: "2031-01-03T18:30:00Z" }),
    ];
    const { out, calls } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([
      ["900001", "2030-12-22", "19:30"],
      ["900002", "2030-12-22", "21:30"],
    ]);
    // the sale pages of the period's events only
    expect(calls.slice(1).map((c) => new URL(c.url).pathname)).toEqual(["/da/sales/api/v2/events/plant3d001", "/da/sales/api/v2/events/plant3d002"]);
    const summer = await run([event({ begin: "2031-06-01T18:00:00Z", end: "2031-06-01T20:00:00Z" })], { from: "2031-06-01", to: "2031-06-30" });
    expect(summer.out.events[0]).toMatchObject({ date: "2031-06-01", time: "20:00", endTime: "22:00" });
  });

  test("the shop with an empty or no address is the shop; an event elsewhere in the kommuner keeps its place, one outside them is left out", async () => {
    const shop = await run([event({ address: null }), event({ id: "900002", code: "plant3d002", address: { address1: "", postal: "", city: "" } })], PERIOD);
    expect(shop.out.events.map((e: any) => [e.venue, e.address])).toEqual([
      ["Amager Records", "Amagerbrogade 135, 2300 København S"],
      ["Amager Records", "Amagerbrogade 135, 2300 København S"],
    ]);
    const away = await run(
      [
        event({ venue: "Planted Bar", address: { address1: "Plantedgade 3", postal: "2200", city: "København N" } }),
        event({ id: "900002", code: "plant3d002", venue: "Planted Kastrup", address: { address1: "Plantedvej 9", postal: "2770", city: "Kastrup" } }),
      ],
      PERIOD,
    );
    expect(away.out).toMatchObject({ total: 1, complete: true });
    expect(away.out.events[0]).toMatchObject({ venue: "Planted Bar", address: "Plantedgade 3, 2200 København N" });
    expect(away.calls).toHaveLength(2);
  });

  test("sold out by the list, by no tickets left or by the sale page; a cancelled one only with --include-cancelled", async () => {
    const body = [
      event({ soldOut: true }),
      event({ id: "900002", code: "plant3d002", left: 0 }),
      event({ id: "900003", code: "plant3d003" }),
      event({ id: "900004", code: "plant3d004", name: "AFLYST: Planted Trio" }),
    ];
    const details = { plant3d003: detail("plant3d003", [{ soldOut: true }]) };
    const { out } = await run(body, PERIOD, details);
    expect(out.events.map((e: any) => [e.id, e.soldOut, e.cancelled])).toEqual([
      ["900001", true, false],
      ["900002", true, false],
      ["900003", true, false],
    ]);
    const all = await run(body, { ...PERIOD, includeCancelled: true }, details);
    expect(all.out.events[3]).toMatchObject({ title: "Planted Trio", cancelled: true, soldOut: null });
  });

  test("prices: free for all, several tickets, a member's discount; members only is no row", async () => {
    const body = [event(), event({ id: "900002", code: "plant3d002" }), event({ id: "900003", code: "plant3d003" }), event({ id: "900004", code: "plant3d004" }), event({ id: "900005", code: "plant3d005", name: "Planted medlemsaften" })];
    const { out } = await run(body, PERIOD, {
      plant3d001: detail("plant3d001", [{ name: "Fri entré", price: 0, fee: 0 }]),
      plant3d002: detail("plant3d002", [{ name: "Standard", price: 12000 }, { name: "Studerende", price: 8000 }]),
      plant3d003: detail("plant3d003", [{ name: "Medlem", price: 5000 }, { name: "Standard", price: 10000 }]),
      plant3d004: detail("plant3d004", [{ name: "Medlemmer", price: 0 }]),
      plant3d005: detail("plant3d005"),
    });
    expect(out.events.map((e: any) => [e.id, e.priceDKK, e.free, e.priceText])).toEqual([
      ["900001", 0, true, "Gratis"],
      ["900002", 80, false, "Standard 120 kr., Studerende 80 kr. (+ gebyr)"],
      ["900003", 100, false, "Medlem 50 kr., Standard 100 kr. (+ gebyr)"],
    ]);
    expect(out.total).toBe(3);
    // a free ticket beside a paid one does not make the event free
    const child = await run([event()], PERIOD, { plant3d001: detail("plant3d001", [{ name: "Barn", price: 0, fee: 0 }, { name: "Standard" }]) });
    expect(child.out.events[0]).toMatchObject({ priceDKK: 100, free: null, priceText: "Barn 0 kr., Standard 100 kr. (+ gebyr)" });
    // switched-off tickets count for whose event it is, not for its price
    const off = await run([event(), event({ id: "900002", code: "plant3d002" })], PERIOD, {
      plant3d001: detail("plant3d001", [{ name: "Standard", disabled: true }, { name: "Medlem", price: 5000 }]),
      plant3d002: detail("plant3d002", [{ name: "Medlem", disabled: true }]),
    });
    expect(off.out.events.map((e: any) => [e.id, e.priceDKK, e.free])).toEqual([["900001", null, null]]);
    // no tickets on sale: no price, and still a row
    const none = await run([event()], PERIOD, { plant3d001: detail("plant3d001", [], { eventDetail: null }) });
    expect(none.out.events[0]).toMatchObject({ priceDKK: null, free: null, priceText: null, description: null });
  });

  test("something sold for longer than a day (a season card) is no row, and leaves the list complete", async () => {
    const { out } = await run([event(), event({ id: "900009", code: "plant3d009", name: "Planted sæsonkort", begin: "2030-12-01T10:00:00Z", end: "2031-06-30T10:00:00Z" })], PERIOD);
    expect(out).toMatchObject({ total: 1, unreadable: 0, complete: true });
  });

  test("--query searches the title", async () => {
    const body = [event({ name: "Planted Jazz Trio" }), event({ id: "900002", code: "plant3d002", name: "Planted Rock" })];
    expect((await run(body, { ...PERIOD, query: "JAZZ trio" })).out.events.map((e: any) => e.title)).toEqual(["Planted Jazz Trio"]);
  });

  test("not complete: an event of the period that cannot be read, a full page, the limit, and a period with today in it", async () => {
    expect((await run([event(), event({ id: "900002", code: "plant3d002", name: "" })], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([event(), event({ id: "900002", code: "plant3d002", begin: "snart" })], PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one outside the period says nothing about it
    expect((await run([event(), event({ id: "900002", code: "plant3d002", name: "", begin: "2031-01-03T10:00:00Z" })], PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    // a full page that ends inside the period may have more after it; one that reaches past it does not
    const page = (lastBegin: string) =>
      Array.from({ length: PER_PAGE }, (_, i) => event({ id: String(910000 + i), code: `plant${i}`, begin: i === PER_PAGE - 1 ? lastBegin : "2030-12-22T18:30:00Z" }));
    expect((await run(page("2030-12-30T18:30:00Z"), { ...PERIOD, limit: 300 })).out).toMatchObject({ total: PER_PAGE, complete: false });
    expect((await run(page("2031-01-05T18:30:00Z"), { ...PERIOD, limit: 300 })).out).toMatchObject({ total: PER_PAGE - 1, complete: true });
    const cut = await run([event(), event({ id: "900002", code: "plant3d002" })], { ...PERIOD, limit: 1 });
    expect(cut.out).toMatchObject({ total: 2, complete: false });
    expect(cut.out.events).toHaveLength(1);
    expect(cut.calls).toHaveLength(2);
    expect((await run([event()], { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty list is complete for a future period, and asks for no sale page; for today it is not", async () => {
    const empty = await run([], PERIOD);
    expect(empty.out).toEqual({ source: "Amager Records (place2book.com)", total: 0, complete: true, unreadable: 0, events: [] });
    expect(empty.calls).toHaveLength(1);
    expect((await run([], {})).out).toMatchObject({ events: [], complete: false });
  });

  test("an answer of another shape, or a list none of which can be read, is Drift", async () => {
    expect((await failure(run({ events: [] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run([{ ...event(), beginAt: 1924794000 }], PERIOD))).kind).toBe("drift");
    expect((await failure(run([event({ begin: "22.12.2030 kl. 19.30" })], PERIOD))).kind).toBe("drift");
    // a sale page whose tickets changed shape
    expect((await failure(run([event()], PERIOD, { plant3d001: { ...detail("plant3d001"), tickets: [{ name: "Standard", priceAmount: "100,00" }] } }))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ from: "22-12-2030" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    const f = await run([], { from: "2030-12-02", to: "2030-12-01" }).catch((e) => e);
    expect(f).toBeInstanceOf(Failure);
    expect(f.kind).toBe("input");
  });
});

describe("helpers", () => {
  test("an instant in Copenhagen time", () => {
    expect(cphOf("2030-12-31T23:30:00Z")).toMatchObject({ date: "2031-01-01", time: "00:30" });
    expect(cphOf("2030-12-22T19:00:00.000+01:00")).toMatchObject({ date: "2030-12-22", time: "19:00" });
    expect([cphOf("22.12.2030"), cphOf(null), cphOf("2030-13-40T10:00:00Z")]).toEqual([null, null, null]);
  });

  test("status words", () => {
    expect(statusOf("UDSOLGT Planted Trio")).toEqual({ title: "Planted Trio", soldOut: true, cancelled: false });
    expect(statusOf("Planted Trio - AFLYST")).toEqual({ title: "Planted Trio", soldOut: null, cancelled: true });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
  });

  test("the kommuner by postcode", () => {
    expect(["1050", "2300", "2000", "2450", "2500", "2700", "2720", "DK-2300", "", null].map(inCph)).toEqual([true, true, true, true, true, true, true, true, true, true]);
    expect(["2770", "2791", "2610", "2800", "211 20", "DK-2770"].map(inCph)).toEqual([false, false, false, false, false, false]);
  });

  test("HTML as plain text", () => {
    expect(plain("<p>K&oslash;benhavn&nbsp;&#8211; <b>live</b></p>")).toBe("København – live");
    expect(plain("<p></p>")).toBeNull();
  });
});
