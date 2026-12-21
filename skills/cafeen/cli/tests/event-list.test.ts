import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { momentOf, notForAll, placeOf, priceOf, statusOf } from "../src/lib/events";
import { decodeTurbo } from "../src/lib/turbo";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

/** A value as React Router's turbo-stream writes it: one flat array, objects and lists pointing at entries by index. */
function turbo(root: unknown): unknown[] {
  const flat: unknown[] = [];
  const strings = new Map<string, number>();
  const put = (v: unknown): number => {
    if (v === null) return -5;
    if (v === undefined) return -7;
    if (typeof v === "string" && strings.has(v)) return strings.get(v)!;
    const i = flat.length;
    flat.push(0);
    if (typeof v === "string") strings.set(v, i);
    if (Array.isArray(v)) flat[i] = v.map(put);
    else if (typeof v === "object") flat[i] = Object.fromEntries(Object.entries(v as object).map(([k, x]) => [`_${put(k)}`, put(x)]));
    else flat[i] = v;
    return i;
  };
  put(root);
  return flat;
}
const page = (fbEvents: unknown[], events: unknown[] = []) => turbo({ "routes/index": { data: { latestPosts: [], events, fbEvents } } });
const answer = (flat: unknown) => new Response(JSON.stringify(flat), { headers: { "content-type": "text/x-script; charset=utf-8" } });

const run = async (body: unknown, args: Record<string, unknown>) => {
  const f = fakeFetch(() => answer(body));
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

type E = { id?: string; name?: string; start?: string; end?: string; description?: string | null; place?: object | null; times?: object[]; canceled?: boolean };
// A Facebook event as the front page's data carries it.
const fb = (e: E = {}) => ({
  id: e.id ?? "9000001",
  name: e.name ?? "Planted Quiz Night",
  start_time: e.start ?? "2030-12-18T17:15:00+0100",
  ...(e.end ? { end_time: e.end } : {}),
  place: e.place === undefined ? { name: "Universitetsparken 15C, 2100 Copenhagen, Denmark" } : e.place,
  description: e.description === undefined ? "Bring your team\nand your brain" : e.description,
  cover: { offset_x: 50, offset_y: 37, source: "https://img.example/1.jpg", id: "1" },
  ...(e.times ? { event_times: e.times } : {}),
  ...(e.canceled !== undefined ? { is_canceled: e.canceled } : {}),
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an event into a row with one request for the front page's data, saying who asks", async () => {
    const { out, calls } = await run(page([fb()]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://cafeen.org/.data?_routes=routes%2Findex"]]);
    expect(calls[0]!.headers["user-agent"]).toBe("cph-activities (+https://github.com/hoaj/cph-activities)");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "fb-9000001",
        title: "Planted Quiz Night",
        date: "2030-12-18",
        time: "17:15",
        endTime: null,
        venue: "Caféen?",
        address: "Universitetsparken 15C, 2100 København Ø",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: null,
        soldOut: null,
        cancelled: false,
        url: "https://cafeen.org/event/fb-9000001",
        ticketUrl: null,
        description: "Bring your team and your brain",
      },
    ]);
  });

  test("Copenhagen clock time in summer too, and an end in the night after", async () => {
    const { out } = await run(page([fb({ start: "2030-09-10T12:00:00+0200", end: "2030-09-11T02:00:00+0200" })]), { from: "2030-09-01", to: "2030-09-30" });
    expect(out.events[0]).toMatchObject({ date: "2030-09-10", time: "12:00", endTime: "02:00" });
    // a time Facebook gives in UTC is the same moment
    expect(momentOf("2030-12-18T16:15:00Z")).toMatchObject({ date: "2030-12-18", time: "17:15" });
    // one that runs over days ends on no clock time of its first day
    expect((await run(page([fb({ end: "2030-12-21T02:00:00+0100" })]), PERIOD)).out.events[0]).toMatchObject({ time: "17:15", endTime: null });
  });

  test("each time of a recurring event, and two events on one day, are rows of their own, soonest first, only the period's", async () => {
    const times = [
      { id: "9100002", start_time: "2030-12-18T20:00:00+0100" },
      { id: "9100001", start_time: "2030-12-18T17:15:00+0100", end_time: "2030-12-18T19:00:00+0100" },
      { id: "9100003", start_time: "2031-01-08T17:15:00+0100" },
    ];
    const { out } = await run(page([fb({ id: "9100000", times }), fb({ id: "9000002", name: "Julebingo", start: "2030-12-18T18:00:00+0100" })]), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime, e.url])).toEqual([
      ["fb-9100001", "17:15", "19:00", "https://cafeen.org/event/fb-9100001"],
      ["fb-9000002", "18:00", null, "https://cafeen.org/event/fb-9000002"],
      ["fb-9100002", "20:00", null, "https://cafeen.org/event/fb-9100002"],
    ]);
  });

  test("a sold-out party; a cancelled one only with --include-cancelled, by its title or by Facebook", async () => {
    const body = page([fb({ name: "UDSOLGT: Julefrokost" }), fb({ id: "2", name: "Julebingo – AFLYST" }), fb({ id: "3", name: "Pub Quiz", canceled: true })]);
    const { out } = await run(body, PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Julefrokost", soldOut: true, cancelled: false });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events.map((e: any) => [e.title, e.cancelled])).toEqual([
      ["Julefrokost", false],
      ["Julebingo", true],
      ["Pub Quiz", true],
    ]);
  });

  test("free entry is free; on a condition it is free: null with the text; no price said is null", async () => {
    const body = page([
      fb({ id: "1", description: "Livemusik\n***Torsdag kl. 20 (fri entré)***" }),
      fb({ id: "2", description: "Fri entré for medlemmer, 30 kr. for andre" }),
      fb({ id: "3", description: "En øl koster 25 kr." }),
    ]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.priceDKK, e.free, e.priceText])).toEqual([
      [0, true, "fri entré"],
      [null, null, "Fri entré for medlemmer, 30 kr"],
      [null, null, null],
    ]);
  });

  test("leaves out the association's meetings and what is for members or one study's students only", async () => {
    const body = page([
      fb({ id: "1", name: "Bestyrelsesmøde på C?" }),
      fb({ id: "2", name: "Ekstraordinær generalforsamling" }),
      fb({ id: "3", name: "Medlemsfest", description: "Kun for medlemmer af Caféen?" }),
      fb({ id: "4", name: "Kemikerfrebar", description: "Only for chemistry students" }),
      fb({ id: "5", name: "Matematikfrebar", description: "Alle er velkomne. 10 kr. rabat for medlemmer" }),
      fb({ id: "6", name: "Pub Quiz", description: "Members only!" }),
    ]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["Matematikfrebar"]);
  });

  test("a place in the two kommuner keeps its own name and address; one outside them, or with no postcode, is left out", async () => {
    const body = page([
      fb({ id: "1", name: "Black March", place: { name: "Jagtvej 155D, 2200 København N, Denmark" } }),
      fb({ id: "2", name: "Udflugt", place: { name: "Kastrup Strandpark", location: { street: "Amager Strandvej 301", zip: "2770", city: "Kastrup" } } }),
      fb({ id: "3", name: "Somewhere", place: { name: "Et sted" } }),
      fb({ id: "4", name: "At home", place: { name: "Caféen?" } }),
      fb({ id: "5", name: "No place", place: null }),
    ]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.title, e.venue, e.address])).toEqual([
      ["Black March", "Jagtvej 155D", "Jagtvej 155D, 2200 København N"],
      ["At home", "Caféen?", "Universitetsparken 15C, 2100 København Ø"],
      ["No place", "Caféen?", "Universitetsparken 15C, 2100 København Ø"],
    ]);
  });

  test("an event written on the site itself is a whole day, each day of one over several days", async () => {
    const events = [
      { id: 1852, title: "Julebar", startDate: "2030-12-11T11:00:00.000Z", description: "Gløgg", createdAt: ["D", 0], published: true },
      { id: 1853, title: "Rusuge", startDate: "2030-12-29", endDate: "2030-12-30" },
    ];
    expect((await run(page([], events), PERIOD)).out.events.map((e: any) => [e.id, e.date, e.time, e.url])).toEqual([
      ["1852", "2030-12-11", null, "https://cafeen.org/event/1852"],
      ["1853-2030-12-29", "2030-12-29", null, "https://cafeen.org/event/1853"],
      ["1853-2030-12-30", "2030-12-30", null, "https://cafeen.org/event/1853"],
    ]);
  });

  test("--query searches the title and the text", async () => {
    const body = page([fb({ id: "1", name: "A", description: "Julebingo med præmier" }), fb({ id: "2", name: "B", description: null })]);
    expect((await run(body, { ...PERIOD, query: "PRÆMIER julebingo" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: an event of the period that cannot be read, the limit, a period with today in it, and a full page of Facebook events", async () => {
    expect((await run(page([fb(), fb({ id: "2", start: "snart" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([fb(), fb({ id: "2", name: "" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // one dated outside the period says nothing about it
    expect((await run(page([fb(), fb({ id: "2", name: "", start: "2031-02-01T17:00:00+0100" })]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([fb(), fb({ id: "2" })]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([fb()]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    // 25 events, the earliest on the first day asked: events before it may be cut off
    const full = (first: string) => page(Array.from({ length: 25 }, (_, i) => fb({ id: String(i + 1), start: i === 24 ? first : "2030-12-20T17:15:00+0100" })));
    expect((await run(full("2030-12-01T17:15:00+0100"), PERIOD)).out).toMatchObject({ complete: false });
    expect((await run(full("2030-11-30T17:15:00+0100"), PERIOD)).out).toMatchObject({ complete: true });
  });

  test("an empty page is an empty list; an answer of another shape, or none of whose events can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ events: [] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run(turbo({ "routes/calendar": { data: { fbEvents: [] } } }), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ id: "1", title: "Quiz", start: "2030-12-18" }]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([fb({ start: "snart" })]), PERIOD))).kind).toBe("drift");
    expect((await failure(run([{ _1: 99 }, "x"], PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("the turbo-stream decoder: pointers, shared values, dates and constants", () => {
    expect(decodeTurbo([{ _1: 2, _3: -5, _4: -7, _5: 6 }, "a", [7, 7], "b", "c", "d", ["D", 0], 3])).toEqual({ a: [3, 3], b: null, c: undefined, d: "1970-01-01T00:00:00.000Z" });
    expect(() => decodeTurbo([{ _1: 2 }, "a", ["P", 1]])).toThrow();
  });

  test("places, prices, status words and who it is for", () => {
    expect(placeOf({ name: "Universitetsparken 15C, 2100 Copenhagen, Denmark" })).toEqual({ venue: "Caféen?", address: "Universitetsparken 15C, 2100 København Ø" });
    expect(placeOf({ name: "Frederiksberg Have", location: { zip: "2000", city: "Frederiksberg" } })).toEqual({ venue: "Frederiksberg Have", address: null });
    expect(placeOf({ name: "Dragør Havn, 2791 Dragør" })).toBe(null);
    expect(priceOf("Free entry for everyone!")).toEqual({ priceDKK: 0, free: true, priceText: "Free entry for everyone" });
    expect(priceOf("free entry before 22")).toMatchObject({ free: null, priceText: "free entry before 22" });
    expect(priceOf("Fri entré (for medlemmer)")).toMatchObject({ free: null, priceText: "Fri entré (for medlemmer)" });
    for (const t of ["No free entry", "Der er ikke gratis adgang"]) expect(priceOf(t)).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(statusOf("Pub Quiz (cancelled)")).toEqual({ title: "Pub Quiz", soldOut: null, cancelled: true });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
    expect(notForAll("Fysikfrebar", "Kun for fysikstuderende")).toBe(true);
    expect(notForAll("Fysikfrebar", "Arrangeret af fysikstuderende, alle er velkomne")).toBe(false);
    for (const t of ["Open for DIKU students only", "Free concert only for members", "Gratis fest kun for medlemmer", "Not a big night. Only for members"]) expect(notForAll("Frebar", t)).toBe(true);
    // words that do not close the event to others
    for (const t of ["Not only for students, everyone is welcome", "Ikke kun for studerende", "This is not a members only event", "Not for students only", "Discount only for members", "The free shots are only for members", "Rabat kun for medlemmer"])
      expect([t, notForAll("Frebar", t)]).toEqual([t, false]);
  });
});
