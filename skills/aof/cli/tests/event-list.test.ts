import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dayOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type G = Record<string, unknown>;
// A course as the search gives it, as captured.
const card = (over: G = {}) => ({
  id: "101", url: "/kreativ-fritid/syning/planted-syning-4827100001", title: "Planted syning", location: "Plantedvej 1, København N", weekday: "Lørdag", startDate: "12. januar, 2030", date: "1/12/2030 12:00:00 AM",
  fromTime: "10:00", toTime: "15:00", numberOfLessons: "1", lessonLength: "6", teacher: "Planted Teacher", price: 335, hasStarted: true, description: null, ...over,
});
const KEYS = ["København", "Frederiksberg", "2500  Valby", "2791  Dragør", "5700  Svendborg", "5881  Skårup Fyn", "8000  Aarhus C"];
const FACETS = {
  zipcodes: { list: KEYS.map((key) => ({ key })) },
  categories: { list: [{ value: "Kreativ fritid", path: "", children: [{ value: "Syning", path: "/kreativ-fritid/syning" }, { value: "Maleri", path: "/kreativ-fritid/maleri" }] }] },
};
const seat = (umbracoId: number, over: G = {}) => ({ umbracoId, availableSeats: 5, maxNumberOfSeats: 9, showWaitList: false, showIsClosed: false, labels: [], ...over });
const page = (place: G, text: string) =>
  `<html><head><script type="application/ld+json">${JSON.stringify({ Event: [{ "@type": "Event", name: "Planted", location: [place] }] })}</script></head><body><h1>Planted</h1><div class="prose">${text}</div><div class="prose">Other courses</div></body></html>`;
const PLACE = { name: "Planted Skole", address: { streetAddress: "Plantedvej 1", addressLocality: "København N", postalCode: "2200" } };

/** The site with these courses, `size` on a page. */
const run = async (cards: unknown[], args: G = {}, o: { seats?: unknown[]; html?: (path: string) => string; size?: number; keys?: string[] } = {}) => {
  const size = o.size ?? 24;
  const f = fakeFetch((c: { url: string }) => {
    const url = new URL(c.url);
    if (url.pathname === "/api/Search/NewSearch") {
      const n = Number(url.searchParams.get("page"));
      const facets = o.keys ? { ...FACETS, zipcodes: { list: o.keys.map((key) => ({ key })) } } : FACETS;
      return Response.json({ page: n, pageSize: size, totalCount: cards.length, facets, cards: url.searchParams.has("filters") ? cards.slice(n * size, (n + 1) * size) : [], results: null });
    }
    if (url.pathname === "/api/Search/AvailableSeats") return Response.json(o.seats ?? url.searchParams.get("courses")!.split(",").map((id) => seat(Number(id))));
    return new Response(o.html?.(url.pathname) ?? page(PLACE, "<p>Planted <b>text</b>.</p><p>Bring&nbsp;cloth.</p>"), { headers: { "content-type": "text/html" } });
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const parsed = (eventList.args as any).parse({ from: "2030-01-01", to: "2030-01-31", ...args });
  const out = (await eventList.run(parsed, { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls.map((c: { url: string }) => new URL(c.url)), raw: f.calls };
};
const ids = (r: { out: any }) => r.out.events.map((e: any) => e.id);

describe("event list", () => {
  test("reads a course with one meeting into a row: the postcodes, the search, the seats and its page", async () => {
    const { out, calls, raw } = await run([card()]);
    expect(calls.map((u) => u.pathname)).toEqual(["/api/Search/NewSearch", "/api/Search/NewSearch", "/api/Search/AvailableSeats", "/kreativ-fritid/syning/planted-syning-4827100001"]);
    expect(calls[0]!.searchParams.has("filters")).toBe(false);
    expect(Object.fromEntries(calls[1]!.searchParams)).toEqual({ filters: "computed_zipcode:København,Frederiksberg,2500  Valby;", page: "0", hideOngoing: "true" });
    for (const c of raw) expect(c.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toEqual({
      source: "AOF (aof.dk)", total: 1, complete: true, unreadable: 0,
      events: [
        {
          id: "101", title: "Planted syning", category: "Kreativ fritid", subCategory: "Syning", date: "2030-01-12", time: "10:00", endTime: "15:00", venue: "Planted Skole", address: "Plantedvej 1, 2200 København N", area: "kbh",
          priceDKK: 335, free: false, priceText: "335 kr.", soldOut: null, cancelled: false, url: "https://aof.dk/kreativ-fritid/syning/planted-syning-4827100001", ticketUrl: "https://aof.dk/kreativ-fritid/syning/planted-syning-4827100001",
          description: "Planted text.\nBring cloth.",
        },
      ],
    });
  });

  test("only what meets once: several meetings and online are left out, no number of meetings is unreadable", async () => {
    const once = await run([
      card(), card({ id: "102", title: "Season", numberOfLessons: "12" }), card({ id: "103", title: "Planted foredrag ONLINE" }), card({ id: "104", title: "Other", location: "Online, København SV" }),
    ]);
    expect(ids(once)).toEqual(["101"]);
    expect(once.out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect((await run([card({ numberOfLessons: null })])).out).toMatchObject({ events: [], complete: false, unreadable: 1 });
    expect((await run([card({ startDate: "Planted" })])).out).toMatchObject({ events: [], complete: false, unreadable: 1 });
  });

  test("--city: the search's names for that city's postcodes; a page that says another town is left out", async () => {
    const r = await run([card({ location: "Plantedvej 1, Svendborg" })], { city: "svendborg" }, { html: () => page({ name: "Planted kirke", address: { streetAddress: "Plantedvej 1", addressLocality: "Svendborg", postalCode: "5700" } }, "") });
    expect(r.calls[1]!.searchParams.get("filters")).toBe("computed_zipcode:5700  Svendborg,5881  Skårup Fyn;");
    expect(r.out.events).toMatchObject([{ venue: "Planted kirke", address: "Plantedvej 1, 5700 Svendborg", area: "svendborg", description: null }]);
    expect((await run([card()], { city: "svendborg" })).out).toMatchObject({ events: [], total: 0, complete: true });
  });

  test("reads pages until the first course after the period; a day's pages are not cut", async () => {
    const days = ["10", "12", "12", "12", "20", "25"].map((d, i) => card({ id: String(i), title: `Planted ${i}`, startDate: `${d}. januar, 2030` }));
    const r = await run(days, { from: "2030-01-12", to: "2030-01-12" }, { size: 2 });
    expect(ids(r)).toEqual(["1", "2", "3"]);
    expect(r.calls.filter((u) => u.searchParams.has("filters")).map((u) => u.searchParams.get("page"))).toEqual(["0", "1", "2"]);
    expect(r.out.complete).toBe(true);
    expect(ids(await run(days, { from: "2030-01-25", to: "2030-01-25" }, { size: 2 }))).toEqual(["5"]);
    // no seats and no page to ask for
    expect((await run(days, { from: "2030-01-11", to: "2030-01-11" })).calls).toHaveLength(2);
  });

  test("one event sold by several departments is one row: the one with a street, full only when all are", async () => {
    const twice = [
      card({ id: "11", url: "/kreativ-fritid/syning/planted-tur-2712100001", title: "Planted tur i ruinerne", location: ", København K" }),
      card({ id: "12", url: "/kreativ-fritid/syning/planted-tur-0727100001", title: "Ruinerne: planted tur", location: "Plantedplads 2, København K" }),
      card({ id: "13", url: "/kreativ-fritid/maleri/planted-maling-0727100002", title: "Planted maling", location: "Plantedplads 2, København K" }),
    ];
    const rows = (await run(twice, {}, { seats: [seat(11), seat(12, { availableSeats: 0, showWaitList: true }), seat(13, { availableSeats: 0 })] })).out.events;
    expect(rows).toMatchObject([
      { id: "12", title: "Ruinerne: planted tur", soldOut: null, url: "https://aof.dk/kreativ-fritid/syning/planted-tur-2712100001" },
      { id: "13", soldOut: true, url: "https://aof.dk/kreativ-fritid/maleri/planted-maling-0727100002" },
    ]);
    expect((await run(twice.slice(0, 2), {}, { seats: [seat(11, { showIsClosed: true }), seat(12, { showWaitList: true })] })).out.events).toMatchObject([{ id: "12", soldOut: true, url: "https://aof.dk/kreativ-fritid/syning/planted-tur-0727100001" }]);
    // another price, or the same department's other workshop at that hour: two events
    expect(ids(await run([twice[0]!, { ...twice[1]!, price: 100 }]))).toHaveLength(2);
    expect(ids(await run([card({ title: "Planted keramik" }), card({ id: "102", title: "Planted keramik for øvede" })]))).toHaveLength(2);
  });

  test("free at 0 kr.; called off by its title; a course filed directly under a category has no page to read", async () => {
    expect((await run([card({ price: 0 })])).out.events).toMatchObject([{ priceDKK: 0, free: true, priceText: "Gratis" }]);
    expect((await run([card({ price: null })])).out.events).toMatchObject([{ priceDKK: null, free: null, priceText: null }]);
    const off = [card({ title: "AFLYST: Planted syning" })];
    expect((await run(off)).out).toMatchObject({ events: [], total: 0 });
    expect((await run(off, { includeCancelled: true })).out.events).toMatchObject([{ cancelled: true }]);
    const flat = await run([card({ url: "/kreativ-fritid/planted-4827100001" })]);
    expect(flat.calls).toHaveLength(3);
    expect(flat.out.events).toMatchObject([{ category: "Kreativ fritid", subCategory: null, venue: null, address: "Plantedvej 1, København N", description: null, url: "https://aof.dk/kreativ-fritid/planted-4827100001" }]);
  });

  test("--query, --limit and today", async () => {
    const two = [card({ title: "Planted maling" }), card({ id: "102", title: "Søndagstegning" })];
    expect(ids(await run(two, { query: "SØNDAGS syning" }))).toEqual(["102"]);
    expect((await run(two, { limit: 1 })).out).toMatchObject({ total: 2, complete: false, events: [{ id: "101" }] });
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    expect((await run([], { from: today, to: today })).out).toMatchObject({ total: 0, complete: false });
  });

  test("Drift: the courses in another order, or a large town that is no longer one entry", async () => {
    const drift = async (p: Promise<unknown>) => expect(((await p.catch((e) => e)) as Failure).kind).toBe("drift");
    await drift(run([card({ startDate: "20. januar, 2030" }), card({ id: "102" })]));
    await drift(run([card()], {}, { keys: ["1050  København K", "5700  Svendborg"] }));
  });
});

test("dayOf reads the search's Danish date", () => {
  expect(["1. marts, 2027", "31. december, 2026", "31. februar, 2027", "marts 2027", null].map(dayOf)).toEqual(["2027-03-01", "2026-12-31", null, null, null]);
});
