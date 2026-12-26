import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { decode, isIn, marketPostcode, plain, postcodeOf, toRows, type Entry } from "../src/lib/events";
import site from "../src/site";
import { failure, fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const entry = (o: Partial<Entry> = {}): Entry => ({
  id: 1,
  title: "Loppemarked i Remisen",
  description: "<p>Kom og &amp; find <strong>skatte</strong>.</p>",
  url: "https://loppemarkeder.dk/loppemarked/remisen/",
  all_day: false,
  start_date: "2030-12-07 10:00:00",
  end_date: "2030-12-07 16:00:00",
  cost: "",
  website: "https://www.facebook.com/events/1/",
  hide_from_listings: false,
  categories: [{ name: "Storkøbenhavn" }],
  venue: { venue: "Blegdamsvej 132, 2100 Kbh Ø", address: "Blegdamsvej 132, 2100 Kbh Ø" },
  ...o,
});
const page = (events: Entry[], totalPages = 1) =>
  new Response(JSON.stringify({ events, total: events.length, total_pages: totalPages }), { headers: { "content-type": "application/json" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};

describe("text", () => {
  test("WordPress entities become characters", () => {
    expect(decode("Københavns Loppetorv &#8211; Gospel &#038; Genbrug &amp; mere")).toBe("Københavns Loppetorv – Gospel & Genbrug & mere");
  });
  test("the description is one line of text", () => {
    expect(plain("<p>Kom og &amp; find <strong>skatte</strong>.</p><p>Gratis</p>")).toBe("Kom og & find skatte. Gratis");
    expect(plain("")).toBeNull();
  });
});

const inPlace = (venue: string | null, address: string | null, title: string, categories: string[], description: string | null = null, zip: string | null = null) =>
  isIn("kbh", venue, address, title, categories, marketPostcode(venue, address, zip, description));

describe("Copenhagen", () => {
  test("a postcode is four digits before a town, never a house number", () => {
    expect(postcodeOf("Blegdamsvej 132, 2100 Kbh Ø")).toBe("2100");
    expect(postcodeOf("Israels Plads, 1361 Copenhagen, Denmark")).toBe("1361");
    expect(postcodeOf("Industrivej 1234")).toBeNull();
  });
  test("the postcode decides: Copenhagen and Frederiksberg in, the suburbs out, whatever the region says", () => {
    expect(inPlace(null, "Brønshøjvej 3, 2700 Brønshøj", "x", [])).toBe(true);
    expect(inPlace(null, "Falkoner Allé 1, 2000 Frederiksberg", "x", [])).toBe(true);
    expect(inPlace(null, "Værebrovej 72, 2880 Bagsværd", "x", ["Storkøbenhavn"])).toBe(false);
    expect(inPlace(null, "Strandvejen 235, 2920 Charlottenlund", "x", ["Storkøbenhavn"])).toBe(false);
  });
  test("without a postcode, the site's region Storkøbenhavn or a Copenhagen name", () => {
    expect(inPlace("Vanløse Torv Loppemarked", "Vanløse Torv", "Vanløse Torv Loppemarked", [])).toBe(true);
    expect(inPlace("Falkoner alle 63", "Falkoner alle 63", "Falkoner Loppemarked", ["Storkøbenhavn"])).toBe(true);
    expect(inPlace("Torvet", "Torvet", "Loppemarked i Ærøskøbing", ["Fyn"])).toBe(false);
  });
  test("without one in the place, an address in the description decides, never a year", () => {
    expect(inPlace("Kometen", "Kometen", "Weekend loppemarked i Kometen", ["Storkøbenhavn"], "Kom til Kometen, Hvidovrevej 280, 2650 Hvidovre.")).toBe(false);
    expect(inPlace("Remisen", "Remisen", "Loppemarked", ["Storkøbenhavn"], "Remisen, Blegdamsvej 132, 2100 København Ø")).toBe(true);
    expect(inPlace("Kometen", "Kometen", "Loppemarked", ["Storkøbenhavn"], "Lørdag 7/11 2026 fra kl. 10")).toBe(true);
  });
  test("the place's own postcode field decides when its text has none; no field, or something else in it, is none", () => {
    expect(inPlace("Kometen", "Hvidovrevej 280", "Loppemarked", ["Storkøbenhavn"], null, "2650")).toBe(false);
    expect(inPlace("Remisen", "Blegdamsvej 132", "Loppemarked", [], null, "2100")).toBe(true);
    expect(inPlace("Remisen", "Blegdamsvej 132, 2100 København Ø", "Loppemarked", [], null, "5000")).toBe(true);
    for (const zip of ["", "DK", null]) expect(inPlace("Kometen", "Kometen", "Loppemarked", ["Storkøbenhavn"], null, zip)).toBe(true);
  });
  test("--city: another city's markets, by postcode or name", async () => {
    const market = (id: number, venue: object) => entry({ id, title: "Loppemarked", categories: [{ name: "Fyn" }], venue });
    const markets = [entry(), market(2, { venue: "Kirkeby Gamle Mejeri", address: "Assensvej 13", zip: "5771" }), market(3, { venue: "Hallen", address: "Ørbækvej 350, 5220 Odense" }), market(4, { venue: "Arena Svendborg", address: "Ryttervej 70" })];
    const asked = { from: "2030-12-01", to: "2030-12-31" };
    const of = async (city?: string) => (await run(() => page(markets), { ...asked, ...(city && { city }) })).out.events.map((e: any) => [e.id, e.postcode, e.area]);
    expect(await of("svendborg")).toEqual([["2-2030-12-07", "5771", "svendborg"], ["4-2030-12-07", null, "svendborg"]]);
    expect(await of()).toEqual([["1-2030-12-07", "2100", "kbh"]]);
  });
  test("a market whose description puts it outside Copenhagen is no row", () => {
    expect(toRows(entry({ venue: { venue: "Kometen", address: "Kometen" }, description: "<p>Kometen, Hvidovrevej 280, 2650 Hvidovre</p>" }))).toEqual([]);
  });
});

describe("rows", () => {
  test("an entry is a row with its hours, place, categories and both links", () => {
    expect(toRows(entry())![0]).toEqual({
      id: "1-2030-12-07",
      title: "Loppemarked i Remisen",
      date: "2030-12-07",
      time: "10:00",
      endTime: "16:00",
      endDate: "2030-12-07",
      venue: "Blegdamsvej 132, 2100 Kbh Ø",
      address: "Blegdamsvej 132, 2100 Kbh Ø",
      postcode: "2100",
      area: "kbh",
      categories: ["Storkøbenhavn"],
      price: null,
      cancelled: false,
      url: "https://loppemarkeder.dk/loppemarked/remisen/",
      website: "https://www.facebook.com/events/1/",
      description: "Kom og & find skatte.",
    });
  });
  test("a market over several days is a row on each day", () => {
    const rows = toRows(entry({ start_date: "2030-12-06 10:00:00", end_date: "2030-12-08 16:00:00" }))!;
    expect(rows.map((r) => [r.id, r.date, r.endDate])).toEqual([
      ["1-2030-12-06", "2030-12-06", "2030-12-08"],
      ["1-2030-12-07", "2030-12-07", "2030-12-08"],
      ["1-2030-12-08", "2030-12-08", "2030-12-08"],
    ]);
  });
  test("an all-day market has no hours; no place is null; a title saying aflyst is cancelled", () => {
    expect(toRows(entry({ all_day: true, start_date: "2030-12-07 00:00:00", end_date: "2030-12-07 23:59:59" }))![0]).toMatchObject({ time: null, endTime: null });
    expect(toRows(entry({ venue: [], title: "Loppemarked på Nørrebro" }))![0]).toMatchObject({ venue: null, address: null });
    expect(toRows(entry({ title: "AFLYST: Loppemarked i Remisen" }))![0]).toMatchObject({ cancelled: true });
  });
  test("a market outside Copenhagen is no row; one that cannot be read is null", () => {
    expect(toRows(entry({ venue: { venue: "Torvet 5, 5970 Ærøskøbing", address: "Torvet 5, 5970 Ærøskøbing" }, categories: [] }))).toEqual([]);
    expect(toRows(entry({ start_date: "soon" }))).toBeNull();
    expect(toRows(entry({ title: " " }))).toBeNull();
  });
});

describe("event list", () => {
  test("asks the public events API a month around the period, 50 at a time, so a market over several days is found", async () => {
    const { calls } = await run(() => page([entry()]), { from: "2030-12-07", to: "2030-12-07" });
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(u.origin + u.pathname).toBe("https://loppemarkeder.dk/wp-json/tribe/events/v1/events");
    expect(Object.fromEntries(u.searchParams)).toEqual({ start_date: "2030-11-06", end_date: "2031-01-07", per_page: "50", page: "1" });
  });
  test("follows the pages until the last one, and never past it", async () => {
    const { out, calls } = await run((req) => {
      const p = Number(new URL(req.url).searchParams.get("page"));
      return page([entry({ id: p })], 3);
    });
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["1-2030-12-07", "2-2030-12-07", "3-2030-12-07"]);
    expect(out.complete).toBe(true);
  });
  test("an empty period is complete with no rows", async () => {
    const { out, calls } = await run(() => new Response(JSON.stringify({ events: [], total: 0, total_pages: 0 }), { headers: { "content-type": "application/json" } }));
    expect(calls).toHaveLength(1);
    expect(out).toMatchObject({ total: 0, complete: true, events: [] });
  });
  test("keeps the period's days, leaves cancelled and hidden markets out unless asked, and sorts by start", async () => {
    const data = [
      entry({ id: 1, start_date: "2030-12-20 11:00:00", end_date: "2030-12-20 15:00:00" }),
      entry({ id: 2, title: "Aflyst loppemarked" }),
      entry({ id: 3, start_date: "2031-01-02 10:00:00", end_date: "2031-01-02 15:00:00" }),
      entry({ id: 4, start_date: "2030-11-30 10:00:00", end_date: "2030-12-01 15:00:00" }),
      entry({ id: 5, hide_from_listings: true }),
    ];
    const { out } = await run(() => page(data));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["4-2030-12-01", "1-2030-12-20"]);
    const all = await run(() => page(data), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true });
    expect(all.out.events).toHaveLength(3);
  });
  test("is not complete when the paging is cut off, a market cannot be read, or there are more rows than --limit", async () => {
    const endless = await run((req) => page([entry({ id: Number(new URL(req.url).searchParams.get("page")) })], 999));
    expect(endless.out.complete).toBe(false);
    expect(endless.calls).toHaveLength(20);
    const unreadable = await run(() => page([entry(), entry({ id: 2, end_date: "never" })]));
    expect(unreadable.out).toMatchObject({ complete: false, unreadable: 1 });
    expect(unreadable.out.events).toHaveLength(1);
    const many = await run(() => page([entry({ id: 1 }), entry({ id: 2 })]), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(many.out).toMatchObject({ total: 2, complete: false });
    expect(many.out.events).toHaveLength(1);
  });
  test("the output fits the command's own output schema", async () => {
    const { out } = await run(() => page([entry(), entry({ id: 2, venue: [], website: "", description: null, categories: [] , title: "Loppemarked i Valby" })]));
    expect(out.events).toHaveLength(2);
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });
});

test("a 403 from the host's Imunify360 is a block, never Drift (#416)", async () => {
  const refusal = { message: "Access denied by Imunify360 bot-protection. IPs used for automation should be whitelisted" };
  const e = await failure(run(() => new Response(JSON.stringify(refusal), { status: 403, headers: { "content-type": "application/json" } })));
  expect([e.kind, e.details.blocked]).toEqual(["network", "imunify360"]);
});
