import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import listUpcomingEvents from "../src/operations/listUpcomingEvents";
import { pagePath, toRow, type FbEvent } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const UPCOMING = "app_collection_upcoming";
// 2030-12-06 13:00 UTC is 14:00 in Copenhagen
const T = Date.UTC(2030, 11, 6, 13, 0) / 1000;

const ev = (o: Partial<FbEvent> = {}): FbEvent => ({
  id: o.id ?? "111",
  name: o.name ?? "Nissefunk",
  is_canceled: o.is_canceled ?? false,
  url: `https://www.facebook.com/events/${o.id ?? "111"}/`,
  start_timestamp: o.start_timestamp ?? T,
  event_creator: o.event_creator === undefined ? { name: "ANKER " } : o.event_creator,
  event_place: o.event_place === undefined ? { __typename: "FreeformPlace", contextual_name: "Mozarts Plads 1A, 2450 København SV, Danmark" } : o.event_place,
});

/** The events section as Facebook's page carries it, deep in a `require` list. */
const section = (events: FbEvent[] | null, hasNextPage = false) => ({
  __typename: "TimelineAppSection",
  section_type: "EVENTS",
  nav_collections: {
    nodes: [
      ...(events ? [{ id: UPCOMING, name: "Upcoming", url: "https://www.facebook.com/ANKER2450/upcoming_hosted_events" }] : []),
      { id: "app_collection_past", name: "Past", url: "https://www.facebook.com/ANKER2450/past_hosted_events" },
    ],
  },
  all_collections: {
    nodes: events
      ? [
          {
            id: UPCOMING,
            style_renderer: {
              __typename: "TimelineAppCollectionEventsRenderer",
              collection: {
                name: "Upcoming",
                pageItems: {
                  edges: events.map((e) => ({
                    node: {
                      node: { __typename: "Event", ...e, start_timestamp: undefined },
                      actions_renderer: { event: { id: e.id, start_timestamp: e.start_timestamp } },
                    },
                  })),
                  page_info: { end_cursor: "c", has_next_page: hasNextPage },
                },
              },
            },
          },
        ]
      : [],
  },
});

const html = (title: string, scripts: unknown[]) =>
  new Response(
    `<!DOCTYPE html><html><head><title>${title}</title></head><body>${scripts
      .map((s) => `<script type="application/json">${JSON.stringify(s)}</script>`)
      .join("")}</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
const page = (events: FbEvent[] | null, hasNextPage = false, title = "ANKER | Facebook") =>
  html(title, [{ require: [["x"] ] }, { require: [[0, 0, 0, [{ __bbox: { require: [[0, 0, 0, { __bbox: { result: { data: { node: section(events, hasNextPage) } } } }]] } }]]] }]);

/** An answer of the events tab's pagination query: the next events of the collection `id`. */
const more = (events: FbEvent[], hasNextPage = false, id = UPCOMING) =>
  JSON.stringify({
    data: {
      node: {
        __typename: "TimelineAppCollection",
        id,
        pageItems: {
          edges: events.map((e) => ({
            node: { node: { __typename: "Event", ...e, start_timestamp: undefined }, actions_renderer: { event: { id: e.id, start_timestamp: e.start_timestamp } } },
          })),
          page_info: { end_cursor: hasNextPage ? "next" : "end", has_next_page: hasNextPage },
        },
      },
    },
  });

/**
 * The command against a fake page read: `handler` answers the page itself (what Chrome loaded), `answers` are the
 * pagination answers the page's scrolling collected, per page path.
 */
const run = async (
  handler: (req: Recorded) => Response,
  args: Record<string, unknown> = { page: ["ANKER2450"], from: "2030-12-01", to: "2030-12-31" },
  answers: Record<string, string[]> = {},
) => {
  const f = fakeFetch(handler);
  const { deps } = makeDeps(f.fetch, home.dir);
  const calls: Recorded[] = [];
  deps.pageRead = async (url) => {
    const req = { method: "GET", url, headers: {}, body: undefined };
    calls.push(req);
    const res = handler(req);
    const path = new URL(url).pathname.split("/")[1]!;
    return { status: res.status, html: await res.text(), answers: (answers[path] ?? []).map((text) => ({ url: "https://www.facebook.com/api/graphql/", status: 200, text })) };
  };
  const c = new Client(site, deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls };
};

describe("pages", () => {
  test("a page is its name in the address, given bare or as a link", () => {
    expect(pagePath("ANKER2450")).toBe("ANKER2450");
    expect(pagePath("https://www.facebook.com/ANKER2450/")).toBe("ANKER2450");
    expect(pagePath("facebook.com/ANKER2450/events?ref=x")).toBe("ANKER2450");
    expect(pagePath("https://m.facebook.com/anker.sydhavnen/upcoming_hosted_events")).toBe("anker.sydhavnen");
    expect(pagePath("https://example.com/a/b")).toBeNull();
  });
  test("a page with only a numeric id is its id, given bare or as either of its links", () => {
    expect(pagePath("61592530500765")).toBe("61592530500765");
    expect(pagePath("https://www.facebook.com/people/Shuffle-Syndicate/61592530500765/")).toBe("61592530500765");
    expect(pagePath("https://www.facebook.com/profile.php?id=61592530500765")).toBe("61592530500765");
    expect(pagePath("facebook.com/profile.php?sk=events&id=61592530500765")).toBe("61592530500765");
    expect(pagePath("profile.php")).toBeNull();
  });
});

describe("rows", () => {
  test("an event is a row with its Copenhagen start, the typed address, and the host for a venue", () => {
    expect(toRow(ev(), "ANKER2450", "ANKER")).toEqual({
      id: "111",
      title: "Nissefunk",
      date: "2030-12-06",
      time: "14:00",
      venue: "ANKER",
      address: "Mozarts Plads 1A, 2450 København SV, Danmark",
      host: "ANKER",
      page: "ANKER2450",
      area: "kbh",
      cancelled: false,
      url: "https://www.facebook.com/events/111/",
    });
  });
  test("the area is the city of the address' postcode, and none without one", () => {
    const at = (contextual_name: string | null) => toRow(ev({ event_place: contextual_name ? { __typename: "FreeformPlace", contextual_name } : null }), "p", null)?.area;
    expect([at("Frederiksgade 2, 5700 Svendborg"), at("Mozarts Plads 1A, 2450 København SV")]).toEqual(["svendborg", "kbh"]);
    expect([at(null), at("Løngangstræde 21 C"), at("Algade 1, 4000 Roskilde")]).toEqual([null, null, null]);
    expect(at("1000 Fryd, Kattesundet 10, 9000 Aalborg")).toBeNull();
  });
  test("a place that is a page is the venue; no place leaves the address out", () => {
    expect(toRow(ev({ event_place: { __typename: "Page", contextual_name: "Enghave Plads" } }), "ANKER2450", "ANKER")).toMatchObject({ venue: "Enghave Plads", address: null });
    expect(toRow(ev({ event_place: null, event_creator: null }), "ANKER2450", "ANKER")).toMatchObject({ venue: "ANKER", address: null, host: "ANKER" });
  });
  test("an event a band created on the page's own list is at the page, not at the band", () => {
    expect(toRow(ev({ event_creator: { name: "Trainman Blues" }, event_place: null }), "MojoBluesbar", "Mojo Blues Bar")).toMatchObject({ venue: "Mojo Blues Bar", host: "Trainman Blues", address: null });
    expect(toRow(ev({ event_creator: { name: "Fried Okra" }, event_place: { __typename: "FreeformPlace", contextual_name: "Løngangstræde 21 C" } }), "MojoBluesbar", "Mojo Blues Bar")).toMatchObject({ venue: "Mojo Blues Bar", address: "Løngangstræde 21 C" });
  });
  test("a typed place with no house number is a venue's name, not an address", () => {
    expect(toRow(ev({ event_place: { __typename: "FreeformPlace", contextual_name: "Café Intime" } }), "ANKER2450", "ANKER")).toMatchObject({ venue: "Café Intime", address: null });
  });
  test("a start late in the evening in UTC is the next Copenhagen day", () => {
    expect(toRow(ev({ start_timestamp: Date.UTC(2030, 11, 6, 23, 30) / 1000 }), "p", null)).toMatchObject({ date: "2030-12-07", time: "00:30" });
  });
});

describe("event list", () => {
  test("reads each page's upcoming events tab once", async () => {
    const { calls } = await run(() => page([ev()]), { page: ["ANKER2450", "https://www.facebook.com/ANKER2450/", "other.page"], from: "2030-12-01", to: "2030-12-31" });
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/ANKER2450/upcoming_hosted_events", "/other.page/upcoming_hosted_events"]);
  });
  test("keeps the period, leaves cancelled events out unless asked, drops an event two pages list, and sorts by start", async () => {
    const events = [
      ev({ id: "late", start_timestamp: T + 14 * 86400 }),
      ev({ id: "off", is_canceled: true }),
      ev({ id: "outside", start_timestamp: T + 40 * 86400 }),
      ev({ id: "early", start_timestamp: T - 4 * 86400 }),
    ];
    const { out } = await run(() => page(events), { page: ["a", "b"], from: "2030-12-01", to: "2030-12-31" });
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["early", "late"]);
    expect(out.complete).toBe(true);
    const all = await run(() => page(events), { page: ["a"], from: "2030-12-01", to: "2030-12-31", includeCancelled: true });
    expect(all.out.events).toHaveLength(3);
  });
  test("the page's name is its title as Facebook serves it, with no \" | Facebook\" after it, and stands in for a missing place", async () => {
    const band = ev({ event_creator: { name: "Trainman Blues" }, event_place: null });
    const { out } = await run(() => page([band], false, "Mojo Blues Bar "), { page: ["MojoBluesbar"], from: "2030-12-01", to: "2030-12-31" });
    expect(out.events[0]).toMatchObject({ venue: "Mojo Blues Bar", host: "Trainman Blues" });
  });
  test("a page with only a numeric id is read: its tabs link to ?sk=upcoming_hosted_events", async () => {
    const s = section([ev()]) as any;
    s.nav_collections.nodes = s.nav_collections.nodes.map((n: any) => ({ ...n, url: n.url.replace("ANKER2450/", "people/Some-Band/61500000000000/?sk=") }));
    const { out, calls } = await run(() => html("Some Band", [s]), { page: ["61500000000000"], from: "2030-12-01", to: "2030-12-31" });
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/61500000000000/upcoming_hosted_events"]);
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["111"]);
  });
  test("a page with only a numeric id is read from its links too", async () => {
    const links = ["https://www.facebook.com/people/Some-Band/61500000000000/", "https://www.facebook.com/profile.php?id=61500000000000"];
    for (const link of links) {
      const { calls } = await run(() => page([]), { page: [link], from: "2030-12-01", to: "2030-12-31" });
      expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/61500000000000/upcoming_hosted_events"]);
    }
  });
  test("a page with no upcoming events gives none, and is complete", async () => {
    const { out } = await run(() => page(null));
    expect(out).toMatchObject({ total: 0, complete: true, events: [] });
  });
  test("a page with more events than its first load is whole only before the day of the last one it shows", async () => {
    const shown = [ev({ id: "a" }), ev({ id: "b", start_timestamp: T + 14 * 86400 })]; // 6 and 20 December
    const asked = async (to: string) => (await run(() => page(shown, true), { page: ["a"], from: "2030-12-01", to })).out.complete;
    expect(await asked("2030-12-19")).toBe(true);
    expect(await asked("2030-12-20")).toBe(false);
    expect((await run(() => page([], true), { page: ["a"], from: "2030-12-01", to: "2030-12-02" })).out.complete).toBe(false);
    // and says from which day, so one call over a long period tells its whole days apart
    expect((await run(() => page(shown, true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" })).out.wholeBefore).toBe("2030-12-20");
    expect((await run(() => page([], true), { page: ["a"], from: "2030-12-01", to: "2030-12-02" })).out.wholeBefore).toBe("2030-12-01");
    expect((await run(() => page(shown), { page: ["a"], from: "2030-12-01", to: "2030-12-31" })).out.wholeBefore).toBeNull();
    // the rule holds only while Facebook lists them by start
    const unordered = [ev({ id: "b", start_timestamp: T + 14 * 86400 }), ev({ id: "a" })];
    expect((await run(() => page(unordered, true), { page: ["a"], from: "2030-12-01", to: "2030-12-02" })).out.complete).toBe(false);
  });
  test("is not complete when a page has more events than its first load, or the period takes in today", async () => {
    expect((await run(() => page([ev()], true))).out.complete).toBe(false);
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    expect((await run(() => page([ev()]), { page: ["a"], from: today, to: today })).out.complete).toBe(false);
  });
  test("the events the scrolled page asked for come after its first load, and the page is whole once the last answer has no next page", async () => {
    const first = [ev({ id: "a" }), ev({ id: "b", start_timestamp: T + 86400 })]; // 6 and 7 December
    const later = [ev({ id: "b", start_timestamp: T + 86400 }), ev({ id: "c", start_timestamp: T + 14 * 86400 })]; // b again, and 20 December
    const last = [ev({ id: "d", start_timestamp: T + 20 * 86400 })]; // 26 December
    const { out } = await run(() => page(first, true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [more(later, true), more(last)] });
    expect(out.events.map((e: any) => e.id)).toEqual(["a", "b", "c", "d"]);
    expect(out.wholeBefore).toBeNull();
    expect(out.complete).toBe(true);
  });
  test("a page whose last answer still has a next page is whole only before the day of the last event read", async () => {
    const { out } = await run(() => page([ev({ id: "a" })], true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [more([ev({ id: "c", start_timestamp: T + 14 * 86400 })], true)] });
    expect(out.events.map((e: any) => e.id)).toEqual(["a", "c"]);
    expect(out.wholeBefore).toBe("2030-12-20");
    expect(out.complete).toBe(false);
  });
  test("an answer for another tab of the page is left out; answers none of which is for the upcoming tab are Drift", async () => {
    const past = more([ev({ id: "old", start_timestamp: T - 30 * 86400 })], false, "app_collection_past");
    const { out } = await run(() => page([ev({ id: "a" })], true), { page: ["a"], from: "2030-11-01", to: "2030-12-31" }, { a: [past, more([ev({ id: "c" })])] });
    expect(out.events.map((e: any) => e.id)).toEqual(["a", "c"]);
    await expect(run(() => page([ev({ id: "a" })], true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [past] })).rejects.toMatchObject({ kind: "drift" });
  });
  test("the section the page loaded again is no page of events: alone it is no Drift, and the answers after it count", async () => {
    const again = JSON.stringify({ data: { node: { id: "section", ...section([ev({ id: "a" })], true) } } });
    const few = await run(() => page([ev({ id: "a" })]), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [again] });
    expect(few.out).toMatchObject({ total: 1, wholeBefore: null });
    const busy = await run(() => page([ev({ id: "a" })], true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [again, more([ev({ id: "c" })])] });
    expect(busy.out.events.map((e: any) => e.id)).toEqual(["a", "c"]);
    expect(busy.out.wholeBefore).toBeNull();
    // refused: the first 8 events stand, and the page is whole only before the last of them
    const refused = await run(() => page([ev({ id: "a" })], true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [JSON.stringify({ data: { node: null }, errors: [{}] })] });
    expect(refused.out).toMatchObject({ total: 1, wholeBefore: "2030-12-06" });
    // it hides no Drift of the answers after it
    const past = more([ev({ id: "old" })], false, "app_collection_past");
    await expect(run(() => page([ev({ id: "a" })], true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [again, past] })).rejects.toMatchObject({ kind: "drift" });
  });
  test("the page may send its pagination query and the one that loads its section again, and no other", () => {
    const value = listUpcomingEvents.page!.collect.header!.value as RegExp;
    expect(["ProfileCometAppCollectionEventsRendererPaginationQuery", "ProfileCometTopAppSectionQuery", "ProfileCometTopAppSectionMutation"].map((q) => value.test(q))).toEqual([true, true, false]);
  });
  test("an answer for the upcoming tab that has changed is Drift", async () => {
    const changed = JSON.parse(more([ev({ id: "c" })]));
    delete changed.data.node.pageItems.page_info;
    await expect(run(() => page([ev({ id: "a" })], true), { page: ["a"], from: "2030-12-01", to: "2030-12-31" }, { a: [JSON.stringify(changed)] })).rejects.toMatchObject({ kind: "drift" });
  });
  test("a page Facebook does not show signed out is the user's input, not Drift", async () => {
    await expect(run(() => html("Facebook", [{ require: [] }]))).rejects.toMatchObject({ kind: "input" });
  });
  test("a named page whose events section is gone, or changed, is Drift", async () => {
    await expect(run(() => html("ANKER | Facebook", [{ require: [] }]))).rejects.toMatchObject({ kind: "drift" });
    const moved = section([ev()]) as any;
    moved.nav_collections.nodes = moved.nav_collections.nodes.map((n: any) => ({ ...n, url: null }));
    await expect(run(() => html("ANKER | Facebook", [moved]))).rejects.toMatchObject({ kind: "drift" });
    const broken = section([ev()]) as any;
    delete broken.all_collections.nodes[0].style_renderer.collection.pageItems.page_info;
    await expect(run(() => html("ANKER | Facebook", [broken]))).rejects.toMatchObject({ kind: "drift" });
  });
});
