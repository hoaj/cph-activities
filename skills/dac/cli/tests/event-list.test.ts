import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { calendarIn } from "../src/lib/calendar";
import { addDays, forMembers, localOf, placeOf, priceOf, slugOf, statusOf, textOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
const TODAY = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

type Occ = [start: string, end?: string, freeCapacity?: number | null];
type E = { id?: number; title?: string; type?: string; slug?: string; date?: string; at?: Occ[]; freeCapacity?: number | null; ticket?: string | null; parent?: string };
const item = (e: E) => ({
  id: Math.floor(Math.random() * 1e6),
  parent: e.parent ?? { id: e.id ?? 901, title: e.title ?? "Planted Talk", isVeevart: true, eventType: 3, veevart: { veevartId: "x", ticketLink: e.ticket ?? null }, eventTypeTitle: e.type ?? "AfterDAC" },
  freeCapacity: e.freeCapacity ?? null,
  url: `/begivenheder/${e.slug ?? "planted-talk"}?date=${e.date ?? "2030-12-20"}`,
  date: e.date ?? "2030-12-20",
  occurrences: (e.at ?? [["18:00", "19:30"]]).map(([s, end, freeCapacity]) => ({
    startAt: `${e.date ?? "2030-12-20"}T${s}:00.000Z`, endAt: end ? `${e.date ?? "2030-12-20"}T${end}:00.000Z` : null, freeCapacity: freeCapacity ?? null,
  })),
});
// The page as Next.js sends it: a row of data cut in two scripts, among rows that are not the calendar.
const calendarPage = (days: [string, E[]][], nextStartDate?: string) => {
  const props = { events: days.map(([date, es]) => ({ date, openingHour: { isOpen: true }, items: es.map((e) => item({ date, ...e })) })), ...(nextStartDate ? { nextStartDate } : {}), exhibitions: [] };
  const text = `43:"Name"\n42:["$","$L44",null,${JSON.stringify(props)}]\n45:["$","footer",null,{}]\n`;
  const push = (s: string) => `<script>self.__next_f.push(${JSON.stringify([1, s]).replace(/</g, "\\u003c")})</script>`;
  return `<!doctype html><html><body><main id="main-content"><h1>Kalender</h1></main><script>(self.__next_f=self.__next_f||[]).push([0])</script>${push(text.slice(0, 150))}${push(text.slice(150))}</body></html>`;
};
// An event's page: the box with the facts between the first line and the text.
const eventPage = (o: { facts?: string; text?: string[] } = {}) => `<!doctype html><html><body><h1>Planted Talk</h1><main><section><p>A planted first line.</p></section>
  <div class="comp-grid-aside x"><div><h4>Tidspunkt</h4><time dateTime="2030-12-20T18:00:00.000Z">fre. 20. dec. 2030</time><div><time>19.00</time><span> - </span><time>20.30</time></div>${o.facts ?? ""}</div></div>
  <div class="block-content">${(o.text ?? ["More of the text."]).map((l) => `<p>${l}</p>`).join("")}</div>
  <h3>Andre datoer</h3><ul><li><a href="/x">lør. 21. dec. 2030</a></li></ul></main></body></html>`;
const prices = (...p: [string, string][]) => `<div><h4>Pris</h4><ul>${p.map(([l, a]) => `<li><h6>${l}</h6><p>${a}</p></li>`).join("")}</ul></div><a href="https://tickets.example/x">Book billet</a>`;

const TICKET = "https://tickets.example/planted-talk";
/** Answers ?date= with that day of `days`, and each event's page with `pages[slug]` (default: a page with a price). */
const run = async (days: Record<string, E[]>, args: Record<string, unknown>, pages: Record<string, string | number> = {}, front?: string) => {
  const f = fakeFetch((req) => {
    const url = new URL(req.url);
    const slug = slugOf(url.pathname);
    if (slug) {
      const page = pages[slug] ?? eventPage({ facts: prices(["Voksen", "DKK 135,-"]) });
      return typeof page === "number" ? html("<!doctype html><html></html>", page) : html(page);
    }
    const date = url.searchParams.get("date");
    return html(date ? calendarPage([[date, days[date] ?? []]]) : (front ?? calendarPage(Object.entries(days))));
  });
  const c = new Client(site, { ...makeDeps(f.fetch, home.dir).deps, retryDelays: [] }, { confirm: false });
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
const D = "2030-12-20";
const DAY = { from: D };

describe("event list", () => {
  test("reads a day's event into a row: the day's page, then the event's, saying what it is", async () => {
    const { out, calls } = await run({ [D]: [{ ticket: TICKET, freeCapacity: 12 }] }, DAY);
    expect(calls.map((c) => c.url)).toEqual([`https://dac.dk/kalender?date=${D}`, `https://dac.dk/begivenheder/planted-talk?date=${D}`]);
    expect(calls.every((c) => c.headers["user-agent"]!.startsWith("cph-activities "))).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        // the site's own ids of a showing change every night
        id: `901-${D}-1900`,
        title: "Planted Talk",
        category: "AfterDAC",
        date: D,
        time: "19:00",
        endTime: "20:30",
        venue: "Dansk Arkitektur Center",
        address: "Bryghuspladsen 10, 1473 København K",
        area: "cph",
        priceDKK: 135,
        free: false,
        priceText: "Voksen DKK 135,-",
        soldOut: null,
        cancelled: false,
        url: `https://dac.dk/begivenheder/planted-talk?date=${D}`,
        ticketUrl: TICKET,
        description: "A planted first line.\nMore of the text.",
      },
    ]);
  });

  test("a period that starts within a week takes its first days from one page, the later ones from one each, and an event's page once", async () => {
    const [d1, d2, d7] = [addDays(TODAY, 1), addDays(TODAY, 2), addDays(TODAY, 7)] as const;
    const front = calendarPage(
      [
        [TODAY, []],
        [d1, [{}]],
        // named again, the event is a reference to where the page wrote it first
        [d2, [{ parent: "$42:props:events:1:items:0:parent" }]],
        ...[3, 4, 5, 6].map((n): [string, E[]] => [addDays(TODAY, n), []]),
      ],
      d7,
    );
    const { out, calls } = await run({ [d7]: [{}] }, { from: d1, to: d7 }, {}, front);
    expect(calls.map((c) => c.url)).toEqual(["https://dac.dk/kalender", `https://dac.dk/kalender?date=${d7}`, `https://dac.dk/begivenheder/planted-talk?date=${d1}`]);
    expect(out.events.map((e: any) => [e.date, e.title])).toEqual([[d1, "Planted Talk"], [d2, "Planted Talk"], [d7, "Planted Talk"]]);
    expect(out.complete).toBe(true);
  });

  test("two showings on a day are two rows; more than three are one, at the first", async () => {
    const two = (await run({ [D]: [{ at: [["12:00", "12:45", 0], ["10:00", "10:45", 5]] }] }, DAY)).out.events;
    expect(two.map((e: any) => [e.id, e.time, e.endTime, e.soldOut])).toEqual([[`901-${D}-1100`, "11:00", "11:45", null], [`901-${D}-1300`, "13:00", "13:45", true]]);
    const four = (await run({ [D]: [{ at: [["10:00"], ["11:00"], ["12:00"], ["13:00"]] }] }, DAY)).out.events;
    expect(four.map((e: any) => [e.id, e.time, e.description.split("\n")[0]])).toEqual([[`901-${D}`, "11:00", "Starter kl. 11:00, 12:00, 13:00, 14:00"]]);
  });

  test("sold out by its places or its title; cancelled ones come only with --include-cancelled", async () => {
    const days = { [D]: [{ id: 1, title: "A", freeCapacity: 0 }, { id: 2, title: "UDSOLGT: B" }, { id: 3, title: "C – AFLYST" }] };
    const rows = async (a: object) => (await run(days, { ...DAY, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A", true, false], ["B", true, false]]);
    expect(await rows({ includeCancelled: true })).toContainEqual(["C", null, true]);
  });

  test("the price is asked of a day that is not sold out", async () => {
    const [a, b] = [D, "2030-12-21"];
    const { calls } = await run({ [a]: [{ freeCapacity: 0 }], [b]: [{ freeCapacity: 9 }] }, { from: a, to: b });
    expect(calls.at(-1)!.url).toBe(`https://dac.dk/begivenheder/planted-talk?date=${b}`);
  });

  test("what is for members only, an entry ticket with dinner, and a tour outside the city are left out", async () => {
    const out = (await run(
      {
        [D]: [
          { id: 1, title: "Nytårskur – eksklusivt for klubmedlemmer", slug: "a" },
          { id: 2, title: "Planted Evening", slug: "b" },
          { id: 3, title: "Entré og aftensmad", type: "Udstilling og Café", slug: "c" },
          { id: 4, title: "Tur til Køge", slug: "d" },
          { id: 5, title: "For alle", slug: "e" },
          { id: 6, title: "Planted Members", slug: "f" },
          { id: 7, title: "Også for andre", slug: "g" },
        ],
      },
      DAY,
      {
        f: eventPage({ facts: prices(["Medlem", "DKK 50,-"]) }),
        g: eventPage({ facts: prices(["Medlem", "DKK 50,-"], ["Ikke-medlem", "DKK 100,-"]) }),
        b: eventPage({ facts: "<p>Kun for medlemmer</p>" }), d: eventPage({ text: ["Mødested: Køge Station, Plantedvej 1, 4600 Køge"] }),
      },
    )).out;
    expect(out.events.map((e: any) => e.title)).toEqual(["For alle", "Også for andre"]);
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
  });

  test("--query searches the title, the category and the text", async () => {
    const days = { [D]: [{ id: 1, title: "One", type: "MorgenDAC" }, { id: 2, title: "Two" }] };
    expect((await run(days, { ...DAY, query: "morgendac planted" })).out.events.map((e: any) => e.title)).toEqual(["One"]);
  });

  test("not complete: today, the limit, a day the page did not answer, an event or a start that cannot be read", async () => {
    expect((await run({ [TODAY]: [] }, {})).out).toMatchObject({ total: 0, complete: false });
    expect((await run({ [D]: [{ id: 1 }, { id: 2 }] }, { ...DAY, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run({ [D]: [{}, { parent: "$42:props:events:9:items:0:parent" }] }, DAY)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run({ [D]: [{ id: 1 }, { id: 2, at: [["snart"]] }] }, DAY)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run({ [D]: [{ id: 1 }, { id: 2, slug: "gone" }] }, DAY, { gone: 404 })).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    const other = await run({}, { from: TODAY, to: addDays(TODAY, 1) }, {}, calendarPage([[TODAY, []]]));
    expect(other.out.unreadable).toBe(0); // the day the first page lacks is asked for by itself
  });

  test("a period longer than the pages it may ask for is cut, and says so", async () => {
    const { out, calls } = await run({}, { from: "2030-01-01", to: "2030-12-31" });
    expect(calls.length).toBe(40);
    expect(out.complete).toBe(false);
  });

  test("an empty day is an empty list; a page without the calendar, or with another shape, is Drift", async () => {
    expect((await run({}, DAY)).out).toMatchObject({ events: [], complete: true });
    const drift = async (front: string) => (await failure(run({}, { from: TODAY, to: addDays(TODAY, 1) }, {}, front))).kind;
    expect(await drift("<!doctype html><html><body><main>New design</main></body></html>")).toBe("drift");
    expect(await drift(calendarPage([[TODAY, [{}]]]).replaceAll("occurrences", "showings"))).toBe("drift");
    // and so is an event page's new layout, when it is that of every event
    expect((await failure(run({ [D]: [{}] }, DAY, { "planted-talk": "<!doctype html><html><body><main>New</main></body></html>" }))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run({}, { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

const page = (lines: string[], facts: string[] = [], prices: [string | null, string | null][] = []) => ({ facts, lines, prices: prices.map(([label, amount]) => ({ label, amount })) });

test("the price: beside the time, the adults' of several; else from the text", () => {
  expect(priceOf(page([], [], [["Studerende", "DKK 90,-"], ["Voksen", "DKK 1.135,-"]]))).toEqual({ priceDKK: 1135, free: false, priceText: "Studerende DKK 90,-; Voksen DKK 1.135,-" });
  expect(priceOf(page([], [], [["Voksen", "Gratis"]]))).toEqual({ priceDKK: 0, free: true, priceText: "Voksen Gratis" });
  expect(priceOf(page([], [], [["Medlem", "DKK 50,-"], ["Ikke-medlem", "DKK 100,-"]])).priceDKK).toBe(100);
  // the entrance is paid, so it is not free
  expect(priceOf(page(["Pris: Gratis (når entréen er betalt)"]))).toEqual({ priceDKK: null, free: null, priceText: "Gratis (når entréen er betalt)" });
  expect(priceOf(page(["Kom og vær med. Det er gratis at deltage med entrébillet. Børn har fri entré."]))).toEqual({ priceDKK: null, free: null, priceText: "Det er gratis at deltage med entrébillet." });
  expect(priceOf(page(["Fest og musik. Gratis adgang til hele huset fra 17-21."]))).toEqual({ priceDKK: 0, free: true, priceText: "Gratis adgang til hele huset fra 17-21." });
  expect(priceOf(page(["Få en gratis drik til maden. Middagen koster 175 kr."]))).toEqual({ priceDKK: null, free: null, priceText: null });
});

test("the place: DAC, unless the page names another to meet at", () => {
  const dac = { venue: "Dansk Arkitektur Center", address: "Bryghuspladsen 10, 1473 København K" };
  expect(placeOf(page(["Mødested: I Welcome, DACs billetsalg"]))).toEqual(dac);
  expect(placeOf(page(["Mødested: Ved kajen på Bryghuspladsen 10, 1473 København."]))).toEqual(dac);
  expect(placeOf(page(["Filmen finder sted i Salen."]))).toEqual(dac);
  // its own rooms
  expect(placeOf(page(["Mødested: I Salen"]))).toEqual(dac);
  expect(placeOf(page([], ["Sted", "Auditoriet", "Pris", "Voksen"]))).toEqual(dac);
  expect(placeOf(page(["Et samarbejde, og finder sted i Salen i Huset, Plantedvej 47, 1436 KBH K. Huset har åbent."]))).toEqual({ venue: "Salen i Huset", address: "Plantedvej 47, 1436 København K" });
  expect(placeOf(page(["Mødested: Plantedvej 1, 2400 København NV (ved kiosken)."]))).toEqual({ venue: "Plantedvej 1", address: "Plantedvej 1, 2400 København NV" });
  expect(placeOf(page(["Mødested: Planted Bro"]))).toEqual({ venue: "Planted Bro", address: null });
  expect(placeOf(page([], ["Sted", "Villa Planted", "Plantedvej 3", "2500 Valby"]))).toEqual({ venue: "Villa Planted", address: "Plantedvej 3, 2500 Valby" });
  expect(placeOf(page(["Mødested: Plantedvej 1, 2770 Kastrup"]))).toBe("outside");
});

test("helpers", () => {
  expect([localOf("2030-07-01T18:00:00.000Z"), localOf("2030-12-01T23:30:00.000Z"), localOf("x"), localOf(null)]).toEqual([{ date: "2030-07-01", time: "20:00" }, { date: "2030-12-02", time: "00:30" }, null, null]);
  expect(statusOf("Omvisning på dansk – gratis med billet ")).toEqual({ title: "Omvisning på dansk – gratis med billet", soldOut: null, cancelled: false });
  expect([forMembers("Klubåbning: Planted"), forMembers("Kun for medlemmer: Planted"), forMembers("Klubben i byen")]).toEqual([true, true, false]);
  expect(textOf(page(["First", "Tidspunkt", "fre.", "Text", "Lignende events", "Other"], ["Tidspunkt", "fre."]))).toEqual(["First", "Text"]);
  expect([calendarIn([]), calendarIn(["self.__next_f.push([1,oops])"])]).toEqual([null, null]);
});
