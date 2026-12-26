import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { addDays, endOf, postcodeOf, priceOf, selectEvents, startOf, windowDaysOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
const run = async (body: string, args: Record<string, unknown>) => {
  const f = fakeFetch(() => html(body));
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

type E = {
  id?: string;
  title?: string;
  start?: string;
  hours?: string;
  dances?: string;
  free?: boolean;
  price?: string;
  availability?: string;
  status?: string;
  street?: string;
  url?: string;
};
// An event card in the guide's day list, as captured.
const card = (e: E = {}) => `<article class="event-card sv-event-card-designed" data-sv-source-event-id="${e.id ?? "24093"}" data-sv-card-families-socials="${e.dances ?? "salsa"}" itemscope itemtype="https://schema.org/Event">
  <a itemprop="url" href="${e.url ?? "https://www.salsavida.com/event/denmark/copenhagen/planted-social/"}">
    <div class="event-list-details"><h4 class="event-title" itemprop="name">${e.title ?? "Planted Salsa &amp; Social"}</h4>
      <div class="sv-guide-card-meta"><span class="sv-lesson-style">Salsa</span>
        <div class="event-time"><span class="sv-card-time-value">${e.hours ?? "6:30 PM - 11:00 PM"}</span></div>
        <div class="recurring"><p><span>Copenhagen</span></p></div>
        <span class="sv-guide-card-format">Class &amp; Social</span>
        ${e.free ? `<div class="sv-card-traits"><span class="sv-card-trait sv-card-trait--free"> Free </span></div>` : ""}
      </div>
      <meta itemprop="startDate" content="${e.start ?? "2030-12-22T18:30:00+01:00"}">
      <div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
        <meta itemprop="url" content="https://planted.example/sundays/"><meta itemprop="price" content="${e.price ?? "80.00"}"><meta itemprop="priceCurrency" content="DKK">
        <meta itemprop="availability" content="${e.availability ?? "https://schema.org/InStock"}"></div>
      <meta itemprop="description" content="Planted hosts a social.

Doors at 18:30.">
      <meta itemprop="eventStatus" content="${e.status ?? "https://schema.org/EventScheduled"}">
      <span itemprop="location" itemscope itemtype="https://schema.org/Place" hidden><meta itemprop="name" content="Planted Hall"><span itemprop="address" itemscope itemtype="https://schema.org/PostalAddress" hidden><meta itemprop="streetAddress" content="${e.street ?? "Plantevej 75A, 2000 Frederiksberg, Denmark"}"><meta itemprop="addressLocality" content="Frederiksberg"></span><span itemprop="geo" itemscope itemtype="https://schema.org/GeoCoordinates" hidden><meta itemprop="latitude" content="55.68"><meta itemprop="longitude" content="12.52"></span></span><span itemprop="organizer" itemscope itemtype="https://schema.org/Organization" hidden><meta itemprop="name" content="Planted Club"><meta itemprop="url" content="https://planted.example/"></span>
    </div>
  </a>
</article>`;
const page = (cards: E[], start = "2030-12-20", script = "const dayWindow = 14;") => `<!doctype html><html><body>
  <input id="sv-jump-date-input" class="jump-date-input" type="date" min="${start}" value="${start}">
  <div id="sv-list-wrapper"><section class="date-block">${cards.map(card).join("")}</section></div>
  <script>(function(){ ${script} const ajaxUrl = 'https://www.salsavida.com/wp-admin/admin-ajax.php'; })();</script>
</body></html>`;
const PERIOD = { from: "2030-12-21", to: "2031-01-02" };

describe("event list", () => {
  test("reads a card into a row with one load of the guide", async () => {
    const { out, calls } = await run(page([{}]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://www.salsavida.com/guides/denmark/copenhagen/"]]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "24093-2030-12-22-1830",
        title: "Planted Salsa & Social",
        date: "2030-12-22",
        time: "18:30",
        endTime: "23:00",
        venue: "Planted Hall",
        address: "Plantevej 75A, 2000 Frederiksberg",
        point: { lat: 55.68, lng: 12.52 },
        area: "kbh",
        dances: ["Salsa"],
        format: "Class & Social",
        priceDKK: 80,
        free: false,
        priceText: "80 DKK",
        soldOut: null,
        cancelled: false,
        url: "https://www.salsavida.com/event/denmark/copenhagen/planted-social/",
        ticketUrl: "https://planted.example/sundays/",
        organiser: "Planted Club",
        organiserUrl: "https://planted.example/",
        description: "Planted hosts a social. Doors at 18:30.",
      },
    ]);
  });

  test("each date and each start is a row of its own, soonest first, only the period's; clock times are Copenhagen's", async () => {
    const cards = [
      { start: "2030-12-29T18:30:00+01:00" },
      { start: "2030-12-22T21:00:00+01:00", hours: "9:00 PM - 2:00 AM" },
      {},
      { start: "2030-12-20T18:30:00+01:00" },
      // the same evening written in UTC
      { id: "7", start: "2030-12-23T19:00:00Z" },
    ];
    const { out } = await run(page(cards), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([
      ["24093-2030-12-22-1830", "18:30", "23:00"],
      ["24093-2030-12-22-2100", "21:00", "02:00"],
      ["7-2030-12-23-2000", "20:00", "23:00"],
      ["24093-2030-12-29-1830", "18:30", "23:00"],
    ]);
  });

  test("the dances of the social, a free one, a sold-out one; a cancelled one only with --include-cancelled", async () => {
    const body = page([
      { id: "1", dances: "salsa,bachata" },
      { id: "2", price: "0", free: true },
      { id: "3", availability: "https://schema.org/SoldOut" },
      { id: "4", status: "https://schema.org/EventCancelled" },
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => e.id.split("-")[0])).toEqual(["1", "2", "3"]);
    expect(out.events[0]).toMatchObject({ dances: ["Salsa", "Bachata"] });
    expect(out.events[1]).toMatchObject({ priceDKK: 0, free: true, priceText: "Free" });
    expect(out.events[2]).toMatchObject({ soldOut: true });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[3]).toMatchObject({ cancelled: true });
  });

  test("only Copenhagen and Frederiksberg: a social in the suburbs is no row, and not unreadable", async () => {
    const body = page([{ id: "1", street: "Jernbane Allé 38, 2720 Vanløse, Denmark" }, { id: "2", street: "Lyngby Hovedgade 2, 2800 Kongens Lyngby, Denmark" }]);
    const { out } = await run(body, PERIOD);
    expect(out).toMatchObject({ total: 1, unreadable: 0, complete: true });
    expect(out.events[0]).toMatchObject({ address: "Jernbane Allé 38, 2720 Vanløse" });
  });

  test("--city: Copenhagen unless asked, each row's area; a city without a guide is refused", async () => {
    const { out, calls } = await run(page([{}]), { ...PERIOD, city: "kbh" });
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/guides/denmark/copenhagen/"]);
    expect(out).toEqual((await run(page([{}]), PERIOD)).out);
    expect((eventList.args as any).safeParse({ city: "svendborg" }).success).toBe(false);
    // the postcodes are the city's: another's guide keeps its own
    const guide = { windowStart: "2030-12-20", scripts: [], events: [{ id: "1", title: "Planted", url: "https://planted.example/", start: "2030-12-22T18:30:00+01:00", street: "Plantevej 1, 5700 Svendborg, Denmark" }] } as any;
    const of = (city: "kbh" | "svendborg") => selectEvents(guide, { ...PERIOD, today: "2030-12-20", city, includeCancelled: false, limit: 40 }).events.map((e) => e.area);
    expect([of("svendborg"), of("kbh")]).toEqual([["svendborg"], []]);
  });

  test("--query searches the title, the place, the dance, the organiser and the text", async () => {
    const body = page([{ id: "1", dances: "bachata", title: "Non Stop" }, { id: "2" }]);
    expect((await run(body, { ...PERIOD, query: "BACHATA planted" })).out.events.map((e: any) => e.title)).toEqual(["Non Stop"]);
  });

  test("not complete: an unreadable card of the period, the limit, today, a day past the guide's fortnight", async () => {
    expect((await run(page([{}, { id: "2", title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { id: "2", start: "Snart" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // a card with no postcode cannot be placed in the city or out of it
    expect((await run(page([{}, { id: "2", street: "Somewhere, Denmark" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { id: "2", title: "", start: "2031-01-05T19:00:00+01:00" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([{}, { id: "2" }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    // a period from today, which the guide may have dropped what has begun of
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    const soon = `${addDays(today, 2)}T19:00:00+01:00`;
    expect((await run(page([{ start: soon }], today), { to: addDays(today, 5) })).out).toMatchObject({ total: 1, complete: false });
    expect((await run(page([{ start: soon }], today), { from: addDays(today, 1), to: addDays(today, 5) })).out).toMatchObject({ total: 1, complete: true });
    // the list's fortnight is 2030-12-20 to 2031-01-02: a later day is not on the page
    expect((await run(page([{}]), { ...PERIOD, to: "2031-01-03" })).out).toMatchObject({ total: 1, complete: false });
    // a page whose script no longer says how many days it holds
    expect((await run(page([{}], "2030-12-20", "const days = 14;"), PERIOD)).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty fortnight is an empty list; another page, or cards none of which can be read, are Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><p>Moved</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ start: "22.12.2030" }]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{}]).replace(/<input[^>]*>/, ""), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-22", to: "2030-12-21" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: free only when the card says so, DKK as the site writes it", () => {
    expect(priceOf({ price: "0", currency: "DKK", freeTrait: "Free" })).toEqual({ priceDKK: 0, free: true, priceText: "Free" });
    expect(priceOf({ price: "0", currency: "DKK", freeTrait: null })).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf({ price: "70.00", currency: "DKK", freeTrait: null })).toEqual({ priceDKK: 70, free: false, priceText: "70 DKK" });
    expect(priceOf({ price: "12.50", currency: "EUR", freeTrait: null })).toEqual({ priceDKK: null, free: false, priceText: "12.50 EUR" });
    expect(priceOf({ price: null, currency: null, freeTrait: null })).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("starts, ends, postcodes and the fortnight", () => {
    expect(startOf("2031-07-04T19:00:00+02:00")).toEqual({ date: "2031-07-04", time: "19:00" });
    expect(startOf("2030-12-31T23:30:00Z")).toEqual({ date: "2031-01-01", time: "00:30" });
    expect([startOf("2030-12-22T19:00:00"), startOf("2030-12-22"), startOf(null)]).toEqual([null, null, null]);
    expect([endOf("7:00 PM - 1:00 AM"), endOf("11 AM – 12 PM"), endOf("6:30 PM"), endOf("7:00 PM - 13:00 PM")]).toEqual(["01:00", "12:00", null, null]);
    expect([postcodeOf("Nyelandsvej 75A, 2000 Frederiksberg, Denmark"), postcodeOf("Copenhagen")]).toEqual([2000, null]);
    expect([windowDaysOf([null, "let x = 1; const dayWindow = 14; "]), windowDaysOf(["dayWindow"])]).toEqual([14, null]);
  });
});
