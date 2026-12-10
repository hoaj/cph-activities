import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listShows from "../src/operations/listShows";
import { selectEvents, toRow, type Card } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

// The page's own markup, cut down; class names carry a build hash, as on the site.
type C = { id?: string | null; title?: string; start?: string | null; end?: string; venue?: string; overlay?: string; body?: string | null };
const card = (c: C) => {
  const href = c.id === null ? "/venue/x" : `/show/${c.id ?? "AbC123"}`;
  const start = c.start === undefined ? "2030-12-06T19:00:00.000Z" : c.start;
  return `<div><article class="_FullCard_19gl0_2"><div class="_content_19gl0_13"><div class="_ProductCard_a5y5i_3">
  <aside class="_eventInfo_a5y5i_24"><a href="${href}"><div class="_EventDateTime_w3mr2_4 _responsive_w3mr2_68"><time class="_weekday_w3mr2_22">Friday</time><time class="_date_w3mr2_30">6 December</time>
  ${start ? `<span class="_time_w3mr2_47"><time datetime="${start}">20:00</time> – <time datetime="${c.end ?? "2030-12-06T20:30:00.000Z"}">21:30</time></span>` : ""}</div>
  <div class=""><svg width="16" height="16"><path d="M8 1"></path></svg> ${c.venue ?? "The ICC Theatre"}</div></a></aside>
  <div class="_product_a5y5i_44"><article class="_GenericCard_2cdur_1"><div class="_GenericImage_1927x_1 _image_2cdur_18"><a href="${href}"><img src="/images/x"></a>
  ${c.overlay ? `<div class="_overlay_1927x_22">${c.overlay}</div>` : ""}</div>
  <div class="_titleAndDescription_2cdur_32"><h3 class=""><a href="${href}">${c.title ?? "The Planted Show"}</a></h3>
  ${c.body === null ? "" : `<div class="_description_2cdur_37">${c.body ?? "<p>A planted improv show.</p><p>Practical information: Doors open at 19:30.</p><p>Disclaimer: not suitable for individuals under the age of 15.</p>"}</div>`}
  </div></article></div></div></div></article></div>`;
};
const page = (cards: C[]) =>
  `<!doctype html><html><body><div id="__nuxt"><main><div><div><div class="_venueFilter_v9q3a_54"><h5>Filter by venue</h5></div><div>${cards.map(card).join("")}</div></div></div></main></div></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  eventList.output!.parse(out);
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

describe("event list", () => {
  test("reads a card into a row in Copenhagen time, with one plain page load", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(u.origin + u.pathname + u.search).toBe("https://icc.culmas.io/shows");
    expect(out.complete).toBe(true);
    expect(out.events).toEqual([
      {
        id: "AbC123@2030-12-06T20:00",
        title: "The Planted Show",
        date: "2030-12-06",
        time: "20:00",
        endTime: "21:30",
        venue: "The ICC Theatre",
        address: "Frederiksholms Kanal 2, 1220 København K",
        area: "cph",
        soldOut: false,
        cancelled: false,
        ageFrom: 15,
        url: "https://icc.culmas.io/show/AbC123",
        ticketUrl: "https://icc.culmas.io/show/AbC123",
        description: "A planted improv show.",
      },
    ]);
  });

  test("a late show in UTC stays on its Copenhagen date; summer time is two hours", async () => {
    const { out } = await run(() => html(page([{ start: "2030-12-06T23:30:00.000Z", end: "2030-12-07T00:30:00.000Z" }, { id: "S1", start: "2030-07-05T18:00:00.000Z", end: "2030-07-05T19:30:00.000Z" }])), {
      from: "2030-07-01",
      to: "2030-12-31",
    });
    expect(out.events.map((e: any) => [e.date, e.time, e.endTime])).toEqual([
      ["2030-07-05", "20:00", "21:30"],
      ["2030-12-07", "00:30", "01:30"],
    ]);
  });

  test("SOLD OUT and WAITLIST are sold out; tickets left is not", async () => {
    const { out } = await run(() => html(page([{ id: "a", overlay: "SOLD OUT" }, { id: "b", overlay: "WAITLIST" }, { id: "c", overlay: "3 tickets left" }, { id: "d" }])));
    expect(out.events.map((e: any) => [e.id.split("@")[0], e.soldOut])).toEqual([
      ["a", true],
      ["b", true],
      ["c", false],
      ["d", false],
    ]);
  });

  test("another venue keeps its name; an unknown one has no address", async () => {
    const { out } = await run(() => html(page([{ id: "a", venue: "Zoku Copenhagen" }, { id: "b", venue: "A New Bar" }])));
    expect(out.events.map((e: any) => [e.venue, e.address])).toEqual([
      ["Zoku Copenhagen", "Amagerfælledvej 108, 2300 København S"],
      ["A New Bar", null],
    ]);
  });

  test("a gift card is no show and no unreadable card", async () => {
    const { out } = await run(() => html(page([{}, { id: "g", title: "Show Gift Card" }])));
    expect(out.events.map((e: any) => e.title)).toEqual(["The Planted Show"]);
    expect(out.unreadable).toBe(0);
    expect(out.complete).toBe(true);
  });

  test("a card without a description is a row with no description or age", async () => {
    const { out } = await run(() => html(page([{ body: null }])));
    expect(out.events[0]).toMatchObject({ description: null, ageFrom: null });
  });

  test("one odd card is counted, the others still come back, and the answer is not complete", async () => {
    const { out } = await run(() => html(page([{}, { id: "x", start: null }, { id: null, title: "No link" }])));
    expect(out.total).toBe(1);
    expect(out.unreadable).toBe(2);
    expect(out.complete).toBe(false);
  });

  test("the same show twice is one row; two starts of one show are two", () => {
    const c: Card = { href: "/show/a", title: "T", times: ["2030-12-06T19:00:00.000Z"], venue: "The ICC Theatre", overlay: null, lines: [] };
    const out = selectEvents([c, c, { ...c, times: ["2030-12-06T21:00:00.000Z"] }], { today: "2030-01-01", from: "2030-12-06", to: "2030-12-06", includeCancelled: false, limit: 40 });
    expect(out.events.map((e) => e.id)).toEqual(["a@2030-12-06T20:00", "a@2030-12-06T22:00"]);
  });

  test("a period that takes in today, or more rows than --limit, is not complete", () => {
    const c: Card = { href: "/show/a", title: "T", times: ["2030-12-06T19:00:00.000Z"], venue: "The ICC Theatre", overlay: null, lines: [] };
    const cards = [c, { ...c, href: "/show/b" }];
    const sel = { from: "2030-12-06", to: "2030-12-06", includeCancelled: false, limit: 40 };
    expect(selectEvents(cards, { ...sel, today: "2030-12-05" }).complete).toBe(true);
    expect(selectEvents(cards, { ...sel, today: "2030-12-06" }).complete).toBe(false);
    expect(selectEvents(cards, { ...sel, today: "2030-12-05", limit: 1 })).toMatchObject({ complete: false, total: 2 });
  });

  test("--query matches title words, any case and accents", async () => {
    const { out } = await run(() => html(page([{ id: "a", title: "Select-A-Quest" }, { id: "b", title: "Doctor's Orders" }])), { from: "2030-12-01", to: "2030-12-31", query: "QUEST" });
    expect(out.events.map((e: any) => e.title)).toEqual(["Select-A-Quest"]);
  });

  test("no show in the period is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([{}])), { from: "2031-01-01" });
    expect(out).toMatchObject({ total: 0, events: [] });
  });

  test("a page with no show list is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><main><p>New design</p></main></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    const parse = (a: Record<string, unknown>) => (eventList.args as any).safeParse(a).success;
    expect(parse({ from: "2030-02-30" })).toBe(false);
    expect(parse({ limit: "0" })).toBe(false);
    let calls = 0;
    const e = await failure(run(() => (calls++, html(page([{}]))), { from: "2030-12-02", to: "2030-12-01" }));
    expect(e.kind).toBe("input");
    expect(calls).toBe(0);
  });
});

test("toRow needs a title, a show link, a start and a venue", () => {
  const c: Card = { href: "/show/a", title: "T", times: ["2030-12-06T19:00:00.000Z"], venue: "The ICC Theatre", overlay: null, lines: null };
  expect(toRow(c)).not.toBeNull();
  expect(toRow({ ...c, href: "https://elsewhere.test/show/a" })).toBeNull();
  expect(toRow({ ...c, times: ["not a time"] })).toBeNull();
  expect(toRow({ ...c, venue: " " })).toBeNull();
});

test("the Contract asks only for the shows page, with no query string", () => {
  expect(listShows.rest?.path).toBe("/shows");
  expect(listShows.rest?.query).toBeUndefined();
});
