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

// The markup of a card on The Pond's events page, with planted values.
type C = { path?: string; title?: string; stamps?: string | null; excerpt?: string | null; past?: boolean };
const article = (c: C) => {
  const link = c.path === undefined ? "/upcoming-events/test-club-dec-6th" : c.path;
  const stamps = c.stamps === undefined ? "20301206T160000Z/20301206T180000Z" : c.stamps;
  return `<article class="eventlist-event eventlist-event--${c.past ? "past" : "upcoming"} eventlist-event--hasimg">
  <a href="${link}" class="eventlist-column-thumbnail content-fill"><img class="eventlist-thumbnail" src="https://images.example.test/1.png?format=500w"></a>
  <div class="eventlist-column-info">
  <h1 class="eventlist-title"><a href="${link}" class="eventlist-title-link">${c.title ?? "Test Club"}</a></h1>
  <ul class="eventlist-meta event-meta">
    ${stamps ? `<li class="eventlist-meta-item eventlist-meta-date event-meta-item"><time class="event-date" datetime="2030-12-06">Friday, December 6, 2030</time></li>
    <li class="eventlist-meta-item eventlist-meta-time event-meta-item"><span class="event-time-localized"><time class="event-time-localized-start" datetime="2030-12-06">5:00 PM</time><span class="event-datetime-divider"></span><time class="event-time-localized-end" datetime="2030-12-06">7:00 PM</time></span></li>
    <li class="eventlist-meta-item eventlist-meta-export event-meta-item"><a href="http://www.google.com/calendar/event?action=TEMPLATE&text=x&dates=${stamps}" class="eventlist-meta-export-google">Google Calendar</a><a href="${link}?format=ical" class="eventlist-meta-export-ical">ICS</a></li>` : ""}
  </ul>
  ${c.excerpt === null ? "" : `<div class="eventlist-excerpt">${c.excerpt ?? `<p style="white-space:pre-wrap;">Every second Friday we meet.</p><p>Free entry, no sign-up needed.</p><p>Dinner after: <a href="https://billetto.dk/e/planted">Billetto</a></p>`}</div>`}
  <a href="${link}" class="eventlist-button">View Event &#8594;</a>
  </div>
</article>`;
};
const page = (cards: C[]) =>
  `<!doctype html><html><body><div class="sqs-events-collection-list events events-list"><div class="eventlist eventlist--upcoming">${cards
    .filter((c) => !c.past)
    .map(article)
    .join("")}</div><div class="eventlist eventlist--past">${cards
    .filter((c) => c.past)
    .map(article)
    .join("")}</div></div></body></html>`;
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
    expect(u.origin + u.pathname).toBe("https://www.thepondcph.com/upcoming-events");
    expect(u.search).toBe(""); // robots.txt disallows the JSON and iCal formats
    expect(out.complete).toBe(true);
    expect(out.events[0]).toEqual({
      id: "test-club-dec-6th",
      title: "Test Club",
      date: "2030-12-06",
      time: "17:00",
      endDate: "2030-12-06",
      endTime: "19:00",
      venue: "The Pond",
      address: "Poppelgade 6, 2200 København N",
      area: "cph",
      priceMinDKK: 0,
      priceMaxDKK: 0,
      free: true,
      priceText: "Free entry, no sign-up needed.",
      soldOut: null,
      cancelled: false,
      url: "https://www.thepondcph.com/upcoming-events/test-club-dec-6th",
      ticketUrl: "https://billetto.dk/e/planted",
      description: "Every second Friday we meet. Free entry, no sign-up needed. Dinner after: Billetto",
    });
  });

  test("the past list is read too, so an event that has started is still a row", async () => {
    const { out } = await run(() => html(page([{ past: true }, { path: "/upcoming-events/later", stamps: "20301213T160000Z/20301213T180000Z" }])), { from: "2030-12-06" });
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["test-club-dec-6th"]);
    expect(out.complete).toBe(true);
  });

  test("a card without an excerpt is a row with what its title and times give, not Drift", async () => {
    const { out } = await run(() => html(page([{ excerpt: null }, { title: "Other Club", path: "/upcoming-events/other" }])));
    expect(out.events).toHaveLength(2);
    expect(out.events.find((e: { id: string }) => e.id === "test-club-dec-6th")).toMatchObject({ time: "17:00", description: null, free: null });
  });

  test("never follows a link: every request stays on the site", async () => {
    const { calls } = await run(() => html(page([{}, { path: "/upcoming-events/b" }])));
    expect(calls.every((r) => new URL(r.url).hostname === "www.thepondcph.com")).toBe(true);
  });

  test("one odd card is counted and the others still come back", async () => {
    const { out } = await run(() => html(page([{}, { path: "/upcoming-events/x", stamps: null }, { path: "", title: "No link" }, { path: "/upcoming-events/y", excerpt: "" }])));
    expect(out.total).toBe(2);
    expect(out.unreadable).toBe(2);
    expect(out.complete).toBe(false);
    expect(out.events[1]).toMatchObject({ priceMinDKK: null, ticketUrl: null, description: null });
  });

  test("no event in the period is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([{ past: true }])), { from: "2031-01-01" });
    expect(out.total).toBe(0);
    expect(out.events).toEqual([]);
    expect(out.complete).toBe(true);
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
    const e = await failure(run(() => html(page([{ stamps: null }, { path: "/upcoming-events/b", stamps: null }]))));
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
  expect(listEvents.rest?.path).toBe("/upcoming-events");
  expect(listEvents.rest?.query).toBeUndefined();
});
