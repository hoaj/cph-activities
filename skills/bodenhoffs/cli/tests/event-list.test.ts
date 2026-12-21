import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { placeOf, startOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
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

type E = Partial<Record<"titel" | "sted" | "start" | "slut" | "enhed" | "status" | "maerkat" | "link", string>> & { id?: number; pris?: number | null; ledige?: number | null };
// An event in the calendar's inline JSON, as captured.
const event = (e: E = {}) => ({
  id: e.id ?? 9001,
  vare: 3500001,
  titel: e.titel ?? "Planted løb",
  sted: e.sted ?? "Torvegade 50, 1400 København",
  start: e.start ?? "2030-12-22T10:00",
  slut: e.slut ?? "2030-12-22T11:30",
  pris: e.pris === undefined ? 50 : e.pris,
  enhed: e.enhed ?? "person",
  ledige: e.ledige === undefined ? 20 : e.ledige,
  status: e.status ?? "open",
  venteliste: false,
  foto: 1,
  spor: [1],
  maerkat: e.maerkat ?? "Løb og træning",
  faa: false,
  afbud: "Ingen refusion ved afbud",
  farve: "",
  link: e.link ?? "",
  partner: "",
});
// A carousel card, whose back holds the event's text.
const card = (id: number, lines: string[]) =>
  `<article class="v2-ev-card" data-event-id="${id}"><div class="v2-ev-card-inner"><div class="v2-ev-card-front"><h3 class="v2-ev-card-name">X</h3></div>` +
  `<div class="v2-ev-card-back" aria-hidden="true"><div class="v2-ev-card-text">${lines.map((l) => `<p>${l}</p>`).join("")}</div></div></div></article>`;
const page = (events: object[], cards: string[] = []) =>
  `<!doctype html><html><body><main id="main-content"><section><div class="v2-ev-track">${cards.join("")}</div></section>` +
  `<section><script type="application/json" data-ev-data>${JSON.stringify({ spor: [], events })}</script></section></main></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an event into a row with one load of the events page, as a client that says what it is", async () => {
    const { out, calls } = await run(page([event()], [card(9001, ["Vi løber 5 km.", "Ingen refusion ved afbud."])]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://www.bodenhoffs.dk/events"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "9001",
        title: "Planted løb",
        category: "Løb og træning",
        date: "2030-12-22",
        time: "10:00",
        endTime: "11:30",
        venue: "Bodenhoff Christianshavn",
        address: "Torvegade 50, 1400 København K",
        area: "cph",
        priceDKK: 50,
        free: false,
        priceText: "50 kr / person",
        soldOut: null,
        cancelled: false,
        url: "https://www.bodenhoffs.dk/events",
        ticketUrl: "https://www.bodenhoffs.dk/shop-nu/events",
        description: "Vi løber 5 km.\nIngen refusion ved afbud.",
      },
    ]);
  });

  test("two dates of one product and two times on one day are rows of their own, soonest first", async () => {
    const body = page([
      event({ id: 3, titel: "Lagkagekursus", start: "2030-12-22T15:00", slut: "2030-12-22T17:30" }),
      event({ id: 2, titel: "Lagkagekursus", start: "2030-12-22T13:00", slut: "2030-12-22T14:30" }),
      event({ id: 1, titel: "Saunagus", start: "2030-12-08T09:30", slut: "2030-12-08T10:30" }),
    ]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.id, e.date, e.time, e.endTime])).toEqual([
      ["1", "2030-12-08", "09:30", "10:30"],
      ["2", "2030-12-22", "13:00", "14:30"],
      ["3", "2030-12-22", "15:00", "17:30"],
    ]);
  });

  test("the sauna, a course elsewhere, a free run, a price with no unit and another site's ticket page", async () => {
    const one = async (e: E) => (await run(page([event(e)]), PERIOD)).out.events[0];
    expect(await one({ sted: "SaunaYard, Otto Busses Vej 7X, København SV" })).toMatchObject({ venue: "SaunaYard", address: "Otto Busses Vej 7X, 2450 København SV" });
    expect(await one({ sted: "Champagnekælderen Nørre Søgade 21 1370 København" })).toMatchObject({ venue: "Champagnekælderen", address: "Nørre Søgade 21, 1370 København K" });
    expect(await one({ sted: "Planted Hus, Planted Allé 3, 2100 København Ø" })).toMatchObject({ venue: "Planted Hus", address: "Planted Allé 3, 2100 København Ø" });
    expect(await one({ pris: 0, enhed: "" })).toMatchObject({ priceDKK: 0, free: true, priceText: "Gratis" });
    expect(await one({ pris: null })).toMatchObject({ priceDKK: null, free: null, priceText: null });
    expect(await one({ pris: 199, enhed: "", link: "https://planted.example/ticket/1" })).toMatchObject({ priceText: "199 kr", ticketUrl: "https://planted.example/ticket/1" });
  });

  test("an event the calendar gives no place takes it from its card, and one with neither is left out and counted", async () => {
    const body = page([event({ id: 1, sted: "" }), event({ id: 2, sted: "" })], [card(1, ["Praktisk info:", "Start: Bodenhoff, Finsensvej 54, Frederiksberg", "Mål: Bodenhoff, Skolegade 19A, Valby"])]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.venue, e.address])).toEqual([["1", "Bodenhoff", "Finsensvej 54, 2000 Frederiksberg"]]);
    expect(out).toMatchObject({ unreadable: 1, complete: false });
  });

  test("a place with no postcode and no town that tells is counted as unreadable; a town at the end needs no comma", async () => {
    const { out } = await run(page([event({ id: 1, sted: "Planted Vej 1 København Ø" }), event({ id: 2, sted: "Planted Vej 2" })]), PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["1"]);
    expect(out).toMatchObject({ unreadable: 1, complete: false });
  });

  test("no time when the card's own time is another than the calendar's; one of several, or no minutes, is no dispute", async () => {
    const times = async (line: string) => (await run(page([event()], [card(9001, [line])]), PERIOD)).out.events.map((e: any) => [e.time, e.endTime])[0];
    expect(await times("Tidspunkt: Kl. 15.00 til 16.00")).toEqual([null, null]);
    expect(await times("Tidspunkt: Kl. 10 til 11.30")).toEqual(["10:00", "11:30"]);
    expect(await times("Tid: Kl. 8.00-9.00 eller 10.00-11.30")).toEqual(["10:00", "11:30"]);
    expect(await times("Tid: Udvalgte søndage")).toEqual(["10:00", "11:30"]);
  });

  test("only Københavns and Frederiksberg Kommune: places outside are left out", async () => {
    const body = page([
      event({ id: 1, sted: "Planted Bad, Strandvejen 1, 2900 Hellerup" }),
      event({ id: 2, sted: "Kastrupvej 1, 2770 Kastrup" }),
      event({ id: 3, sted: "Planted Vej 1, Valby" }),
      event({ id: 4, sted: "Planted Vej 2, Lyngby" }),
      event({ id: 5, sted: "Planted Vej 3, 2300 København S" }),
    ]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.id)).toEqual(["3", "5"]);
  });

  test("an event only for members is left out; a club anyone can book a date of is not", async () => {
    const body = page(
      [event({ id: 1, titel: "Medlemsevent: Planted" }), event({ id: 2, titel: "Planted gus" }), event({ id: 3, titel: "Strikkeklub i Valby" }), event({ id: 4 }), event({ id: 5 })],
      [card(2, ["Kun for medlemmer af løbeklubben."]), card(3, ["Som medlem af Krummeklubben får du rabat."]), card(4, ["Ikke kun for medlemmer."]), card(5, ["Kræver abonnement."])],
    );
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.id)).toEqual(["3", "4"]);
  });

  test("sold out by its status, its places or its title; cancelled ones come only with --include-cancelled", async () => {
    const body = page([
      event({ id: 1, status: "soldout", ledige: 0 }),
      event({ id: 2, ledige: 0 }),
      event({ id: 3, titel: "Saunagus – UDSOLGT" }),
      event({ id: 4, titel: "AFLYST: Saunagus" }),
      event({ id: 5, status: "cancelled" }),
      event({ id: 6, ledige: null }),
    ]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.id, e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["1", "Planted løb", true, false], ["2", "Planted løb", true, false], ["3", "Saunagus", true, false], ["6", "Planted løb", null, false]]);
    expect((await rows({ includeCancelled: true })).filter((r: any) => r[3])).toEqual([["4", "Saunagus", null, true], ["5", "Planted løb", null, true]]);
  });

  test("only the period's, and --query searches the title, the category and the text", async () => {
    const body = page([event({ id: 1, titel: "Gus", maerkat: "Saunagus" }), event({ id: 2, titel: "Run" }), event({ id: 3, start: "2031-01-02T10:00" })], [card(2, ["Kransekage bagefter"])]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.id)).toEqual(["1", "2"]);
    expect((await run(body, { ...PERIOD, query: "saunagus" })).out.events.map((e: any) => e.id)).toEqual(["1"]);
    expect((await run(body, { ...PERIOD, query: "KRANSEKAGE run" })).out.events.map((e: any) => e.id)).toEqual(["2"]);
  });

  test("not complete: an unreadable entry of the period, the limit, and a period with today in it", async () => {
    expect((await run(page([event(), event({ id: 2, titel: "" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([event(), event({ id: 2, titel: "", start: "2031-01-02T10:00" })]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([event(), event({ id: 2, start: "Snart" })]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([event(), event({ id: 2 })]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([event()]), { to: "2099-12-31" })).out).toMatchObject({ complete: false });
  });

  test("an empty calendar is an empty list; one that is gone, of another shape, or none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><main id=\"main-content\"><p>New design</p></main></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ ...event(), id: "nine" }]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([event({ start: "" }), event({ id: 2, titel: "" })]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ from: "22-12-2030" }).success).toBe(false);
    const f = fakeFetch(() => html(page([])));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const e = await failure(eventList.run((eventList.args as any).parse({ from: "2030-12-02", to: "2030-12-01" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} }) as Promise<unknown>);
    expect([e.kind, f.calls.length]).toEqual(["input", 0]);
  });
});

test("helpers", () => {
  expect(startOf("2030-12-22T09:30")).toEqual({ date: "2030-12-22", time: "09:30" });
  expect(startOf("2030-12-22")).toEqual({ date: "2030-12-22", time: null });
  expect([startOf("2030-02-30T10:00"), startOf(null), startOf("")]).toEqual([null, null, null]);
  expect(statusOf("Strikkeklub (UDSOLGT)")).toEqual({ title: "Strikkeklub", soldOut: true, cancelled: false });
  expect(statusOf("AFLYST Saunagus")).toEqual({ title: "Saunagus", soldOut: null, cancelled: true });
  expect(statusOf("Saunagus – næsten udsolgt")).toEqual({ title: "Saunagus – næsten udsolgt", soldOut: null, cancelled: false });
  expect(placeOf("")).toBeNull();
  expect(placeOf("Skolegade 19A, Valby")).toEqual({ venue: "Bodenhoff Valby", address: "Skolegade 19A, 2500 Valby", inside: true });
  expect(placeOf("Planted Vej 9, 2000 Frederiksberg")).toMatchObject({ venue: "Bodenhoff", inside: true });
});
