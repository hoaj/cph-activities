import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import { doorsOf, linesOf, titleParts } from "../src/lib/events";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type O = { title?: string; price?: number; in_stock?: boolean };
type P = { handle?: string; title?: string; text?: string | null; offers?: O[] };
const SPEED = "<p>Er du klar til at prøve noget nyt?</p>\n<p>Til Speeddating mødes 15 mænd og 15 kvinder.</p>\n<p><strong>Program</strong></p>\n<p><strong>18:50.</strong> Dørene åbner. Du bliver budt velkommen.</p>\n<p><strong>19:10.</strong> Speeddatingen går i gang!</p>";
// One product as the shop's oEmbed document writes it.
const product = (p: P = {}) => ({
  product_id: p.handle ?? "12-januar-2031-speeddating-40-50-ar",
  title: p.title ?? "12. januar 2031: Speeddating 40-50 år",
  description: p.text === undefined ? SPEED : p.text,
  brand: "Forelsket i en fart",
  offers: (p.offers ?? [{ title: "Mand" }, { title: "Kvinde" }]).map((o, i) => ({ title: o.title ?? "Default Title", offer_id: 900 + i, sku: null, price: o.price ?? 265, currency_code: "DKK", in_stock: o.in_stock ?? true })),
  thumbnail_url: "https://cdn.example/x.png",
});
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json+oembed; charset=utf-8" } });
const shop = (products: unknown[]) => () => json({ title: "Events København", products, version: "1.0", type: "link" });

const JANUARY = { from: "2031-01-01", to: "2031-01-31" };
const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = JANUARY) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  eventList.output!.parse(out);
  return { out, calls: f.calls };
};

describe("event list", () => {
  test("a speed dating: one row from one GET, the day from the title, the doors' time from the programme", async () => {
    const { out, calls } = await run(shop([product()]));
    expect(calls.map((r) => new URL(r.url).pathname)).toEqual(["/collections/events-kobenhavn.oembed"]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "12-januar-2031-speeddating-40-50-ar",
      title: "Speeddating 40-50 år",
      date: "2031-01-12",
      time: "18:50",
      venue: null,
      address: null,
      area: "kbh",
      priceDKK: 265,
      soldOut: false,
      cancelled: false,
      description: "Er du klar til at prøve noget nyt? Til Speeddating mødes 15 mænd og 15 kvinder.",
      url: "https://forelsketienfart.dk/products/12-januar-2031-speeddating-40-50-ar",
      ticketUrl: "https://forelsketienfart.dk/products/12-januar-2031-speeddating-40-50-ar",
    });
  });

  test("it names itself, not Chrome: the shop answers a plain fetch that says it is Chrome with 429", async () => {
    const { calls } = await run(shop([product()]));
    expect(calls[0]!.headers["user-agent"]).toBe("hvaskerder (+https://github.com/hoaj/hvaskerder)");
  });

  test("sold out only when every ticket is; the lowest price; a mingle evening without a programme has no time", async () => {
    const { out } = await run(
      shop([
        product({ handle: "a", offers: [{ title: "Mand", in_stock: false }, { title: "Kvinde" }] }),
        product({ handle: "b", title: "13. januar 2031: Speeddating 25-35 år", offers: [{ in_stock: false }, { in_stock: false }] }),
        product({ handle: "c", title: "16. januar 2031: Pool 27-42 år", text: "<p><strong>Om eventet</strong></p><p>Til Pool eventet kan du møde op til 50 andre singler.</p>", offers: [{ price: 165 }, { price: 140 }] }),
      ]),
    );
    expect(out.events.map((e: any) => [e.id, e.soldOut, e.priceDKK, e.time])).toEqual([
      ["a", false, 265, "18:50"],
      ["b", true, 265, "18:50"],
      ["c", false, 140, null],
    ]);
    expect(out.events[2].description).toBe("Til Pool eventet kan du møde op til 50 andre singler.");
  });

  test("only the period's days, soonest first; cancelled ones only with --include-cancelled", async () => {
    const products = [
      product({ handle: "late", title: "20. januar 2031: Speeddating 30-40 år" }),
      product({ handle: "early", title: "5. januar 2031: Speeddating 30-40 år" }),
      product({ handle: "feb", title: "5. februar 2031: Speeddating 30-40 år" }),
      product({ handle: "off", title: "7. januar 2031: Speeddating 30-40 år (AFLYST)" }),
    ];
    expect((await run(shop(products))).out.events.map((e: any) => e.id)).toEqual(["early", "late"]);
    expect((await run(shop(products), { ...JANUARY, includeCancelled: true })).out.events.map((e: any) => [e.id, e.cancelled])).toEqual([
      ["early", false],
      ["off", true],
      ["late", false],
    ]);
  });

  test("complete is false when a title has no day, the collection is full, the period takes in today, or --limit cuts", async () => {
    expect((await run(shop([product(), product({ handle: "x", title: "Gavekort" })]))).out).toMatchObject({ complete: false, unreadable: 1 });
    expect((await run(shop(Array.from({ length: 50 }, (_, i) => product({ handle: `p${i}` }))))).out.complete).toBe(false);
    const now = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    expect((await run(shop([product()]), { from: now })).out.complete).toBe(false);
    const two = [product({ handle: "a" }), product({ handle: "b", title: "13. januar 2031: Speeddating 25-35 år" })];
    expect((await run(shop(two), { ...JANUARY, limit: 1 })).out).toMatchObject({ total: 2, complete: false, events: [{ id: "a" }] });
  });

  test("--city: Copenhagen's collection unless asked, each row's area; a city the shop has none for is refused", async () => {
    const { out, calls } = await run(shop([product()]), { ...JANUARY, city: "kbh" });
    expect(new URL(calls[0]!.url).pathname).toBe("/collections/events-kobenhavn.oembed");
    expect(out.events.map((e: any) => e.area)).toEqual(["kbh"]);
    expect((eventList.args as any).safeParse({ city: "svendborg" }).success).toBe(false);
  });

  test("an empty collection between seasons is complete with no events", async () => {
    expect((await run(shop([]))).out).toMatchObject({ total: 0, complete: true, events: [] });
  });
});

describe("helpers", () => {
  test("titleParts: the title's day; its year unless that day is more than a month past, then the next such day", () => {
    expect(titleParts("9. januar 2027: Speeddating 30-40 år", "2026-12-18")).toEqual({ date: "2027-01-09", name: "Speeddating 30-40 år" });
    // the shop wrote last year's in a title
    expect(titleParts("27. marts 2026: Matchbox 27-42 år", "2026-12-18")).toEqual({ date: "2027-03-27", name: "Matchbox 27-42 år" });
    // just past stays this year
    expect(titleParts("10. december 2026: Speeddating 25-35 år", "2026-12-18")?.date).toBe("2026-12-10");
    expect(titleParts("12. januar 2031: x", "2026-12-18")?.date).toBe("2031-01-12");
    expect(titleParts("31. februar 2027: x", "2026-12-18")).toBeNull();
    expect(titleParts("Gavekort", "2026-12-18")).toBeNull();
  });

  test("doorsOf: the doors' time with or without the period after it", () => {
    expect(doorsOf(linesOf("<p><strong>12:50.</strong> Dørene åbner.</p>"))).toBe("12:50");
    expect(doorsOf(linesOf("<p>14:50 Dørene åbner. Du bliver budt velkommen</p>"))).toBe("14:50");
    expect(doorsOf(linesOf("<p>19:10. Speeddatingen går i gang!</p>"))).toBeNull();
  });
});
