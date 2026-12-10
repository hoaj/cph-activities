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

// Planted events, shaped like rort.dk/events/: a JSON-LD Event list and one card per event, in the same order.
type E = { ev?: string; name?: string; start?: string | null; end?: string; status?: string; offer?: Record<string, unknown> | null; price?: string; book?: string | null; tag?: string; cardTitle?: string; day?: string };
const ld = (e: E) => ({
  "@type": "Event",
  name: e.name ?? "Planted Sauna Night",
  ...(e.start !== null && { startDate: e.start ?? "2030-12-06T19:00:00+01:00" }),
  endDate: e.end ?? "2030-12-06T21:30:00+01:00",
  eventStatus: e.status ?? "https://schema.org/EventScheduled",
  location: { "@type": "Place", name: "Rört" },
  description: "planted words. More planted words.",
  ...(e.offer !== null && { offers: [e.offer ?? { "@type": "Offer", price: 180, priceCurrency: "DKK", url: "https://rort.yogo.dk/frontend/index.html?itemType=event&itemId=1#/login-with-cart", availability: "https://schema.org/InStock" }] }),
});
const card = (e: E) => `<article class="rwo-row" id="rwo-e-${e.ev ?? "1"}" data-ev="${e.ev ?? "1"}" data-cat="community">
<div class="rwo-day"><span class="rwo-d">${e.day ?? "6"}</span><span class="rwo-wd">Fri</span></div>
<div class="rwo-main"><p class="rwo-tags"><span class="rwo-tag">${e.tag ?? "Community"}</span></p>
<h3 class="rwo-title">${(e.cardTitle ?? e.name ?? "Planted Sauna Night").replace(/&/g, "&amp;")}</h3><p class="rwo-meta">Fri 6 Dec · 19:00–21:30 · with Planted Host</p>
<details class="rwo-details"><summary>Details</summary><div class="rwo-desc"><p>More planted words.</p></div></details></div>
<div class="rwo-buy"><p class="rwo-price">${e.price ?? "50 / 180 DKK"}</p><div class="rwo-books">${e.book === null ? "" : `<a class="rwo-book" href="${e.book ?? "https://rort.yogo.dk/frontend/index.html?itemType=class&amp;itemId=2#/login-with-cart"}">Book</a>`}</div></div>
</article>`;
const page = (events: E[], cards: E[] = events) => `<!doctype html><html><head>
<script type="application/ld+json" class="yoast-schema-graph">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"Events"}]}</script>
</head><body><div class="rwo" id="rort-whats-on"><section class="rwo-month"><h2 class="rwo-month-h">December 2030</h2>${cards.map(card).join("")}</section>
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": events.map(ld) })}</script></div></body></html>`;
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
  test("pairs the JSON-LD event with its card in one plain page load", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(u.origin + u.pathname + u.search).toBe("https://rort.dk/events/");
    expect(out).toMatchObject({ source: "Rört (rort.dk)", total: 1, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "1",
      title: "Planted Sauna Night",
      date: "2030-12-06",
      time: "19:00",
      endDate: "2030-12-06",
      endTime: "21:30",
      venue: "Rört",
      address: "Thoravej 35, 2400 København NV",
      area: "cph",
      category: "Community",
      summary: "Fri 6 Dec · 19:00–21:30 · with Planted Host",
      priceDKK: 180,
      priceText: "50 / 180 DKK",
      free: false,
      soldOut: false,
      cancelled: false,
      url: "https://rort.dk/events/#rwo-e-1",
      ticketUrl: "https://rort.yogo.dk/frontend/index.html?itemType=event&itemId=1#/login-with-cart",
      description: "planted words. More planted words.",
    });
  });

  test("never follows a booking link: every request stays on the site", async () => {
    const { calls } = await run(() => html(page([{}, { ev: "2", name: "Other", day: "7", start: "2030-12-07T10:00:00+01:00" }])));
    expect(calls.every((r) => new URL(r.url).hostname === "rort.dk")).toBe(true);
  });

  test("without an offer the price and booking link come from the card", async () => {
    const { out } = await run(() => html(page([{ offer: null, price: "Members incl. / 1,250 DKK" }])));
    expect(out.events[0]).toMatchObject({ priceDKK: 1250, free: false, ticketUrl: "https://rort.yogo.dk/frontend/index.html?itemType=class&itemId=2#/login-with-cart" });
  });

  test("an event with no card, or a card with no event, is counted and the rest still come back", async () => {
    const two = [{}, { ev: "2", name: "Second", day: "7", start: "2030-12-07T10:00:00+01:00" }];
    const lonelyCard = await run(() => html(page([two[0]!], two)));
    expect(lonelyCard.out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    const lonelyEvent = await run(() => html(page(two, [two[0]!])));
    expect(lonelyEvent.out).toMatchObject({ total: 1, unreadable: 1, complete: false });
  });

  test("an event without a start is unreadable", async () => {
    const { out } = await run(() => html(page([{}, { ev: "2", name: "No start", start: null }])));
    expect(out).toMatchObject({ total: 1, unreadable: 2, complete: false });
  });

  test("cancelled events only with --include-cancelled", async () => {
    const events = [{ status: "https://schema.org/EventCancelled" }];
    expect((await run(() => html(page(events)))).out.total).toBe(0);
    const { out } = await run(() => html(page(events)), { from: "2030-12-06", includeCancelled: true });
    expect(out.events[0]).toMatchObject({ cancelled: true });
  });

  test("no event in the period is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([{}])), { from: "2031-01-01" });
    expect(out).toMatchObject({ total: 0, events: [], complete: true });
  });

  test("a page with no event list is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>New design</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("a page without its JSON-LD events is Drift", async () => {
    const e = await failure(run(() => html(page([{}]).replace(/<script type="application\/ld\+json">.*?<\/script>/s, ""))));
    expect(e.kind).toBe("drift");
  });

  test("a list with no card is Drift", async () => {
    const e = await failure(run(() => html(page([{}], []))));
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

test("the Contract asks only for the events page", () => {
  expect(listEvents.rest?.path).toBe("/events/");
  expect(listEvents.rest?.query).toBeUndefined();
});
