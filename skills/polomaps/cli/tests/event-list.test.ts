import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { instagramOf, pointOf, rowsOf, timing } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => {
  home = tempHome();
  timing.pauseMs = 0;
  timing.maxMs = 60_000;
});
afterEach(() => home.cleanup());

type E = Record<string, unknown>;
// An event as Polomaps' page holds it, as captured; values planted.
const event = (e: E = {}) => ({
  id: "planted1", slug: "planted-night", title: "Planted Night", description: "A planted evening.", date: "2030-12-22", endDate: "$undefined", startTime: "20:00",
  location: { name: "Planted Bar" }, categories: ["music"], sourceUrl: "https://www.instagram.com/p/PlAnTeD123/", imageUrl: "https://img.example/1.jpg", account: "plantedbar", ...e,
});
const html = (body: string) => new Response(`<!DOCTYPE html><html><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
/** The events page as polomaps.com sends it: the data in `self.__next_f.push` scripts, split anywhere. */
const list = (events: unknown[], later: unknown[] = []) => {
  const flight = `80:["$","$L80",null,{"city":"copenhagen","initialEvents":${JSON.stringify(events)},"moreEvents":${JSON.stringify(later)}}]\n`;
  const half = Math.floor(flight.length / 2);
  return html([flight.slice(0, half), flight.slice(half)].map((s) => `<script>self.__next_f.push(${JSON.stringify([1, s])})</script>`).join(""));
};
const own = (geo: unknown = { "@type": "GeoCoordinates", latitude: 55.7, longitude: 12.5 }) =>
  html(`<script type="application/ld+json">${JSON.stringify([{ "@type": "Event", location: { "@type": "Place", geo } }, { "@type": "BreadcrumbList" }])}</script>`);

const run = async (events: unknown[], args: E = { from: "2030-12-22" }, later: unknown[] = [], page: () => Response = own) => {
  const f = fakeFetch((r) => (new URL(r.url).pathname === "/events/copenhagen" ? list(events, later) : page()));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, paths: f.calls.map((c) => new URL(c.url).pathname) };
};

describe("event list", () => {
  test("reads the list into rows, with the venue's point from the event's own page and the Instagram post as link", async () => {
    const { out, paths } = await run([event(), event({ id: "other", date: "2030-12-23" })]);
    expect(paths).toEqual(["/events/copenhagen", "/events/planted-night"]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted1", title: "Planted Night", date: "2030-12-22", time: "20:00", venue: "Planted Bar", address: null, point: { lat: 55.7, lng: 12.5 }, area: "kbh", priceDKK: null, free: null,
        priceText: null, soldOut: null, cancelled: false, url: "https://www.instagram.com/p/PlAnTeD123/", account: "plantedbar", ticketUrl: null, categories: ["music"], description: "A planted evening.",
      },
    ]);
  });

  test("19:00 is Polomaps' guess when the post names no start: unknown", async () => {
    const { out } = await run([event({ id: "a", startTime: "19:00" }), event({ id: "b", title: "B", startTime: null }), event({ id: "c", title: "C", startTime: "19:30" })]);
    expect(out.events.map((e: any) => [e.id, e.time])).toEqual([["c", "19:30"], ["b", null], ["a", null]]);
  });

  test("a short event is on each of its days; a long run is left out", async () => {
    const { out } = await run([event({ id: "fair", endDate: "2030-12-23" }), event({ id: "play", title: "Play", date: "2030-11-13", endDate: "2030-12-30" })], { from: "2030-12-22", to: "2030-12-24" });
    expect(out.events.map((e: any) => [e.id, e.date])).toEqual([["fair-2030-12-22", "2030-12-22"], ["fair-2030-12-23", "2030-12-23"]]);
    expect(out.complete).toBe(true);
  });

  test("asks one page per venue, and a page that is gone costs only the point", async () => {
    const { out, paths } = await run([event(), event({ id: "2", title: "Second", slug: "second" }), event({ id: "3", title: "Third", slug: "third", location: { name: "Elsewhere" } })], undefined, [], () => new Response("gone", { status: 404 }));
    expect(paths).toEqual(["/events/copenhagen", "/events/planted-night", "/events/third"]);
    expect(out.events.map((e: any) => e.point)).toEqual([null, null, null]);
  });

  test("a site that stops answering fails the run, so no row loses its point", async () => {
    await expect(run([event()], undefined, [], () => new Response("busy", { status: 503 }))).rejects.toMatchObject({ kind: "network" });
  });

  test("one event from two posts is one row", async () => {
    expect((await run([event(), event({ id: "again" })])).out.events).toHaveLength(1);
  });

  test("is incomplete when later events may be on the days, a row cannot be read, rows are cut, or today is asked", async () => {
    expect((await run([event()], undefined, [{ id: "l", date: "2030-12-22" }])).out.complete).toBe(false);
    expect((await run([event()], undefined, [{ id: "l", date: "2030-12-23" }])).out.complete).toBe(true);
    expect((await run([event(), event({ id: "x", title: "" })])).out).toMatchObject({ complete: false, unreadable: 1 });
    expect((await run([event(), event({ id: "2", title: "Second" })], { from: "2030-12-22", limit: 1 })).out).toMatchObject({ complete: false, total: 2 });
    expect((await run([event()], {})).out.complete).toBe(false);
  });

  test("a cancelled event only when asked", async () => {
    const body = [event({ title: "AFLYST: Planted" })];
    expect((await run(body)).out.events).toEqual([]);
    expect((await run(body, { from: "2030-12-22", includeCancelled: true })).out.events).toMatchObject([{ cancelled: true }]);
  });

  test("--city: Copenhagen's page unless asked, each row's area; a city Polomaps does not have is refused", async () => {
    const { out, paths } = await run([event()], { from: "2030-12-22", city: "kbh" });
    expect(paths[0]).toBe("/events/copenhagen");
    expect(out).toEqual((await run([event()])).out);
    expect((eventList.args as any).safeParse({ city: "svendborg" }).success).toBe(false);
    expect(rowsOf(event({ endDate: null }) as any, null, "svendborg")).toMatchObject([{ area: "svendborg" }]);
  });

  test("a page without the list is Drift", async () => {
    const f = fakeFetch(() => html("<p>new design</p>"));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    await expect(eventList.run((eventList.args as any).parse({}), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })).rejects.toThrow();
  });
});

test("links go to Instagram, never to polomaps.com", () => {
  expect(instagramOf({ sourceUrl: "https://www.instagram.com/planted/reel/AbC-1_/?x=1", account: "planted" })).toBe("https://www.instagram.com/reel/AbC-1_/");
  expect(instagramOf({ sourceUrl: "https://polomaps.com/events/planted", account: "planted.bar" })).toBe("https://www.instagram.com/planted.bar/");
  expect(instagramOf({ sourceUrl: null, account: null })).toBeNull();
});

test("a page without a point gives none", () => expect(pointOf(['{"@type":"Event","location":{"geo":{"@type":"GeoCoordinates"}}}', "not json GeoCoordinates"])).toBeNull());
