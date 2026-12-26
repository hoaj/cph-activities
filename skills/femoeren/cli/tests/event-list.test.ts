import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList, { pause } from "../src/commands/event-list";
import { areaOf, decode, readDescription, toRow, type Entry } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => {
  home = tempHome();
  pause.ms = 0;
});
afterEach(() => home.cleanup());

// the site's own way of writing a concert: picture, price, ticket link, then the text
const DESCRIPTION =
  '<p><a href="https://5oeren.dk/wp-content/uploads/2026/11/poster.png"><img src="https://5oeren.dk/wp-content/uploads/2026/11/poster.png" alt="" /></a></p>\n' +
  '<p>Ståpladser<br />\n260,- DKK inkl. gebyr i forsalg<br />\n<a href="https://www.ticketmaster.dk/event/1?camefrom=5oeren&amp;x=1" target="_blank">Køb billetter her (via Ticketmaster)</a></p>\n' +
  "<p><strong>Musikforeningen 5-øren præsenterer: BAND &amp; CO</strong></p>\n<p>Poolen: Bus 2A til Refshaleøen.</p>";

const entry = (o: Partial<Entry> = {}): Entry => ({
  id: 1,
  title: "Østkyst Hustlers",
  description: DESCRIPTION,
  url: "https://5oeren.dk/event/oestkyst-hustlers-7/",
  all_day: false,
  start_date: "2030-03-20 20:00:00",
  end_date: "2030-03-20 20:00:00",
  hide_from_listings: false,
  venue: { venue: "Poolen", address: null, zip: null, city: null },
  ...o,
});
const page = (events: Entry[], totalPages = 1) =>
  new Response(JSON.stringify({ events, total: events.length, total_pages: totalPages }), { headers: { "content-type": "application/json" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-03-01", to: "2030-03-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};

// the calendar sends the concert's slug, a string (captures/event-list)
test("a concert with its slug is read", async () => {
  const { out } = await run(() => page([{ ...entry(), slug: "oestkyst-hustlers-7" } as Entry]));
  expect(JSON.stringify(out)).toContain("Østkyst Hustlers");
});

describe("text", () => {
  test("WordPress entities become characters", () => {
    expect(decode("Frede Fup + Ama&#8217;r Kix &#038; Simon &amp; Garfunkel")).toBe("Frede Fup + Ama’r Kix & Simon & Garfunkel");
  });
  test("the price comes before the ticket link, the text after its paragraph", () => {
    expect(readDescription(DESCRIPTION)).toEqual({
      price: "Ståpladser 260,- DKK inkl. gebyr i forsalg",
      ticketUrl: "https://www.ticketmaster.dk/event/1?camefrom=5oeren&x=1",
      description: "Musikforeningen 5-øren præsenterer: BAND & CO Poolen: Bus 2A til Refshaleøen.",
    });
  });
  test("a door price too; another seller; no link keeps the whole text and no price", () => {
    expect(readDescription('<p>Ståpladser 305,- DKK + gebyr i forsalg 320,- DKK i døren <a href="https://tikkio.com/dk/events/1-x">Køb her</a></p><p>Tekst</p>')).toEqual({
      price: "Ståpladser 305,- DKK + gebyr i forsalg 320,- DKK i døren",
      ticketUrl: "https://tikkio.com/dk/events/1-x",
      description: "Tekst",
    });
    expect(readDescription("<p>Gratis adgang.</p>")).toEqual({ price: null, ticketUrl: null, description: "Gratis adgang." });
  });
});

describe("Copenhagen", () => {
  test("the postcode decides: Copenhagen and Frederiksberg in, Kastrup and Greve out", () => {
    expect(areaOf("Mojo Blues Bar", "1468")).toBe("kbh");
    expect(areaOf("Kulturhus", "2300")).toBe("kbh");
    expect(areaOf("Aulaen, Skottegårdsskolen", "2770")).toBe("outside");
    expect(areaOf("Portalen", "2670")).toBe("outside");
  });
  test("without one, a town outside in the name; else Copenhagen", () => {
    expect(areaOf("Kulturværftet, Helsingør", null)).toBe("outside");
    expect(areaOf("Sneglen, Kastrup Strandpark", null)).toBe("outside");
    expect(areaOf("Poolen", null)).toBe("kbh");
    expect(areaOf(null, null)).toBe("kbh");
  });
});

describe("rows", () => {
  test("an entry is a row with its time, place, price and both links", () => {
    expect(toRow(entry({ venue: { venue: "Aulaen, Skottegårdsskolen", address: "Saltværksvej 65", zip: "2770", city: "Kastrup" } }))).toEqual({
      id: "1",
      title: "Østkyst Hustlers",
      date: "2030-03-20",
      time: "20:00",
      venue: "Aulaen, Skottegårdsskolen",
      address: "Saltværksvej 65, 2770 Kastrup",
      area: "outside",
      price: "Ståpladser 260,- DKK inkl. gebyr i forsalg",
      soldOut: false,
      cancelled: false,
      url: "https://5oeren.dk/event/oestkyst-hustlers-7/",
      ticketUrl: "https://www.ticketmaster.dk/event/1?camefrom=5oeren&x=1",
      description: "Musikforeningen 5-øren præsenterer: BAND & CO Poolen: Bus 2A til Refshaleøen.",
    });
  });
  test("a sold-out concert says so in its title, which loses the mark; aflyst is cancelled", () => {
    expect(toRow(entry({ title: "G-Eazy (US) &#8211; UDSOLGT!" }))).toMatchObject({ title: "G-Eazy (US)", soldOut: true });
    expect(toRow(entry({ title: "AFLYST: Backseat" }))).toMatchObject({ cancelled: true });
  });
  test("no place is null; an all-day entry has no time; one that cannot be read is null", () => {
    expect(toRow(entry({ venue: [] }))).toMatchObject({ venue: null, address: null, area: "kbh" });
    expect(toRow(entry({ all_day: true, start_date: "2030-03-20 00:00:00" }))).toMatchObject({ time: null });
    expect(toRow(entry({ start_date: "soon" }))).toBeNull();
    expect(toRow(entry({ title: " " }))).toBeNull();
  });
});

describe("event list", () => {
  test("asks the public events API for the period and the day after, 50 at a time", async () => {
    const { calls } = await run(() => page([entry()]), { from: "2030-03-20", to: "2030-03-20" });
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(u.origin + u.pathname).toBe("https://5oeren.dk/wp-json/tribe/events/v1/events");
    expect(Object.fromEntries(u.searchParams)).toEqual({ start_date: "2030-03-20", end_date: "2030-03-21", per_page: "50", page: "1" });
  });
  test("follows the pages until the last one, and never past it", async () => {
    const { out, calls } = await run((req) => page([entry({ id: Number(new URL(req.url).searchParams.get("page")) })], 3));
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["1", "2", "3"]);
    expect(out.complete).toBe(true);
  });
  test("an empty period is complete with no rows", async () => {
    const { out, calls } = await run(() => new Response(JSON.stringify({ events: [], total: 0, total_pages: 0 }), { headers: { "content-type": "application/json" } }));
    expect(calls).toHaveLength(1);
    expect(out).toMatchObject({ total: 0, complete: true, events: [] });
  });
  test("keeps the period's days, leaves cancelled and hidden concerts out unless asked, and sorts by start", async () => {
    const data = [
      entry({ id: 1, start_date: "2030-03-25 21:00:00" }),
      entry({ id: 2, title: "Aflyst: Backseat" }),
      entry({ id: 3, start_date: "2030-04-01 20:00:00" }),
      entry({ id: 4, start_date: "2030-03-02 19:30:00" }),
      entry({ id: 5, hide_from_listings: true }),
    ];
    const { out } = await run(() => page(data));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["4", "1"]);
    const all = await run(() => page(data), { from: "2030-03-01", to: "2030-03-31", includeCancelled: true });
    expect(all.out.events).toHaveLength(3);
  });
  test("is not complete when the paging is cut off, a concert cannot be read, or there are more rows than --limit", async () => {
    const endless = await run((req) => page([entry({ id: Number(new URL(req.url).searchParams.get("page")) })], 999));
    expect(endless.out.complete).toBe(false);
    expect(endless.calls).toHaveLength(20);
    const unreadable = await run(() => page([entry(), entry({ id: 2, start_date: "never" })]));
    expect(unreadable.out).toMatchObject({ complete: false, unreadable: 1 });
    expect(unreadable.out.events).toHaveLength(1);
    const many = await run(() => page([entry({ id: 1 }), entry({ id: 2 })]), { from: "2030-03-01", to: "2030-03-31", limit: 1 });
    expect(many.out).toMatchObject({ total: 2, complete: false });
    expect(many.out.events).toHaveLength(1);
  });
  test("the output fits the command's own output schema", async () => {
    const { out } = await run(() => page([entry(), entry({ id: 2, venue: [], description: null, title: "Luftens Helte" })]));
    expect(out.events).toHaveLength(2);
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });
});
