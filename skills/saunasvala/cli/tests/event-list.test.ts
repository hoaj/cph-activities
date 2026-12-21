import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { idOf, inKommunerne, isMembersOnly, localOf, placeOf, priceOf } from "../src/lib/events";
import { decodeTurbo, firstLine } from "../src/lib/turbo";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

/** A value as the site sends it: a turbo-stream's flat list, each value an entry of its own. */
const encode = (root: unknown): unknown[] => {
  const flat: unknown[] = [];
  const add = (v: unknown): number => {
    if (v === null) return -5;
    if (v === undefined) return -7;
    const i = flat.push(null) - 1;
    if (Array.isArray(v)) flat[i] = v.map(add);
    else if (typeof v === "object") flat[i] = Object.fromEntries(Object.entries(v).map(([k, x]) => [`_${add(k)}`, add(x)]));
    else flat[i] = v;
    return i;
  };
  add(root);
  return flat;
};

type E = { id?: string; start?: string; end?: string; place?: string[] | null; status?: string; price?: object | null; zone?: string };
// A showing on a gus type's page, as captured.
const showing = (e: E = {}) => ({
  eventId: e.id ?? "planted-1",
  experienceName: "Planted  gus ",
  checkoutHref: `/checkout/aaa1?eventId=${e.id ?? "planted-1"}`,
  startTime: e.start ?? "2030-12-22T19:00:00",
  endTime: e.end ?? "2030-12-22T20:00:00",
  timeZone: e.zone ?? "Europe/Copenhagen",
  location: e.place === null ? null : { id: "p", displayName: e.place ?? ["Sluseholmen 2 - 4", "2450 København"] },
  status: e.status ?? "available",
  availableSeats: 5,
  description: null,
  price: e.price ?? null,
});
const kr = (n: number) => ({ amountCents: n * 100, currency: "DKK", exponent: 2 });
type X = { id?: string; name?: string; description?: string; from?: boolean; unavailable?: boolean };
const page = (events: unknown[], x: X = {}) => ({
  "routes/experience/route": {
    data: {
      experience: { id: x.id ?? "aaa1", name: x.name ?? "Planted gus", description: x.description ?? "**Varme**\\\nog ro" },
      events,
      defaultPrice: kr(200),
      showFromPrice: x.from ?? true,
      availabilityUnavailable: x.unavailable ?? false,
    },
  },
});

const ORIGIN = "https://sauna-svala.understory.io";
const script = (body: string) => new Response(body, { headers: { "content-type": "text/x-script" } });
/** Runs the command on a front page that links to each of `pages` by its id. */
const run = async (pages: Record<string, unknown>, args: Record<string, unknown>, front?: string) => {
  const f = fakeFetch((req) => {
    const id = /\/experience\/(.+)\.data/.exec(req.url)?.[1];
    if (id) return typeof pages[id] === "string" ? script(pages[id] as string) : script(JSON.stringify(encode(pages[id])));
    const links = Object.keys(pages).map((p) => `<a href="/experience/${p}">x</a><a href="/experience/${p}">y</a>`).join("");
    return new Response(front ?? `<!doctype html><html><body>${links}</body></html>`, { headers: { "content-type": "text/html" } });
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
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a showing into a row: the front page, then each gus type's data once", async () => {
    const { out, calls } = await run({ aaa1: page([showing()]), bbb2: page([], { id: "bbb2" }) }, PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ["GET", `${ORIGIN}/`],
      ["GET", `${ORIGIN}/experience/aaa1.data?_routes=routes%2Fexperience%2Froute`],
      ["GET", `${ORIGIN}/experience/bbb2.data?_routes=routes%2Fexperience%2Froute`],
    ]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-1",
        title: "Planted gus",
        date: "2030-12-22",
        time: "19:00",
        endTime: "20:00",
        venue: "Sauna Svala",
        address: "Sluseholmen 2 - 4, 2450 København",
        area: "cph",
        priceDKK: 200,
        free: false,
        priceText: "Fra 200 kr.",
        soldOut: null,
        cancelled: false,
        url: `${ORIGIN}/experience/aaa1`,
        ticketUrl: `${ORIGIN}/checkout/aaa1?eventId=planted-1`,
        description: "Varme og ro",
      },
    ]);
  });

  test("two showings a day are two rows, soonest first across gus types, only the period's", async () => {
    const { out } = await run(
      {
        aaa1: page([showing({ id: "late" }), showing({ id: "early", start: "2030-12-22T17:30:00", end: "2030-12-22T18:30:00" }), showing({ id: "next-year", start: "2031-01-02T12:00:00" })]),
        bbb2: page([showing({ id: "between", start: "2030-12-22T18:00:00" })], { id: "bbb2" }),
      },
      PERIOD,
    );
    expect(out.events.map((e: any) => e.id)).toEqual(["early", "between", "late"]);
  });

  test("sold out; a cancelled one only with --include-cancelled", async () => {
    const pages = { aaa1: page([showing({ id: "full", status: "soldOut" }), showing({ id: "off", status: "cancelled" })]) };
    expect((await run(pages, PERIOD)).out.events).toMatchObject([{ id: "full", soldOut: true, cancelled: false }]);
    expect((await run(pages, { ...PERIOD, includeCancelled: true })).out.events).toMatchObject([{ id: "full" }, { id: "off", soldOut: null, cancelled: true }]);
  });

  test("a showing's own price goes before the page's; a course over two days is on its first, with no end", async () => {
    const { out } = await run({ aaa1: page([showing({ price: kr(350), start: "2030-12-21T10:00:00", end: "2030-12-22T16:00:00" })], { from: false }) }, PERIOD);
    expect(out.events).toMatchObject([{ date: "2030-12-21", time: "10:00", endTime: null, priceDKK: 350, priceText: "350 kr." }]);
  });

  test("leaves out other kommuner and members' sessions, which do not make the list incomplete", async () => {
    const { out } = await run(
      {
        aaa1: page([showing({ id: "in" }), showing({ id: "kastrup", place: ["Amagerstrandvej 301", "2770 København S"] }), showing({ id: "ishoej", place: ["Skovvej 52", "2635 Ishøj"] }), showing({ id: "sweden", place: ["362 56 Ryd"] })]),
        bbb2: page([showing({ id: "members" })], { id: "bbb2", description: "Kun for medlemmer" }),
      },
      PERIOD,
    );
    expect(out).toMatchObject({ total: 1, unreadable: 0, complete: true });
    expect(out.events[0].id).toBe("in");
  });

  test("--query searches the title and the text", async () => {
    const pages = { aaa1: page([showing({ id: "a" })], { description: "Åndedræt og ro" }), bbb2: page([showing({ id: "b" })], { id: "bbb2" }) };
    expect((await run(pages, { ...PERIOD, query: "GUS åndedræt" })).out.events.map((e: any) => e.id)).toEqual(["a"]);
  });

  test("not complete: a start or place that cannot be read, dates the page could not get, the limit, and a period with today in it", async () => {
    const list = async (events: unknown[], args: object = {}, x: X = {}) => (await run({ aaa1: page(events, x) }, { ...PERIOD, ...args })).out;
    expect(await list([showing(), showing({ id: "2", start: "Snart" })])).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect(await list([showing(), showing({ id: "2", zone: "Asia/Tokyo" })])).toMatchObject({ unreadable: 1, complete: false });
    expect(await list([showing(), showing({ id: "2", place: null })])).toMatchObject({ unreadable: 1, complete: false });
    expect(await list([showing(), showing({ id: "2", place: ["Et sted"] })])).toMatchObject({ unreadable: 1, complete: false });
    expect(await list([showing(), showing({ id: "2", place: null, start: "2031-01-03T10:00:00" })])).toMatchObject({ unreadable: 0, complete: true });
    expect(await list([], {}, { unavailable: true })).toMatchObject({ total: 0, complete: false });
    expect(await list([showing(), showing({ id: "2" })], { limit: 1 })).toMatchObject({ total: 2, complete: false });
    expect((await run({ aaa1: page([showing()]) }, { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("data with values sent later (more lines) is read too; no dates is an empty list", async () => {
    expect((await run({ aaa1: `${JSON.stringify(encode(page([showing()])))}\nP9:-5\n` }, PERIOD)).out).toMatchObject({ total: 1, complete: true });
    expect((await run({ aaa1: page([]) }, PERIOD)).out).toMatchObject({ events: [], complete: true });
  });

  test("another answer is Drift: no gus types, no stream, another shape, showings none of which can be read", async () => {
    expect((await failure(run({}, PERIOD, "<html><body>Hej</body></html>"))).kind).toBe("drift");
    expect((await failure(run({ aaa1: "<html></html>" }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ aaa1: { "routes/experience/route": { data: { dates: [] } } } }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ aaa1: page([showing({ start: "Snart" })]) }, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run({}, { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("prices", () => {
    expect(priceOf(kr(200), true)).toEqual({ priceDKK: 200, free: false, priceText: "Fra 200 kr." });
    expect(priceOf(kr(0), false)).toEqual({ priceDKK: 0, free: true, priceText: "Gratis" });
    // the cheapest of several tickets costing nothing does not make it free for all
    expect(priceOf(kr(0), true)).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf({ ...kr(20), currency: "EUR" }, false)).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf(null, true)).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("places and postcodes", () => {
    expect(placeOf({ displayName: ["Sluseholmen 2 - 4", "2450 København"] })).toEqual({ address: "Sluseholmen 2 - 4, 2450 København", postcode: 2450 });
    expect(placeOf({ displayName: ["362 56 Ryd"] })?.postcode).toBe(36256);
    expect([placeOf({ displayName: [] }), placeOf(null)]).toEqual([null, null]);
    expect([1432, 2000, 2300, 2450, 2500, 2700, 2720].every(inKommunerne)).toBe(true);
    expect([2635, 2770, 2791, 2600, 2900, 36256].some(inKommunerne)).toBe(false);
  });

  test("members' sessions, not a member's discount", () => {
    expect(isMembersOnly("Medlemsgus", null)).toBe(true);
    expect(isMembersOnly("Saunagus", "Kun for medlemmer.")).toBe(true);
    expect(isMembersOnly("Kvindegus - kun for kvinder", "Rabat for medlemmer")).toBe(false);
  });

  test("starts, links and the stream", () => {
    expect(localOf("2030-07-01T09:05:00", "Europe/Copenhagen")).toEqual({ date: "2030-07-01", time: "09:05" });
    expect([localOf("2030-02-30T09:00:00", "Europe/Copenhagen"), localOf(null, "Europe/Copenhagen")]).toEqual([null, null]);
    // a start in UTC or with an offset is no local time
    expect([localOf("2030-07-01T09:05:00Z", "Europe/Copenhagen"), localOf("2030-07-01T09:05:00+02:00", "Europe/Copenhagen")]).toEqual([null, null]);
    expect(["/experience/ab-1", "/da/experience/ab-1?x=1", `${ORIGIN}/experience/ab-1`, "/checkout"].map(idOf)).toEqual(["ab-1", "ab-1", "ab-1", undefined]);
    expect(decodeTurbo([{ _1: 2, _3: -5 }, "a", [4, 4], "b", "x"])).toEqual({ a: ["x", "x"], b: null });
    expect(decodeTurbo([[1, 2], ["P", 9], ["D", 0]])).toEqual([undefined, "1970-01-01T00:00:00.000Z"]);
    expect(() => decodeTurbo([[7]])).toThrow();
    expect(() => firstLine({})).toThrow();
  });
});
