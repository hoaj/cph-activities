import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const KEY = "eyJplanted.eyJplanted.planted-key";
const session = (over: Record<string, unknown> = {}) => ({
  id: "planted-1", name: "Saunagus", description: "Planted gus.\nMedbring håndklæde.", date: "2030-12-22", time: "17:00:00", duration: 60, price: 200,
  max_participants: 19, current_participants: 8, block_new_bookings: false, location: "Havkajakvej, Amagerstrand", group_types: { is_private: false }, ...over,
});
const run = async (body: unknown, args: Record<string, unknown>, script = `x("${site.origin}","${KEY}")`) => {
  const f = fakeFetch((req) => {
    const url = new URL(req.url);
    if (url.pathname === "/sessions") return new Response('<script src="/_next/static/chunks/a.js"></script><script src="/_next/static/chunks/b.js"></script>', { headers: { "content-type": "text/html" } });
    if (url.pathname.endsWith("/a.js")) return new Response('y("eyJother.eyJother.other")');
    if (url.pathname.endsWith("/b.js")) return new Response(script);
    return Response.json(body);
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as Failure;
  }
  throw new Error("expected a failure");
};
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads the public key from the page's script and asks only for the fields a row needs, of sessions open to all", async () => {
    const { out, calls } = await run([session()], PERIOD);
    const last = calls.at(-1)!;
    const url = new URL(last.url);
    expect(url.origin + url.pathname).toBe(`${site.origin}/rest/v1/sessions`);
    expect(url.searchParams.getAll("date")).toEqual(["gte.2030-12-01", "lte.2030-12-31"]);
    expect(url.searchParams.get("group_types.is_private")).toBe("is.false");
    expect(url.searchParams.get("select")).not.toMatch(/bookings\b(?<!new_bookings)|employees|notes|\*/);
    expect(last.headers.apikey).toBe(KEY);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-1", title: "Saunagus", date: "2030-12-22", time: "17:00", endTime: "18:00", venue: "Inipi Amagerstrand", address: "Havkajakvej 8, 2300 København S",
        area: "kbh", priceDKK: 200, free: false, priceText: "200 kr.", soldOut: null, cancelled: false,
        url: "https://www.inipi.dk/sessions?type=Fyraftensgus", ticketUrl: "https://www.inipi.dk/sessions?type=Fyraftensgus", description: "Planted gus. Medbring håndklæde.",
      },
    ]);
  });

  test("two sessions at the same start are two rows, soonest first; a private one is none", async () => {
    const { out } = await run([session({ id: "b", time: "19:00:00" }), session({ id: "a" }), session({ id: "c" }), session({ id: "p", group_types: { is_private: true } })], PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time])).toEqual([["a", "17:00"], ["c", "17:00"], ["b", "19:00"]]);
    expect(out.complete).toBe(true);
  });

  test("sold out when every place is taken or Inipi has closed the booking; an end past midnight; another place", async () => {
    const { out } = await run([session({ id: "a", current_participants: 19 }), session({ id: "b", block_new_bookings: true }), session({ id: "c", time: "23:30:00", location: "Planted Havn 1" })], PERIOD);
    expect(out.events.map((e: any) => [e.id, e.soldOut, e.endTime, e.address])).toEqual([
      ["a", true, "18:00", "Havkajakvej 8, 2300 København S"],
      ["b", true, "18:00", "Havkajakvej 8, 2300 København S"],
      ["c", null, "00:30", "Planted Havn 1"],
    ]);
  });

  test("--query searches the title and the text", async () => {
    const { out } = await run([session({ id: "a", name: "Nytårsgus" }), session({ id: "b" })], { ...PERIOD, query: "NYTARS" });
    expect(out.events.map((e: any) => e.id)).toEqual(["a"]);
  });

  test("not complete: a session that cannot be read, the limit, and a full answer of the service", async () => {
    expect((await run([session(), session({ id: "b", time: "snart" })], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([session(), session({ id: "b", date: "2030-02-30" })], PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run([session(), session({ id: "b" })], { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    const many = Array.from({ length: 1000 }, (_, i) => session({ id: `p${i}`, group_types: { is_private: i > 0 } }));
    expect((await run(many, PERIOD)).out).toMatchObject({ total: 1, complete: false });
  });

  test("no sessions is an empty list; an answer of another shape is Drift", async () => {
    expect((await run([], PERIOD)).out).toMatchObject({ events: [], total: 0, complete: true });
    expect((await failure(run({ sessions: [] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run([session({ time: "kl. 18" })], PERIOD))).kind).toBe("drift");
  });

  test("a page script without the key fails", async () => {
    expect(String((await failure(run([session()], PERIOD, "x()"))).message)).toContain("public key");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run([], { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});
