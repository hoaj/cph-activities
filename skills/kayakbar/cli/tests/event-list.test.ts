import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { plain, priceOf, startOf, statusOf, ticketOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=UTF-8" } });
const run = async (body: unknown, args: Record<string, unknown>) => {
  const f = fakeFetch(() => json(body));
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

type E = { id?: number; title?: string; content?: string; start?: string; price?: string };
// An event in the bar's WordPress list, as captured.
const event = (e: E = {}) => ({
  id: e.id ?? 70001,
  link: "https://kayakbar.dk/event/planted-koncert/",
  title: { rendered: e.title ?? "Koncert &#8211; Planted &amp; Band" },
  content: {
    rendered:
      e.content ??
      '<p><strong><em>Dørene åbner kl. 19.00</em></strong>&nbsp; &nbsp;<strong><em>Pris: 100,- (80,- for studerende)</em></strong></p>\n<h3>Planted spiller</h3>\n<p>Køb billet <a href="https://billetto.example/e/planted?bref=a&#038;b=c">her</a></p>\n',
    protected: false,
  },
  acf: { dato_og_tid: e.start ?? "2030-12-22 20:00:00", price: e.price ?? "100", billede: 4749 },
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an event into a row with one request for the list", async () => {
    const { out, calls } = await run([event()], PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://kayakbar.dk/wp-json/wp/v2/events?per_page=100&_fields=id%2Clink%2Ctitle%2Ccontent%2Cacf"]]);
    expect(calls[0]!.headers["user-agent"]).toBe("cph-activities (+https://github.com/hoaj/cph-activities)");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "70001-2030-12-22-2000",
        title: "Koncert – Planted & Band",
        date: "2030-12-22",
        time: "20:00",
        endTime: null,
        venue: "Kayak Bar",
        address: "Børskaj 12, 1221 København K",
        area: "cph",
        priceDKK: 100,
        free: false,
        priceText: "100,- (80,- for studerende)",
        soldOut: null,
        cancelled: false,
        url: "https://kayakbar.dk/event/planted-koncert/",
        ticketUrl: "https://billetto.example/e/planted?bref=a&b=c",
        description: "Dørene åbner kl. 19.00 Pris: 100,- (80,- for studerende) Planted spiller Køb billet her",
      },
    ]);
  });

  test("two starts are rows of their own, soonest first, only the period's", async () => {
    const body = [event({ id: 2, start: "2030-12-22 21:30:00" }), event(), event({ id: 3, start: "2030-12-23 12:00:00" }), event({ id: 4, start: "2031-01-03 20:00:00" })];
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["70001-2030-12-22-2000", "2-2030-12-22-2130", "3-2030-12-23-1200"]);
  });

  test("an evening with no price says nothing about it; a sold-out one; a cancelled one only with --include-cancelled", async () => {
    const body = [event({ id: 1, title: "DJ NIGHT", content: "", price: "" }), event({ id: 2, title: "UDSOLGT: Musik Bingo" }), event({ id: 3, title: "DJ NIGHT &#8211; AFLYST", start: "2030-12-23 20:00:00" })];
    const { out } = await run(body, PERIOD);
    expect(out.events).toHaveLength(2);
    expect(out.events[0]).toMatchObject({ title: "DJ NIGHT", priceDKK: null, free: null, priceText: null, ticketUrl: null, description: null });
    expect(out.events[1]).toMatchObject({ title: "Musik Bingo", soldOut: true });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[2]).toMatchObject({ title: "DJ NIGHT", cancelled: true });
  });

  test("an evening only for members is left out", async () => {
    const body = [event({ id: 1, title: "Medlemsaften" }), event({ id: 2, content: "<p>Kun for medlemmer af klubben</p>" }), event({ id: 3, content: "<p>Rabat for medlemmer af klubben</p>" })];
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.id)).toEqual(["3-2030-12-22-2000"]);
  });

  test("--query searches the title and the text", async () => {
    const body = [event({ id: 1, title: "A", content: "<p>Brætspil hver onsdag</p>" }), event({ id: 2, title: "B", content: "" })];
    expect((await run(body, { ...PERIOD, query: "BRÆTSPIL Onsdag" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: an event of the period that cannot be read, a full page, the limit, and a period with today in it", async () => {
    expect((await run([event(), event({ id: 2, title: "" })], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([event(), event({ id: 2, start: "Snart" })], PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run([event(), event({ id: 2, title: "", start: "2031-01-03 20:00:00" })], PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    const full = Array.from({ length: 100 }, (_, i) => event({ id: i + 1, start: "2031-02-01 20:00:00" }));
    expect((await run([...full.slice(1), event()], PERIOD)).out).toMatchObject({ total: 1, complete: false });
    expect((await run([event(), event({ id: 2 })], { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run([event()], { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty list is an empty list; one that is another answer, or none of which can be read, is Drift", async () => {
    expect((await run([], PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ events: [] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run([event({ start: "22.12.2030" })], PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run([], { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: the field in kroner, the text's line, and free only when it says so with no condition", () => {
    expect(priceOf("150", "<em>Pris: 150,-</em>")).toEqual({ priceDKK: 150, free: false, priceText: "150,-" });
    expect(priceOf("60", "<p>Get your tickets</p>")).toEqual({ priceDKK: 60, free: false, priceText: "60 kr." });
    expect(priceOf("", "<em>Pris: 1.250 kr.</em>")).toMatchObject({ priceDKK: 1250, free: false });
    expect(priceOf("", "<em>Pris: Gratis</em>")).toEqual({ priceDKK: 0, free: true, priceText: "Gratis" });
    expect(priceOf("", "<em>Pris: Gratis for studerende</em>")).toEqual({ priceDKK: null, free: null, priceText: "Gratis for studerende" });
    expect(priceOf("", "")).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("starts, ticket links, text and status words", () => {
    expect(startOf("2030-12-22 20:00:00")).toEqual({ date: "2030-12-22", time: "20:00" });
    expect(startOf("2030-02-30 20:00:00")).toEqual({ date: null, time: null });
    expect(startOf("2030-12-22")).toEqual({ date: "2030-12-22", time: null });
    expect(ticketOf('<p>Se <a href="https://youtube.example/x">video</a></p><p>BOOK DIN MAD <a href="https://shop.example/booking">HER</a></p>')).toBe(null);
    expect(ticketOf('<p>Get your tickets <a href="https://billetto.example/e/1">HERE</a></p>')).toBe("https://billetto.example/e/1");
    expect(plain(" J&amp;K&#8217;s<br />\n koncert &ukendt; ")).toBe("J&K’s koncert &ukendt;");
    expect(plain("<p>&nbsp;</p>")).toBe(null);
    expect(statusOf("UDSOLGT Koncert")).toEqual({ title: "Koncert", soldOut: true, cancelled: false });
    expect(statusOf("DJ NIGHT (aflyst pga. sygdom)")).toEqual({ title: "DJ NIGHT", soldOut: null, cancelled: true });
  });
});
