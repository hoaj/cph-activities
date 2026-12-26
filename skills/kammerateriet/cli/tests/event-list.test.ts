import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { placeOf, priceOf, startOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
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

type E = { id?: string; meta?: string; title?: string; text?: string; location?: string; booking?: string };
// The markup of an event on the calendar page, as captured.
const article = (e: E, i: number) => {
  const id = e.id ?? String(9000001 + i);
  const text = e.text ?? "A planted evening på Kammerateriet.";
  return `<article class="kam-event"><div class="kam-event__media"><img src="https://img.example/1.jpg" alt=""><div class="kam-event__date" aria-hidden="true"><span class="kam-event__day">18</span><span class="kam-event__mon">DEC</span></div></div>
    <div class="kam-event__body"><p class="kam-event__meta">${e.meta ?? "Onsdag d. 18. december 2030 · kl. 19.30"}</p><h3 class="kam-event__title">${e.title ?? "Planted Quiz"}</h3>
    <p class="kam-event__description" id="kam-event-description-${id}-short">Cut short</p><p class="kam-event__description" id="kam-event-description-${id}-full" hidden>${text}</p>
    <button class="kam-event__readmore" type="button">Læs mere</button>${e.location ? `<p class="kam-event__location">${e.location}</p>` : ""}
    <div class="kam-event__actions"><a class="kam-event__link" href="https://www.facebook.com/events/${id}/">Se event på Facebook</a></div></div>
    ${e.booking ? `<section class="kam-booking" id="kam-booking-${e.booking}-${id}" data-event="${id}" data-venue="${e.booking}" hidden></section>` : ""}</article>`;
};
const page = (events: E[]) =>
  `<!doctype html><html><body><p>Frederiksø 16 · Svendborg Havn</p><section class="kam-events" aria-label="Kommende events">${events.map((e, i) => `<h2 class="kam-events__month">Month</h2><div class="kam-events__list">${article(e, i)}</div>`).join("")}</section></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const titles = (out: any) => out.events.map((e: any) => e.title);

describe("event list", () => {
  test("reads an event into a row with one load of the calendar, saying what it is", async () => {
    const event = { id: "9000001", meta: "Onsdag d. 18. december 2030 · kl. 19.30 · På Bogholderiet", title: "Øl &amp; Quiz", text: "Du skal være mindst 18 år for at deltage. Det er gratis at deltage, og du får en øl.", location: "Bogholderiet - Ølbar &amp; Burgerjoint på Svendborg Havn · Frederiksø 2 5700 Svendborg", booking: "bogholderiet" };
    const { out, calls } = await run(page([event]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://kammerateriet.dk/kalender/"]);
    // the host answers one that names itself Chrome with a JavaScript check
    expect(calls[0]!.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "9000001",
        title: "Øl & Quiz",
        date: "2030-12-18",
        time: "19:30",
        endTime: null,
        venue: "Bogholderiet",
        address: "Frederiksø 2, 5700 Svendborg",
        area: "svendborg",
        priceDKK: 0,
        free: true,
        priceText: "Gratis at deltage",
        ageFrom: 18,
        soldOut: null,
        cancelled: false,
        url: "https://kammerateriet.dk/kalender/#:~:text=Onsdag%20d.%2018.%20december%202030%20%C2%B7%20kl.%2019.30%20%C2%B7%20P%C3%A5%20Bogholderiet",
        ticketUrl: null,
        description: "Du skal være mindst 18 år for at deltage. Det er gratis at deltage, og du får en øl.",
      },
    ]);
  });

  test("every month's events, two on one day as two rows, soonest first, and only the period's", async () => {
    const body = page([{ title: "Next year", meta: "Torsdag d. 2. januar 2031 · kl. 18.00" }, { title: "Late", meta: "Lørdag d. 21. december 2030 · kl. 20.00" }, { title: "Early", meta: "Lørdag d. 21. december 2030 · kl. 9.30" }]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.title, e.time])).toEqual([["Early", "09:30"], ["Late", "20:00"]]);
    expect(titles((await run(body, { from: "2030-12-22", to: "2031-01-31" })).out)).toEqual(["Next year"]);
  });

  test("a price is not read, nor who is free on a condition; the ticket link is", async () => {
    const { out } = await run(page([{ text: "Kun 249 kr. for brunch. Køb billetter her: https://tickets.example/a/1. Vi ses." }]), PERIOD);
    expect(out.events[0]).toMatchObject({ priceDKK: null, free: null, priceText: null, ageFrom: null, ticketUrl: "https://tickets.example/a/1" });
  });

  test("sold out leaves the title, cancelled ones come only with --include-cancelled", async () => {
    const body = page([{ title: "A Quiz &#8211; UDSOLGT" }, { title: "AFLYST: B Quiz" }]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A Quiz", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["A Quiz", true, false], ["B Quiz", null, true]]);
  });

  test("left out: what is for members or a private party, and a place outside Svendborg Kommune", async () => {
    const open = [{ title: "BearnaiseKlubben på Kammerateriet", text: "Hver torsdag er der møde i BearnaiseKlubben! Book bord." }, { title: "Fest", text: "Hold også din private fest hos os." }, { title: "Øen", location: "Øen · Vej 2 5700 Skarø By" }];
    const closed = [{ title: "Lukket selskab" }, { title: "Vi holder lukket" }, { title: "Privat fest" }, { title: "Smagning", text: "Kun for medlemmer." }, { title: "Odense", location: "Hallen · Vej 2 5000 Odense C" }];
    const { out } = await run(page([...open, ...closed]), PERIOD);
    expect(titles(out)).toEqual(open.map((e) => e.title));
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
  });

  test("not complete: an unreadable event of the period, the limit, today in the period, and no event at all", async () => {
    expect((await run(page([{}, { title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { title: "", meta: "Torsdag d. 2. januar 2031 · kl. 18.00" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([{}, { meta: "Dato følger" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    const cut = (await run(page([{}, {}]), { ...PERIOD, limit: 1 })).out;
    expect([cut.total, cut.events.length, cut.complete]).toEqual([2, 1, false]);
    expect((await run(page([{}]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: false });
  });

  test("a page of another shape is Drift", async () => {
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ meta: "18/12" }, { title: "" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([{}]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("the day and the start", () => {
  expect(startOf("Lørdag d. 1. maj 2027 · kl. 10.30")).toEqual({ date: "2027-05-01", time: "10:30" });
  expect(startOf("Lørdag d. 1. maj 2027")).toEqual({ date: "2027-05-01", time: null });
  expect([startOf("Lørdag d. 31. februar 2027 · kl. 10.30"), startOf("Lørdag d. 1. may 2027"), startOf(null)]).toEqual([null, null, null]);
});

test("the place: a bar, the festival's own, or not known", () => {
  const at = (e: E) => {
    const { venue, address } = placeOf({ id: null, meta: e.meta ?? "Fredag d. 2. juli 2027 · kl. 11.00", title: e.title ?? "Fest", text: e.text ?? null, location: e.location ?? null, booking: e.booking ?? null });
    return [venue, address];
  };
  const kammerateriet = ["Kammerateriet", "Frederiksø 16, 5700 Svendborg"];
  const bogholderiet = ["Bogholderiet", "Frederiksø 2, 5700 Svendborg"];
  expect([at({ booking: "kammerateriet" }), at({ title: "Band på Kammerateriet" }), at({ text: "Kammerateriets fest" })]).toEqual([kammerateriet, kammerateriet, kammerateriet]);
  // Facebook does not always give the bar's address, and a text may name the other bar
  expect([at({ location: "Bogholderiet - Ølbar & Burgerjoint på Svendborg Havn" }), at({ meta: "Fredag d. 2. juli 2027 · kl. 11.00 · På Bogholderiet", text: "Bagefter på Kammerateriet" })]).toEqual([bogholderiet, bogholderiet]);
  expect(at({ location: "Festivalen - midt i havet · Søndre Vej 2 5700 Skarø By" })).toEqual(["Festivalen - midt i havet", "Søndre Vej 2, 5700 Skarø By"]);
  expect(at({ location: "Markvej 2, 5762 Vester Skerninge, Danmark" })).toEqual([null, "Markvej 2, 5762 Vester Skerninge"]);
  expect(at({ title: "Havnefest", text: "Fra det gamle værft." })).toEqual([null, null]);
});

test("free only when the text plainly says that taking part is", () => {
  const free = ["Det er gratis at deltage.", "REGLER: Det er gratis at deltage. Kun 50 pladser", "Det er gratis at spille med, og så er der præmier", "Kom forbi! Gratis entré.", "Der er gratis adgang for alle", "Der er fest. Gratis at være med og sjovt"];
  for (const text of free) expect([text, priceOf(text).free]).toEqual([text, true]);
  const not = ["Gratis entré før kl. 22.", "Der er gratis entré for børn.", "Børn: gratis entré.", "Det er ikke gratis at deltage.", "Det er gratis at deltage, hvis du køber en øl.", "Det er gratis at deltage for medlemmer.", "Gratis velkomstdrink.", "Fri bar for 499 kr.", ""];
  for (const text of not) expect([text, priceOf(text)]).toEqual([text, { priceDKK: null, free: null, priceText: null }]);
});

test("a status is a word of its own beside the title", () => {
  expect(statusOf("Planted Quiz UDSKUDT")).toEqual({ title: "Planted Quiz", soldOut: null, cancelled: true });
  expect(statusOf("UDSOLGT! Planted Quiz")).toEqual({ title: "Planted Quiz", soldOut: true, cancelled: false });
  for (const title of ["Planted Quiz NÆSTEN UDSOLGT", "Planted Aflyst Quiz", "Planted Quiz - januar"]) expect(statusOf(title)).toEqual({ title, soldOut: null, cancelled: false });
});
