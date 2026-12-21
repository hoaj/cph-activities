import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listEvents from "../src/operations/listEvents";
import { clockOf, inKommuner, membersOnly, priceOf, statusOf, ticketOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type C = { path?: string; title?: string; stamps?: string | null; cats?: string[]; excerpt?: string | null; map?: string; place?: string; past?: boolean };
// A card on the front page, as captured: a Squarespace events list item.
const article = (c: C) => {
  const link = c.path === undefined ? "/show/2030/12/6/planted-band" : c.path;
  const stamps = c.stamps === undefined ? "20301206T190000Z/20301207T010000Z" : c.stamps;
  const map = c.map ?? "18 Stengade København, 2200 Denmark";
  const excerpt =
    c.excerpt === undefined
      ? `Follow <a href="https://www.facebook.com/events/1">Facebook Event</a><br>Get Your <a href="https://billetto.dk/e/e-1000001/select?color=%23459197">Tickets</a>`
      : c.excerpt;
  return `<article class="eventlist-event eventlist-event--${c.past ? "past" : "upcoming"}">
  <a href="${link}" class="eventlist-column-date"><div class="eventlist-datetag"><div class="eventlist-datetag-status"></div></div></a>
  <div class="eventlist-column-info">
  <div class="eventlist-cats">${(c.cats ?? ["Concert"]).map((x) => `<a href="?category=${x}">${x}</a>`).join(", ")}</div>
  <h1 class="eventlist-title"><a href="${link}" class="eventlist-title-link">${c.title ?? "Planted Band + Support: Seed"}</a></h1>
  <ul class="eventlist-meta event-meta">
    <li class="eventlist-meta-item eventlist-meta-date event-meta-item">
      <time class="event-date" datetime="2030-12-06">Fri, Dec 6, 2030</time>
      <span class="eventlist-meta-time"><time class="event-time-12hr" datetime="2030-12-06">8:00 PM</time><time class="event-time-24hr" datetime="2030-12-06">20:00</time></span>
      <time class="event-date" datetime="2030-12-07">Sat, Dec 7, 2030</time>
      <span class="eventlist-meta-time"><time class="event-time-12hr" datetime="2030-12-07">2:00 AM</time><time class="event-time-24hr" datetime="2030-12-07">02:00</time></span>
    </li>
    <li class="eventlist-meta-item eventlist-meta-address event-meta-item">${c.place ?? "Spillestedet Stengade"} <a href="http://maps.google.com?q=${map}" class="eventlist-meta-address-maplink" target="_blank">(map)</a></li>
    ${stamps ? `<li class="eventlist-meta-item eventlist-meta-export event-meta-item"><a href="http://www.google.com/calendar/event?action=TEMPLATE&text=x&dates=${stamps}&location=x" class="eventlist-meta-export-google">Google Calendar</a><a href="${link}?format=ical" class="eventlist-meta-export-ical">ICS</a></li>` : ""}
  </ul>
  ${c.excerpt === null ? "" : `<div class="eventlist-excerpt"><p style="white-space:pre-wrap;">${excerpt}</p></div>`}
  <a href="${link}" class="eventlist-button">View Event &#8594;</a>
  </div>
</article>`;
};
const page = (cards: C[]) =>
  `<!doctype html><html><body><div class="sqs-events-collection-list"><div class="eventlist eventlist--upcoming">${cards.filter((c) => !c.past).map(article).join("")}</div><div class="eventlist eventlist--past">${cards.filter((c) => c.past).map(article).join("")}</div></div></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = PERIOD) => {
  const f = fakeFetch(handler);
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

describe("event list", () => {
  test("reads a card into a row with one plain page load, no query string and the honest user-agent", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(u.origin + u.pathname).toBe("https://www.stengade.dk/");
    expect(u.search).toBe(""); // robots.txt disallows the JSON and iCal formats
    expect(calls[0]!.headers["user-agent"]).toBe("cph-activities (+https://github.com/hoaj/cph-activities)");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "2030-12-6-planted-band",
        title: "Planted Band + Support: Seed",
        categories: ["Concert"],
        date: "2030-12-06",
        time: "20:00",
        endTime: "02:00",
        venue: "Spillestedet Stengade",
        address: "Stengade 18, 2200 København N",
        area: "cph",
        priceDKK: null,
        free: false,
        priceText: null,
        soldOut: null,
        cancelled: false,
        url: "https://www.stengade.dk/show/2030/12/6/planted-band",
        ticketUrl: "https://billetto.dk/e/e-1000001",
        description: null,
      },
    ]);
  });

  test("a free night: the title's // Free Entry is the price, not the name", async () => {
    const { out } = await run(() =>
      html(page([{ title: "NATFEST: DJ Planted // Free Entry", cats: [], stamps: "20301206T223000Z/20301207T010000Z", excerpt: `Follow <a href="https://www.facebook.com/events/2">Facebook Event</a><br>Free Entry` }])),
    );
    expect(out.events[0]).toMatchObject({ title: "NATFEST: DJ Planted", categories: [], time: "23:30", endTime: "02:00", priceDKK: 0, free: true, priceText: "Free Entry", ticketUrl: null });
  });

  test("two showings on one day are two rows, soonest first, only the period's", async () => {
    const { out } = await run(() =>
      html(
        page([
          { path: "/show/2030/12/6/late", title: "Late", stamps: "20301206T220000Z/20301207T020000Z" },
          { path: "/show/2030/12/6/early", title: "Early", stamps: "20301206T170000Z/20301206T200000Z" },
          { path: "/show/2031/1/3/next-year", title: "Next year", stamps: "20310103T190000Z/20310104T010000Z" },
          { path: "/show/2030/11/1/past", title: "Past", stamps: "20301101T190000Z/20301102T010000Z", past: true },
        ]),
      ),
    );
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([
      ["2030-12-6-early", "2030-12-06", "18:00"],
      ["2030-12-6-late", "2030-12-06", "23:00"],
    ]);
  });

  test("clock times are Copenhagen's, summer time too, and a night past midnight stays on its start date", async () => {
    const { out } = await run(() => html(page([{ path: "/show/2031/6/6/summer", stamps: "20310606T180000Z/20310606T230000Z" }])), { from: "2031-06-06" });
    expect(out.events[0]).toMatchObject({ date: "2031-06-06", time: "20:00", endTime: "01:00" });
    const before = await run(() => html(page([{ path: "/show/2031/6/6/summer", stamps: "20310606T215900Z/20310607T010000Z" }])), { from: "2031-06-06" });
    expect(before.out.events[0]).toMatchObject({ date: "2031-06-06", time: "23:59" });
  });

  test("without the calendar link, the card's own date and 24-hour clocks", async () => {
    const { out } = await run(() => html(page([{ stamps: null }])));
    expect(out.events[0]).toMatchObject({ date: "2030-12-06", time: "20:00", endTime: "02:00" });
  });

  test("a sold-out night; a cancelled one only with --include-cancelled", async () => {
    const body = page([{ title: "UDSOLGT: Planted Band" }, { path: "/show/2030/12/7/other", title: "Other Band // AFLYST", stamps: "20301207T190000Z/20301208T010000Z" }]);
    const { out } = await run(() => html(body));
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Planted Band", soldOut: true, cancelled: false });
    const all = await run(() => html(body), { ...PERIOD, includeCancelled: true });
    expect(all.out.events[1]).toMatchObject({ title: "Other Band", cancelled: true });
  });

  test("members-only and volunteer nights are left out, and so are places outside the two kommuner", async () => {
    const { out } = await run(() =>
      html(
        page([
          {},
          { path: "/show/2030/12/7/a", title: "Frivilligfest // Kun for frivillige", stamps: "20301207T190000Z/20301208T010000Z" },
          { path: "/show/2030/12/8/b", title: "Planted Night", excerpt: "Members only", stamps: "20301208T190000Z/20301209T010000Z" },
          { path: "/show/2030/12/9/c", title: "Out of town", place: "Planted Hall", map: "1 Plantevej Kastrup, 2770 Denmark", stamps: "20301209T190000Z/20301210T010000Z" },
          { path: "/show/2030/12/10/d", title: "Guest gig", place: "Planted Hall", map: "1 Plantevej Frederiksberg, 2000 Denmark", stamps: "20301210T190000Z/20301211T010000Z" },
        ]),
      ),
    );
    expect(out.events.map((e: any) => [e.title, e.venue, e.address])).toEqual([
      ["Planted Band + Support: Seed", "Spillestedet Stengade", "Stengade 18, 2200 København N"],
      ["Guest gig", "Planted Hall", "1 Plantevej Frederiksberg, 2000"],
    ]);
    expect(out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("--query searches the title and the categories", async () => {
    const body = page([{ title: "A", cats: ["Vinterjazz Festival"] }, { path: "/show/2030/12/6/b", title: "B" }]);
    expect((await run(() => html(body), { ...PERIOD, query: "VINTERJAZZ" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: a card of the period that cannot be read, the limit, and a period with today in it", async () => {
    const odd = await run(() => html(page([{}, { path: "/show/2030/12/9/x", stamps: null, title: "" }, { path: "", title: "No link" }])));
    expect(odd.out).toMatchObject({ total: 1, unreadable: 2, complete: false });
    // an odd card dated outside the period says nothing about it
    const outside = await run(() => html(page([{}, { path: "", title: "No link", stamps: "20310203T190000Z/20310204T010000Z" }])));
    expect(outside.out).toMatchObject({ unreadable: 0, complete: true });
    const limited = await run(() => html(page([{}, { path: "/show/2030/12/6/b" }])), { ...PERIOD, limit: 1 });
    expect(limited.out).toMatchObject({ total: 2, complete: false });
    expect(limited.out.events).toHaveLength(1);
    expect((await run(() => html(page([{}])), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("no event in the period is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([{ past: true, path: "/show/2030/11/1/past", stamps: "20301101T190000Z/20301102T010000Z" }])));
    expect(out).toMatchObject({ total: 0, events: [], complete: true });
  });

  test("an answer of another shape is Drift: no event list, an empty one, cards none of which can be read, JSON", async () => {
    const kind = async (answer: () => Response) => (await failure(run(answer))).kind;
    expect(await kind(() => html("<!doctype html><html><body><p>New design</p></body></html>"))).toBe("drift");
    expect(await kind(() => html(page([])))).toBe("drift");
    expect(await kind(() => html(page([{ stamps: null, title: "" }])))).toBe("drift");
    expect(await kind(() => new Response(JSON.stringify({ upcoming: [] }), { headers: { "content-type": "application/json" } }))).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    const parse = (a: Record<string, unknown>) => (eventList.args as any).safeParse(a).success;
    expect(parse({ from: "2030-02-30" })).toBe(false);
    expect(parse({ from: "6/12/2030" })).toBe(false);
    expect(parse({ limit: "0" })).toBe(false);
    expect(parse({ limit: "301" })).toBe(false);
    let calls = 0;
    const e = await failure(run(() => (calls++, html(page([{}]))), { from: "2030-12-02", to: "2030-12-01" }));
    expect(e.kind).toBe("input");
    expect(calls).toBe(0);
  });
});

describe("helpers", () => {
  test("a price: free only when entry is free for all, paid when the card links its tickets", () => {
    expect(priceOf(["Free Entry"], false, null)).toEqual({ priceDKK: 0, free: true, priceText: "Free Entry" });
    expect(priceOf([], true, null)).toEqual({ priceDKK: 0, free: true, priceText: "Free Entry" });
    expect(priceOf(["Gratis adgang"], false, null)).toMatchObject({ priceDKK: 0, free: true });
    expect(priceOf(["Free entry before 22:00"], false, null)).toEqual({ priceDKK: null, free: null, priceText: "Free entry before 22:00" });
    expect(priceOf(["Gratis entré med medlemskort"], true, null)).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf(["Tickets: 120 kr."], false, "https://billetto.dk/e/x")).toEqual({ priceDKK: 120, free: false, priceText: "Tickets: 120 kr." });
    expect(priceOf([], false, "https://billetto.dk/e/x")).toEqual({ priceDKK: null, free: false, priceText: null });
    expect(priceOf([], false, null)).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("status words, clocks, ticket links, the kommuner and members-only", () => {
    expect(statusOf("Planted // Free Entry")).toEqual({ title: "Planted", soldOut: null, cancelled: false, freeInTitle: true });
    expect(statusOf("Planted - Gratis Adgang")).toMatchObject({ title: "Planted", freeInTitle: true });
    expect(statusOf("Planted (Sold Out)")).toMatchObject({ title: "Planted", soldOut: true });
    expect(statusOf("POSTPONED: Planted")).toMatchObject({ title: "Planted", cancelled: true });
    expect(statusOf("Planted - Udskudt til 2028")).toMatchObject({ title: "Planted", cancelled: true });
    expect(statusOf("Planted (postponed to 12 March)")).toMatchObject({ title: "Planted", cancelled: true });
    expect(statusOf("Planted - Sold Out!")).toMatchObject({ title: "Planted", soldOut: true });
    expect(statusOf("Sold Out Stadiums")).toMatchObject({ title: "Sold Out Stadiums", soldOut: null });
    expect([clockOf("20:00"), clockOf("8.30"), clockOf("24:00"), clockOf(null)]).toEqual(["20:00", "08:30", null, null]);
    expect(ticketOf(["https://www.facebook.com/events/1", "https://billetto.dk/e/e-1/select?color=%23459197"])).toBe("https://billetto.dk/e/e-1");
    expect(ticketOf(["https://www.facebook.com/events/1"])).toBe(null);
    expect(["1000", "2200", "2300", "2450", "2000", "2500", "2700", "2720"].every(inKommuner)).toBe(true);
    expect(["2770", "2791", "2600", "2900", "0999"].some(inKommuner)).toBe(false);
    expect(membersOnly("Medlemsaften", [])).toBe(true);
    expect(membersOnly("Planted Band", ["Member discount on Billetto"])).toBe(false);
  });
});

test("the Contract asks only for the front page", () => {
  expect(listEvents.rest?.path).toBe("/");
  expect(listEvents.rest?.query).toBeUndefined();
});
