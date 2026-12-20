import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { cphOf, PER_PAGE, statusOf } from "../src/lib/events";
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

type E = { id?: string; code?: string; name?: string; begin?: string; end?: string; soldOut?: boolean; left?: number | null; venue?: string; address?: object | null };
// A showing in place2book's list, as captured.
const showing = (e: E = {}) => ({
  seccode: e.code ?? "plant3d001",
  openHoursEnabled: false,
  doorsOpenEnabled: null,
  doorsOpenAt: "2030-12-22T17:40:00.000+01:00",
  venueAddress: e.address === undefined ? null : e.address,
  id: e.id ?? "900001",
  type: "event",
  eventType: "standard",
  name: e.name ?? "Planted gus for alle køn",
  summaryImage: null,
  venueName: e.venue ?? "Sjællandsgade Bad",
  opensTime: null,
  closesTime: null,
  websiteUrl: "https://www.sjaellandsgadebad.dk",
  showVatInfo: true,
  timezone: "Europe/Copenhagen",
  beginAt: e.begin ?? "2030-12-22T17:00:00Z",
  endAt: e.end ?? "2030-12-22T18:00:00Z",
  saleOpenAt: "2030-11-01T10:00:00Z",
  saleCloseAt: "2030-12-22T16:59:00Z",
  soldOut: e.soldOut ?? false,
  waitingList: false,
  ticketsLeft: e.left === undefined ? 7 : e.left,
  dayTicketsEnabled: false,
  saleUrl: `/en/sw2/sales/${e.code ?? "plant3d001"}`,
  eventMakerSeccode: "9fbf7aa552",
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a showing into a row with one request for the list, in Copenhagen time", async () => {
    const { out, calls } = await run([showing()], PERIOD);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]!.url);
    expect([calls[0]!.method, url.origin + url.pathname]).toEqual(["GET", "https://place2book.com/sales/api/v3/events"]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      event_maker_seccode: "9fbf7aa552",
      "filter[not_ended]": "true",
      "filter[show_on_event_list]": "true",
      "filter[active]": "true",
      "filter[state][0]": "published",
      "filter[state][1]": "passive",
      order_by: "begin_at",
      per_page: String(PER_PAGE),
      page: "1",
    });
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "900001",
        title: "Planted gus for alle køn",
        date: "2030-12-22",
        time: "18:00",
        endTime: "19:00",
        venue: "Sjællandsgade Bad",
        address: "Sjællandsgade 12A, 2200 København N",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: null,
        soldOut: null,
        cancelled: false,
        url: "https://place2book.com/da/sw2/sales/plant3d001",
        ticketUrl: "https://place2book.com/da/sw2/sales/plant3d001",
        description: null,
      },
    ]);
  });

  test("two showings on one day are two rows, soonest first, only the period's; summer time is +2", async () => {
    const body = [
      showing({ id: "900002", code: "plant3d002", begin: "2030-12-22T19:00:00Z", end: "2030-12-22T20:00:00Z" }),
      showing(),
      showing({ id: "900003", code: "plant3d003", begin: "2031-01-03T10:00:00Z", end: "2031-01-03T11:00:00Z" }),
    ];
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time, e.endTime])).toEqual([
      ["900001", "2030-12-22", "18:00", "19:00"],
      ["900002", "2030-12-22", "20:00", "21:00"],
    ]);
    const summer = await run([showing({ begin: "2031-06-01T21:30:00Z", end: "2031-06-01T23:00:00Z" })], { from: "2031-06-01", to: "2031-06-30" });
    expect(summer.out.events[0]).toMatchObject({ date: "2031-06-01", time: "23:30", endTime: "01:00" });
  });

  test("the bath named with its address is the bath; a start given as its end has no end", async () => {
    const { out } = await run(
      [showing({ venue: "Sjællandsgade Bad, Sjællandsgade 12A, 2200 KøbenhavnN", address: { address1: "Sjællandsgade 12 A", address2: "", city: "København N", postal: "2200" }, end: "2030-12-22T17:00:00Z" })],
      PERIOD,
    );
    expect(out.events[0]).toMatchObject({ venue: "Sjællandsgade Bad", address: "Sjællandsgade 12A, 2200 København N", time: "18:00", endTime: null });
    const away = await run([showing({ venue: "Planted Park", address: { address1: "Plantedvej 3", postal: "2300", city: "København S" } })], PERIOD);
    expect(away.out.events[0]).toMatchObject({ venue: "Planted Park", address: "Plantedvej 3, 2300 København S" });
  });

  test("sold out by the list or by no tickets left; a cancelled one only with --include-cancelled", async () => {
    const body = [showing({ soldOut: true, left: null }), showing({ id: "900002", code: "plant3d002", left: 0 }), showing({ id: "900003", code: "plant3d003", name: "AFLYST: Planted gus" })];
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.soldOut, e.cancelled])).toEqual([
      ["900001", true, false],
      ["900002", true, false],
    ]);
    const all = await run(body, { ...PERIOD, includeCancelled: true });
    expect(all.out.events[2]).toMatchObject({ title: "Planted gus", cancelled: true, soldOut: null });
  });

  test("a membership sold for a year is no showing, and leaves the list complete", async () => {
    const { out } = await run([showing(), showing({ id: "900009", code: "plant3d009", name: "Planted medlemskab 2031", begin: "2030-12-31T23:01:00Z", end: "2031-12-31T22:59:00Z" })], { from: "2030-12-01", to: "2031-01-31" });
    expect(out).toMatchObject({ total: 1, unreadable: 0, complete: true });
  });

  test("--query searches the title", async () => {
    const body = [showing({ name: "Tirsdagsgus for kvinder" }), showing({ id: "900002", code: "plant3d002", name: "Planted Run Club" })];
    expect((await run(body, { ...PERIOD, query: "GUS kvinder" })).out.events.map((e: any) => e.title)).toEqual(["Tirsdagsgus for kvinder"]);
  });

  test("not complete: a showing of the period that cannot be read, a full page, the limit, and a period with today in it", async () => {
    expect((await run([showing(), showing({ id: "900002", code: "plant3d002", name: "" })], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([showing(), showing({ id: "900002", code: "plant3d002", begin: "snart" })], PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one outside the period says nothing about it
    expect((await run([showing(), showing({ id: "900002", code: "plant3d002", name: "", begin: "2031-01-03T10:00:00Z" })], PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    // a full page that ends inside the period may have more after it; one that reaches past it does not
    const page = (lastBegin: string) =>
      Array.from({ length: PER_PAGE }, (_, i) => showing({ id: String(910000 + i), code: `plant${i}`, begin: i === PER_PAGE - 1 ? lastBegin : "2030-12-22T17:00:00Z", end: i === PER_PAGE - 1 ? lastBegin : "2030-12-22T18:00:00Z" }));
    expect((await run(page("2030-12-30T17:00:00Z"), { ...PERIOD, limit: 300 })).out).toMatchObject({ total: PER_PAGE, complete: false });
    expect((await run(page("2031-01-05T17:00:00Z"), { ...PERIOD, limit: 300 })).out).toMatchObject({ total: PER_PAGE - 1, complete: true });
    expect((await run([showing(), showing({ id: "900002", code: "plant3d002" })], { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run([showing()], { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty list is an empty list; one that is another answer, or none of which can be read, is Drift", async () => {
    expect((await run([], PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ events: [] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run([{ ...showing(), beginAt: 1924794000 }], PERIOD))).kind).toBe("drift");
    expect((await failure(run([showing({ begin: "22.12.2030 kl. 18" })], PERIOD))).kind).toBe("drift");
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
    expect(cphOf("2030-12-22T17:00:00.000+01:00")).toMatchObject({ date: "2030-12-22", time: "17:00" });
    expect([cphOf("22.12.2030"), cphOf(null), cphOf("2030-13-40T10:00:00Z")]).toEqual([null, null, null]);
  });

  test("status words", () => {
    expect(statusOf("UDSOLGT Julegus")).toEqual({ title: "Julegus", soldOut: true, cancelled: false });
    expect(statusOf("Julegus - AFLYST")).toEqual({ title: "Julegus", soldOut: null, cancelled: true });
    expect(statusOf("Julegus (aflyst pga. sygdom)")).toEqual({ title: "Julegus", soldOut: null, cancelled: true });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
  });
});
