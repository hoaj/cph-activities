import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dateOf, hoursOf, plain, priceOf, statusOf } from "../src/lib/events";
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

type E = { id?: number; title?: string; description?: string | null; date?: string; end?: string; hours?: string; ticket?: string; price?: string; place?: object };
// A showing in the feed, as captured.
const event = (e: E = {}) => ({
  id: e.id ?? 70001,
  title: e.title ?? "Planted omvisning",
  description: e.description === undefined ? "Ved A &amp; B" : e.description,
  url: "https://www.smk.dk/event/planted-omvisning/",
  location: e.place ?? { name: "Statens Museum for Kunst", address1: "Sølvgade 48-50", zip: "1307", city: "København K" },
  audience: "",
  images: [],
  schedule: { startDate: e.date ?? "22.12.2030", endDate: e.end ?? e.date ?? "22.12.2030", timeOfDay: e.hours ?? "15:30-15:45", ...(e.ticket ? { ticketUrl: e.ticket } : {}) },
  priceText: e.price ?? "Gratis med entrébillet eller SMK Årskort",
  tags: ["Kunst og Kultur"],
  languages: "dk",
});
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a showing into a row with one request for the feed", async () => {
    const { out, calls } = await run([event()], PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://www.smk.dk/wp-json/smk/v1/calendar_brugbyen"]]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "70001-2030-12-22-1530",
        title: "Planted omvisning",
        date: "2030-12-22",
        time: "15:30",
        endTime: "15:45",
        venue: "Statens Museum for Kunst",
        address: "Sølvgade 48-50, 1307 København K",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: "Gratis med entrébillet eller SMK Årskort",
        soldOut: null,
        cancelled: false,
        url: "https://www.smk.dk/event/planted-omvisning/",
        ticketUrl: null,
        description: "Ved A & B",
      },
    ]);
  });

  test("the showings of one event are rows of their own, soonest first, only the period's", async () => {
    const { out } = await run([event({ hours: "16:30-16:45" }), event(), event({ date: "23.12.2030" }), event({ date: "03.01.2031" })], PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["70001-2030-12-22-1530", "70001-2030-12-22-1630", "70001-2030-12-23-1530"]);
  });

  test("two showings a day whose hours cannot be read are still two", async () => {
    const { out } = await run([event({ hours: "Formiddag" }), event({ hours: "Aften" })], PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time])).toEqual([["70001-2030-12-22-formiddag", null], ["70001-2030-12-22-aften", null]]);
  });

  test("a sold-out tour with its own ticket; a cancelled one only with --include-cancelled", async () => {
    const body = [event({ title: "UDSOLGT: Rolig omvisning", price: "75 kr. plus entré eller SMK Årskort", ticket: "https://shop.example/1" }), event({ id: 2, title: "SMK Fridays &#8211; AFLYST", hours: "16:00-22:00" })];
    const { out } = await run(body, PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Rolig omvisning", soldOut: true, priceDKK: 75, free: false, ticketUrl: "https://shop.example/1" });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ title: "SMK Fridays", cancelled: true });
  });

  test("another place than the museum keeps its own name and address", async () => {
    const { out } = await run([event({ place: { name: "Planted Park", address1: "", zip: "", city: "" } })], PERIOD);
    expect(out.events[0]).toMatchObject({ venue: "Planted Park", address: null });
  });

  test("--query searches the title and the line", async () => {
    const body = [event({ id: 1, title: "A", description: "Snefnug på værkstedet" }), event({ id: 2, title: "B", description: null })];
    expect((await run(body, { ...PERIOD, query: "VÆRKSTEDET snefnug" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: a showing of the period that cannot be read, the limit, and a period with today in it", async () => {
    expect((await run([event(), event({ id: 2, title: "" })], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([event(), event({ id: 2, date: "Snart" })], PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one over several days, whose days the feed does not say, counts when it touches the period
    expect((await run([event(), event({ id: 2, date: "30.11.2030", end: "02.12.2030" })], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([event(), event({ id: 2, title: "", date: "03.01.2031" })], PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run([event(), event({ id: 2 })], { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run([event()], { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty feed is an empty list; one that is another answer, or none of which can be read, is Drift", async () => {
    expect((await run([], PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ events: [] }, PERIOD))).kind).toBe("drift");
    expect((await failure(run([event({ date: "2030-12-22" })], PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run([], { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: the event's own, and free only for what is open to all", () => {
    expect(priceOf("Gratis og åbent for alle")).toEqual({ priceDKK: 0, free: true, priceText: "Gratis og åbent for alle" });
    expect(priceOf("Gratis med entrébillet / årskort")).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf("75 kr. + entrébillet / årskort")).toMatchObject({ priceDKK: 75, free: false });
    for (const text of ["Gratis for børn under 18", "Gratis adgang for medlemmer", "Gratis for alle under 18"]) expect(priceOf(text)).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf("Gratis for alle under 18, 75 kroner for voksne")).toMatchObject({ priceDKK: 75, free: false });
    expect(priceOf("75/50 kr.")).toEqual({ priceDKK: null, free: null, priceText: "75/50 kr." });
    expect(priceOf("1.250 kr.")).toMatchObject({ priceDKK: 1250, free: false });
    expect(priceOf("")).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("dates, hours, text and status words", () => {
    expect([dateOf("3.1.2031"), dateOf("30.02.2030"), dateOf(null)]).toEqual(["2031-01-03", null, null]);
    expect(hoursOf("10:00-16:00")).toEqual({ time: "10:00", endTime: "16:00" });
    expect(hoursOf("kl. 10-12")).toEqual({ time: "10:00", endTime: "12:00" });
    expect(hoursOf("10.00")).toEqual({ time: "10:00", endTime: null });
    expect(hoursOf("Hele dagen")).toEqual({ time: null, endTime: null });
    expect(plain(" J&amp;K&#8217;s\n værk &ukendt; ")).toBe("J&K’s værk &ukendt;");
    expect(plain(" ")).toBe(null);
    expect(statusOf("UDSOLGT Rolig omvisning")).toEqual({ title: "Rolig omvisning", soldOut: true, cancelled: false });
    expect(statusOf("Rolig omvisning AFLYST")).toEqual({ title: "Rolig omvisning", soldOut: null, cancelled: true });
    expect(statusOf("Rolig omvisning (aflyst pga. sygdom)")).toEqual({ title: "Rolig omvisning", soldOut: null, cancelled: true });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
  });
});
