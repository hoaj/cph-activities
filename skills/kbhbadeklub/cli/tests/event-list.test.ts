import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { clockOf, isGuestGus, saunaOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const page = (data: unknown[], over: Record<string, unknown> = {}) => ({ data, meta: { total: data.length, page: 1, perPage: 200, lastPage: 1, categories: [], trainers: [], currency: "DKK", timezone: "Europe/Oslo", ...over } });
const run = async (body: unknown | ((url: URL) => unknown), args: Record<string, unknown>) => {
  const f = fakeFetch((req: any) => json(typeof body === "function" ? (body as (u: URL) => unknown)(new URL(req.url)) : body));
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

type A = { id?: string; title?: string; category?: string; start?: string; end?: string | null; price?: number; paid?: boolean; full?: boolean; membersOnly?: boolean; guestsAllowed?: boolean; location?: unknown };
// An activity in the list, as captured.
const activity = (a: A = {}) => ({
  id: a.id ?? "90001",
  title: a.title ?? "Guest gus",
  type: "1033",
  slug: "guest-gus",
  category: a.category ?? "Guest gus",
  categoryColor: "yellow",
  allDay: false,
  start: a.start ?? "2030-12-22T19:00:00",
  end: a.end === undefined ? "2030-12-22T20:00:00" : a.end,
  deadline: null,
  location: a.location ?? null,
  image: null,
  trainers: [{ id: 1, name: "Planted Gusmester", image: null }],
  paid: a.paid ?? true,
  price: a.price ?? 130,
  spots: 11,
  taken: 4,
  full: a.full ?? false,
  waitingList: false,
  membersOnly: a.membersOnly ?? false,
  guestsAllowed: a.guestsAllowed ?? true,
  ended: false,
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a guest gus into a row with one request for the period", async () => {
    const { out, calls } = await run(page([activity()]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://kbhbadeklub.dk/web/api/v1/group/36/website/activities?from=2030-12-01&to=2030-12-31&per_page=200&page=1"]]);
    expect(calls[0]!.headers["user-agent"]).toBe("cph-activities (+https://github.com/hoaj/cph-activities)");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "90001",
        title: "Guest gus",
        date: "2030-12-22",
        time: "19:00",
        endTime: "20:00",
        venue: "Københavns Badeklub, flydende sauna ved Fisketorvet",
        address: "Kalvebod Brygge 55, 1560 København V",
        area: "cph",
        priceDKK: 130,
        free: false,
        priceText: "130 kr.",
        soldOut: null,
        cancelled: false,
        url: "https://kbhbadeklub.dk/da/activities/90001",
        ticketUrl: "https://kbhbadeklub.dk/da/activities/90001",
        description: null,
      },
    ]);
  });

  test("two sessions on one evening are two rows, soonest first, only the period's", async () => {
    const body = page([
      activity({ id: "90002", start: "2030-12-22T20:30:00", end: "2030-12-22T21:30:00" }),
      activity(),
      activity({ id: "90003", start: "2031-01-03T19:30:00", end: "2031-01-03T20:30:00" }),
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time, e.endTime])).toEqual([["90001", "2030-12-22", "19:00", "20:00"], ["90002", "2030-12-22", "20:30", "21:30"]]);
  });

  test("members' gus and the guest sauna are left out, and are not unreadable", async () => {
    const body = page([
      activity(),
      activity({ id: "2", title: "Member gus", category: "Member gus", price: 0, paid: false, membersOnly: true, guestsAllowed: false }),
      // a paid gus in the members' category, marked members only
      activity({ id: "3", title: "Nytårsgus", category: "Member gus", price: 75, membersOnly: true }),
      // the category alone says it is the members'
      activity({ id: "4", title: "Nytårsgus", category: "Member gus", price: 75, membersOnly: false }),
      // open to guests, but a two-hour sauna booking without a gus
      activity({ id: "5", title: "Guest sauna", category: "Guest sauna", start: "2030-12-22T09:00:00", end: "2030-12-22T11:00:00" }),
      // a gus closed to guests
      activity({ id: "6", title: "Gus", category: "Gus", guestsAllowed: false }),
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["90001"]);
    expect(out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("a full session is sold out; a cancelled one only with --include-cancelled; a free one is free", async () => {
    const body = page([activity({ full: true }), activity({ id: "2", title: "AFLYST: Guest gus" }), activity({ id: "3", title: "Juleguest gus", price: 0, paid: false })]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.soldOut, e.priceDKK, e.free, e.priceText])).toEqual([["90001", true, 130, false, "130 kr."], ["3", null, 0, true, "Gratis"]]);
    const all = (await run(body, { ...PERIOD, includeCancelled: true })).out.events;
    expect(all.find((e: any) => e.id === "2")).toMatchObject({ title: "Guest gus", cancelled: true });
  });

  test("a session the list places at Islands Brygge gets that sauna", async () => {
    const { out } = await run(page([activity({ location: "Badezone Halfdansgade" })]), PERIOD);
    expect(out.events[0]).toMatchObject({ venue: "Københavns Badeklub, sauna ved Badezone Halfdansgade (Islands Brygge)", address: null, area: "cph" });
  });

  test("--query searches the title and the sauna", async () => {
    const body = page([activity(), activity({ id: "2", title: "Nytårs guest gus" })]);
    expect((await run(body, { ...PERIOD, query: "NYTÅRS" })).out.events.map((e: any) => e.id)).toEqual(["2"]);
    expect((await run(body, { ...PERIOD, query: "fisketorvet" })).out.total).toBe(2);
  });

  test("pages until the last; asks the period, never past it", async () => {
    const { out, calls } = await run((u: URL) => (u.searchParams.get("page") === "1" ? page([activity()], { lastPage: 2 }) : page([activity({ id: "2", start: "2030-12-27T19:30:00", end: null })], { page: 2, lastPage: 2 })), PERIOD);
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2"]);
    expect(out).toMatchObject({ total: 2, complete: true });
    expect(out.events[1]).toMatchObject({ time: "19:30", endTime: null });
  });

  test("not complete: paging that never ends, a session that cannot be read, the limit, and a period with today in it", async () => {
    const endless = await run((u: URL) => page([activity({ id: `9${u.searchParams.get("page")}` })], { lastPage: 9 }), PERIOD);
    expect(endless.calls).toHaveLength(3);
    expect(endless.out).toMatchObject({ complete: false });
    expect((await run(page([activity(), activity({ id: "2", start: "2030-12-23T19:00:00Z" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([activity(), activity({ id: "2", title: " " })]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one dated outside the period says nothing about it
    expect((await run(page([activity(), activity({ id: "2", title: " ", start: "2031-01-03T19:00:00" })]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([activity(), activity({ id: "2" })]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([activity()]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty period is an empty list; another answer, one none of which can be read, or another clock is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run([activity()], PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ ...activity(), membersOnly: undefined }]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([activity({ start: "22.12.2030 19:00" })]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([activity()], { timezone: "UTC" }), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    const f = fakeFetch(() => json(page([])));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const bad = eventList.run((eventList.args as any).parse({ from: "2030-12-02", to: "2030-12-01" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} });
    expect((await failure(bad)).kind).toBe("input");
    expect(f.calls).toHaveLength(0);
  });
});

describe("helpers", () => {
  test("times on Copenhagen's clock, without a zone", () => {
    expect(clockOf("2030-12-22T19:00:00")).toEqual({ date: "2030-12-22", time: "19:00" });
    expect(clockOf("2030-12-22T19:30")).toEqual({ date: "2030-12-22", time: "19:30" });
    for (const t of ["2030-12-22T19:00:00Z", "2030-12-22T19:00:00+01:00", "2030-02-30T19:00:00", "2030-12-22", null]) expect(clockOf(t)).toBe(null);
  });

  test("status words and the guest gus rule", () => {
    expect(statusOf("Guest gus – CANCELLED")).toEqual({ title: "Guest gus", soldOut: null, cancelled: true });
    expect(statusOf("UDSOLGT: Guest gus")).toEqual({ title: "Guest gus", soldOut: true, cancelled: false });
    expect(statusOf("Gæstegus")).toEqual({ title: "Gæstegus", soldOut: null, cancelled: false });
    expect(isGuestGus({ id: "1", title: "Gæstegus", category: "Gæstegus", start: "", membersOnly: false })).toBe(true);
    expect(isGuestGus({ id: "1", title: "Medlemsgus", category: null, start: "", membersOnly: false })).toBe(false);
    expect(isGuestGus({ id: "1", title: "Guest sauna, August", category: "Guest sauna", start: "", membersOnly: false })).toBe(false);
    expect(saunaOf({ id: "1", title: "Guest gus Islands Brygge", start: "", membersOnly: false }).address).toBe(null);
    expect(saunaOf({ id: "1", title: "Guest gus", start: "", membersOnly: false, location: { name: "Havnebadet Fisketorvet" } }).address).toBe("Kalvebod Brygge 55, 1560 København V");
  });
});
