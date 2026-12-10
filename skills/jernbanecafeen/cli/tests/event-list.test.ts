import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listEvents from "../src/operations/listEvents";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type C = { path?: string; title?: string; date?: string; stamps?: string | null; body?: string | null; past?: boolean };
// The markup of a card on the calendar page, as captured: a 24-hour clock and a calendar link in UTC.
const article = (c: C) => {
  const link = c.path === undefined ? "/kalender/planted-aften" : c.path;
  const date = c.date ?? "2030-12-06";
  const stamps = c.stamps === undefined ? "20301206T180000Z/20301206T210000Z" : c.stamps;
  return `<article class="eventlist-event eventlist-event--${c.past ? "past" : "upcoming"}">
  <div class="eventlist-column-date"><div class="eventlist-datetag-startdate">6.</div></div>
  <div class="eventlist-column-info">
  <h1 class="eventlist-title"><a href="${link}" class="eventlist-title-link">${c.title ?? "Live Music - Planted Band "}</a></h1>
  <ul class="eventlist-meta event-meta">
    ${stamps ? `<li class="eventlist-meta-item eventlist-meta-date"><time class="event-date" datetime="${date}">fredag den 6. december 2030</time></li>
    <li class="eventlist-meta-item eventlist-meta-time"><span class="event-time-localized"><time class="event-time-localized-start" datetime="${date}">19.00</time><span class="event-datetime-divider"></span><time class="event-time-localized-end" datetime="${date}">22.00</time></span></li>` : ""}
    <li class="eventlist-meta-item eventlist-meta-address">Planted Café <a href="http://maps.google.com?q=x" class="eventlist-meta-address-maplink">(kort)</a></li>
    ${stamps ? `<li class="eventlist-meta-item eventlist-meta-export"><a href="http://www.google.com/calendar/event?action=TEMPLATE&text=x&dates=${stamps}&location=x" class="eventlist-meta-export-google">Google Kalender</a><a href="${link}?format=ical" class="eventlist-meta-export-ical"></a></li>` : ""}
  </ul>
  ${c.body === null ? "" : `<div class="eventlist-excerpt">${c.body ?? `<p><strong>Planted Band</strong><br>Swing &amp; viser.</p><p>Det koster 30 kr. at være med.</p>`}</div>`}
  <a href="${link}" class="eventlist-button">Se begivenhed</a>
  </div>
</article>`;
};
const page = (cards: C[]) => `<!doctype html><html><body><div class="sqs-events-collection-list events"><div class="eventlist eventlist--upcoming">${cards.map(article).join("")}</div></div></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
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
  test("reads the card into a row with one plain page load and no query string", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(u.origin + u.pathname).toBe("https://www.jernbanecafeen.dk/kalender");
    expect(u.search).toBe(""); // robots.txt disallows the JSON and iCal formats
    expect(out.complete).toBe(true);
    expect(out.events).toEqual([
      {
        id: "planted-aften",
        title: "Live Music - Planted Band",
        date: "2030-12-06",
        time: "19:00",
        endDate: "2030-12-06",
        endTime: "22:00",
        venue: "Jernbanecaféen",
        address: "Reventlowsgade 16, 1651 København V",
        area: "cph",
        priceMinDKK: 30,
        priceMaxDKK: 30,
        free: false,
        priceText: "Det koster 30 kr. at være med.",
        soldOut: null,
        cancelled: false,
        url: "https://www.jernbanecafeen.dk/kalender/planted-aften",
        ticketUrl: null,
        description: "Planted Band\nSwing & viser.\nDet koster 30 kr. at være med.",
      },
    ]);
  });

  test("a card without a text is a row with no price and no description, not Drift", async () => {
    const { out } = await run(() => html(page([{ body: null }])));
    expect(out.events[0]).toMatchObject({ title: "Live Music - Planted Band", priceMinDKK: null, free: null, priceText: null, description: null });
  });

  test("two evenings on one day are two rows, soonest first", async () => {
    const { out } = await run(() =>
      html(page([{ path: "/kalender/late", title: "Late", stamps: "20301206T200000Z/20301206T220000Z" }, { path: "/kalender/early", title: "Early" }])),
    );
    expect(out.events.map((e: { id: string; time: string }) => [e.id, e.time])).toEqual([["early", "19:00"], ["late", "21:00"]]);
  });

  test("the same evening listed twice under two links is one row", async () => {
    const { out } = await run(() => html(page([{ path: "/kalender/a", title: "Live Music - Ældrebyrden" }, { path: "/kalender/b", title: "Live Music - Ældrebyrden " }])));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["a"]);
    expect(out.duplicates).toBe(1);
    expect(out.complete).toBe(true);
  });

  test("never leaves the site: every request stays on www.jernbanecafeen.dk", async () => {
    const { calls } = await run(() => html(page([{}, { path: "/kalender/b" }])));
    expect(calls.every((r) => new URL(r.url).hostname === "www.jernbanecafeen.dk")).toBe(true);
  });

  test("one odd card is counted, the others still come back, and the answer is not complete", async () => {
    const { out } = await run(() => html(page([{}, { path: "/kalender/x", stamps: null }, { path: "", title: "No link" }])));
    expect(out.total).toBe(1);
    expect(out.unreadable).toBe(2);
    expect(out.complete).toBe(false);
  });

  test("more rows than --limit is not complete", async () => {
    const { out } = await run(() => html(page([{ path: "/kalender/a" }, { path: "/kalender/b", title: "Other" }])), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("a period reaching into the past before the page's oldest event is not complete", async () => {
    const { out } = await run(() => html(page([{ past: true }])), { from: "2020-01-01", to: "2030-12-31" });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("cancelled events come only with --include-cancelled", async () => {
    const cards = [{ path: "/kalender/a", title: "AFLYST: Live Music - Planted Band" }];
    expect((await run(() => html(page(cards)))).out.events).toEqual([]);
    const { out } = await run(() => html(page(cards)), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true });
    expect(out.events[0]).toMatchObject({ cancelled: true });
  });

  test("no event in the period is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([{ past: true }])), { from: "2031-01-01" });
    expect(out.total).toBe(0);
    expect(out.events).toEqual([]);
  });

  test("a page with no event list is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>New design</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("a list with no card is Drift", async () => {
    const e = await failure(run(() => html(page([]))));
    expect(e.kind).toBe("drift");
  });

  test("cards none of which can be read are Drift", async () => {
    const e = await failure(run(() => html(page([{ stamps: null }, { path: "/kalender/b", stamps: null }]))));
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

test("the Contract asks only for the calendar page", () => {
  expect(listEvents.rest?.path).toBe("/kalender");
  expect(listEvents.rest?.query).toBeUndefined();
});
