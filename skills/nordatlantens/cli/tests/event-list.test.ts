import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dailyHours, dateOf, daysOf, isMembersOnly, isOpeningHours, placeOf, priceOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type E = {
  slug?: string; title?: string; kind?: string; teaser?: string; days?: string[]; hours?: string[];
  where?: string; price?: string; ticket?: string; button?: string; text?: string; practical?: string;
};
const HIDDEN = "w-condition-invisible";
// An item in the calendar, as captured: the kind stands twice, the title in the class its kind shows.
const item = (e: E) => `<div role="listitem" class="arrangement--item w-dyn-item">
  <div class="div-block-81"><div data-date="${e.days?.[0] ?? "december 22, 2030"}" class="cms-date-m month-label">${e.title ?? "PLANTED AFTEN"}</div></div>
  <a href="/arrangement/${e.slug ?? "planted-aften"}" class="kalender-item w-inline-block"><div class="kalender-item-kolonne-1"><div class="div-block-97-2">
    <div class="div-block-63-2"><div data-cat="" class="infotekst">${e.kind ?? "Arrangement"}</div></div>
    <div class="div-block-37 ${HIDDEN}"><div data-date="december 22, 2030" class="cms-date-md"></div><div data-date="december 22, 2030" class="cms-date"></div></div>
    <div class="headline-stor-underrubrik caps bold">${e.title ?? "PLANTED AFTEN"}</div></div>
    <div class="div-block-61"><div class="br-dtekst-lille-br-dtekst">${e.teaser ?? "En samtale om A &amp; B"}</div></div></div>
  <div class="kalender-item-kolonne-2"><div class="date-hours">
    <div class="date-wrapper">${(e.days ?? ["december 22, 2030"]).map((d) => `<div data-date="${d}" class="cms-date"></div>`).join('<div class="infotekst">-</div>')}</div>
    ${e.days && e.days.length > 1 ? "" : `<div class="hour-wrapper">${(e.hours ?? ["december 22, 2030 19:30", "dec. 22, 2030 20:45"]).map((h) => `<div data-date="${h}" class="cms-hour"></div>`).join("")}</div>`}
  </div></div></a></div>`;
const calendar = (events: E[], more = "") => `<!doctype html><html><body><div id="endtrigger"><div class="permanent--wrapper faste"><div class="w-dyn-items">
  <div class="arrangement--item"><a href="/arrangement/fast"><div class="headline-lille-underrubrik">FAST</div></a></div></div></div>
  <div class="main--wrapper"><div class="w-dyn-list"><div class="w-dyn-items"></div></div><div class="w-dyn-list"><div class="w-dyn-items">${events.map(item).join("")}</div>${more}</div></div></div></body></html>`;
// The event's own page: a fact it lacks stands there hidden and empty.
const fact = (label: string, value?: string) =>
  `<div class="div-block-27 ${value ? "" : HIDDEN}"><div class="br-dtekst-lille-br-dtekst">${label}</div><div class="br-dtekst-stor-br-dtekst ${value ? "" : "w-dyn-bind-empty"}">${value ?? ""}</div></div>`;
const page = (e: E) => `<!doctype html><html><body><div class="main-section-arrangementer"><h1 class="heading-2">${e.title ?? "PLANTED AFTEN"}</h1>
  <div class="div-block-28">${fact("Dato", "x")}${fact("Hvor", e.where)}${fact("Pris", e.price)}</div>
  <div class="flex-block mobile"><a href="${e.ticket ?? "#"}" class="button sort w-inline-block ${e.ticket || e.button ? "" : HIDDEN}"><div>${e.button ?? "Køb billet"}</div></a></div>
  <div class="div-block-12"><div class="br-dtekst-stor-br-dtekst w-richtext">${e.text ?? "<p>Planted tekst.</p><p>\u200d</p>"}</div></div>
  <div class="div-block-15"><div class="rich-text-block-2 w-richtext">${e.practical ?? "<p>Kom i god tid.</p>"}</div></div></div></body></html>`;

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
const run = async (events: E[], args: Record<string, unknown>, list = calendar(events)) => {
  const f = fakeFetch((c) => html(c.url.endsWith("/kalender") ? list : page(events.find((e) => c.url.endsWith(`/arrangement/${e.slug ?? "planted-aften"}`))!)));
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
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const TICKET = "https://billetto.dk/e/planted-billetter-1";

describe("event list", () => {
  test("reads an event into a row from the calendar and its page, saying what it is", async () => {
    const { out, calls } = await run([{ price: "60 / 80 kr", ticket: TICKET }], PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://www.nordatlantens.dk/kalender"], ["GET", "https://www.nordatlantens.dk/arrangement/planted-aften"]]);
    for (const c of calls) expect(c.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-aften-2030-12-22-1930",
        title: "PLANTED AFTEN",
        category: "Arrangement",
        date: "2030-12-22",
        time: "19:30",
        endTime: "20:45",
        firstDate: "2030-12-22",
        lastDate: "2030-12-22",
        venue: "Nordatlantens Brygge",
        address: "Strandgade 91, 1401 København K",
        area: "cph",
        priceDKK: 80,
        free: false,
        priceText: "60 / 80 kr",
        soldOut: null,
        cancelled: false,
        url: "https://www.nordatlantens.dk/arrangement/planted-aften",
        ticketUrl: TICKET,
        description: "En samtale om A & B\nPlanted tekst.\nKom i god tid.",
      },
    ]);
  });

  test("a start at midnight is an hour not filled in", async () => {
    const { out } = await run([{ hours: ["december 22, 2030 0:00", "dec. 22, 2030 0:00"] }], PERIOD);
    expect(out.events).toMatchObject([{ id: "planted-aften-2030-12-22", time: null, endTime: null }]);
  });

  test("two showings on one day, or on two, are rows of their own when each has its ticket", async () => {
    const links = (a: string, b: string) => `<p><a href="${TICKET}">${a}</a></p><p>Eða / eller: <a href="${TICKET}2">${b}</a></p>`;
    const ball = await run([{ text: links("22. dec. kl. 12.30", "22. dec. kl. 15.00") }], PERIOD);
    expect(ball.out.events.map((e: any) => [e.id, e.time, e.endTime, e.ticketUrl])).toEqual([
      ["planted-aften-2030-12-22-1230", "12:30", null, TICKET],
      ["planted-aften-2030-12-22-1500", "15:00", null, `${TICKET}2`],
    ]);
    // the page sells the same showings again below
    const play: E = { days: ["december 21, 2030", "december 22, 2030"], text: links("Lørdag 21. december 2030 kl. 19.30", "Søndag 22. december 2030 kl. 18.00"), practical: links("KØB BILLET LØRDAG 21/12 KL. 19.30", "KØB BILLET SØNDAG 22/12 KL. 18") };
    expect((await run([play], PERIOD)).out.events.map((e: any) => [e.date, e.time])).toEqual([["2030-12-21", "19:30"], ["2030-12-22", "18:00"]]);
    // a festival's page sells tickets to its single events, which are not the festival
    expect((await run([{ ...play, kind: "Festival" }], PERIOD)).out.events.map((e: any) => [e.date, e.time])).toEqual([["2030-12-21", null], ["2030-12-22", null]]);
  });

  test("a festival is a row each day of the period, with hours only when its text gives them for every day", async () => {
    const festival: E = { kind: "Festival", days: ["december 30, 2030", "januar 2, 2031"], text: "<p>Kan opleves alle dage under Planted Festival kl. 17-22.</p>" };
    const { out } = await run([festival], PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime, e.lastDate])).toEqual([
      ["planted-aften-2030-12-30-1700", "17:00", "22:00", "2031-01-02"],
      ["planted-aften-2030-12-31-1700", "17:00", "22:00", "2031-01-02"],
    ]);
    // begun before the period
    expect((await run([festival], { from: "2031-01-02" })).out.events.map((e: any) => e.date)).toEqual(["2031-01-02"]);
    expect(dailyHours("Koncerten er kl. 17-22. Vi ses alle dage.")).toEqual({ time: null, endTime: null });
  });

  test("exhibitions, opening hours, what is for members only and what is outside the kommuner are left out", async () => {
    const { out, calls } = await run(
      [
        { slug: "udstilling", kind: "Udstilling", days: ["juni 20, 2030", "januar 24, 2031"] },
        { slug: "aabent", title: "ÅBENT MELLEM JUL OG NYTÅR", days: ["december 27, 2030", "december 30, 2030"] },
        { slug: "medlemmer", teaser: "Kun for medlemmer af Planted Venner" },
        { slug: "medlemsaften", text: "<p>Arrangementet er forbeholdt medlemmer af Planted Venner.</p>" },
        { slug: "ude", where: "Planted Hal, Plantevej 1, 2770 Kastrup" },
        { slug: "by", where: "Planted Hus, Tórshavn" },
        { slug: "inde", where: "Planted Kirke, Plantevej 1, 1401 København K", practical: "<p>80 kr. (60 kr. kun for medlemmer)</p>" },
      ],
      PERIOD,
    );
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events[0]).toMatchObject({ venue: "Planted Kirke", address: "Plantevej 1, 1401 København K" });
    // an exhibition's page and the opening hours' are not read
    expect(calls.map((c) => c.url.split("/").pop())).toEqual(["kalender", "medlemmer", "medlemsaften", "ude", "by", "inde"]);
  });

  test("sold out, and cancelled only with --include-cancelled", async () => {
    const events: E[] = [
      { slug: "a", title: "A — UDSOLGT", ticket: TICKET },
      { slug: "b", title: "B", button: "Udsolgt", ticket: TICKET },
      { slug: "c", title: "AFLYST: C" },
      { slug: "d", title: "D", teaser: "AFLYST! Vi beklager" },
      { slug: "e", title: "AFLYST KONCERT", teaser: "E" },
      { slug: "f", title: "F (SOLD OUT)", teaser: "Udsat for vind og vejr: en samtale" },
    ];
    const rows = async (a: object) => (await run(events, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A", true, false], ["B", true, false], ["F", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["A", true, false], ["B", true, false], ["C", null, true], ["D", null, true], ["AFLYST KONCERT", null, true], ["F", true, false]]);
  });

  test("soonest first, only the period's pages are read, and --query searches the title, the kind and the text", async () => {
    const events: E[] = [
      { slug: "late", title: "Late", days: ["december 23, 2030"], hours: ["december 23, 2030 10:00"], text: "<p>Færøsk strik</p>" },
      { slug: "early", title: "Early" },
      { slug: "next", title: "Next", days: ["januar 3, 2031"], hours: [] },
    ];
    const { out, calls } = await run(events, PERIOD);
    expect(out.events.map((e: any) => [e.title, e.time, e.endTime])).toEqual([["Early", "19:30", "20:45"], ["Late", "10:00", null]]);
    expect(calls).toHaveLength(3);
    expect((await run(events, { ...PERIOD, query: "STRIK arrangement" })).out.events.map((e: any) => e.title)).toEqual(["Late"]);
  });

  test("not complete: an unreadable item, the limit, too many pages, a second page of the calendar, and a period with today in it", async () => {
    expect((await run([{}, { slug: "x", title: "" }], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // without its kind it may be an exhibition
    expect((await run([{}, { slug: "x", kind: "", days: ["juni 20, 2030", "januar 24, 2031"] }], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([{}, { slug: "x", days: ["snart"] }], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([{}, { slug: "x", title: "", days: ["januar 3, 2031"] }], PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run([{}, { slug: "x" }], { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    const many = await run(Array.from({ length: 21 }, (_, i) => ({ slug: `e${i}` })), PERIOD);
    expect([many.calls.length, many.out.total, many.out.complete]).toEqual([21, 20, false]);
    expect((await run([{}], PERIOD, calendar([{}], '<a href="?abc_page=2" class="w-pagination-next">Næste</a>'))).out).toMatchObject({ total: 1, complete: false });
    expect((await run([{}], { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty calendar is an empty list; one that is gone, or none of which can be read, is Drift", async () => {
    expect((await run([], PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run([], PERIOD, "<!doctype html><html><body><p>New design</p></body></html>"))).kind).toBe("drift");
    expect((await failure(run([{ days: ["22.12.2030"] }], PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run([], { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: the ordinary one of two, and free only for what is open to all", () => {
    expect(priceOf("395 kr / 316 kr")).toEqual({ priceDKK: 395, free: false, priceText: "395 kr / 316 kr" });
    expect(priceOf("80/110 kr")).toMatchObject({ priceDKK: 110, free: false });
    expect(priceOf("1.250 kr.")).toMatchObject({ priceDKK: 1250 });
    for (const text of ["GRATIS", "Gratis adgang", "Fri entré", "Gratis (obligatorisk tilmelding)"]) expect(priceOf(text)).toEqual({ priceDKK: 0, free: true, priceText: text });
    for (const text of ["Gratis adgang med kulturpas", "Gratis for medlemmer", "Kommer snart"]) expect(priceOf(text)).toEqual({ priceDKK: null, free: null, priceText: text });
    expect(priceOf(null)).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("dates, places, titles", () => {
    expect(dateOf("januar 12, 2031 9:30")).toEqual({ date: "2031-01-12", time: "09:30" });
    expect(dateOf("okt. 9, 2030 0:00")).toEqual({ date: "2030-10-09", time: "00:00" });
    expect([dateOf("februar 30, 2030"), dateOf("smarch 3, 2030"), dateOf("")]).toEqual([null, null, null]);
    expect([daysOf(["marts 8, 2030", "maj 1, 2030"]), daysOf(["maj 1, 2030", "marts 8, 2030"]), daysOf([])]).toEqual([{ first: "2030-03-08", last: "2030-05-01" }, null, null]);
    expect(placeOf("Kajen foran Nordatlantens Brygge")).toEqual({ venue: "Nordatlantens Brygge", address: "Strandgade 91, 1401 København K" });
    expect(placeOf("Planted Bibliotek")).toEqual({ venue: "Planted Bibliotek", address: null });
    expect(["ÅBENT I PÅSKEN", "Lukket mellem jul og nytår", "Særlige åbningstider", "Vi holder lukket i julen", "JULELUKKET"].map(isOpeningHours)).toEqual([true, true, true, true, true]);
    expect(["ÅBENT HUS", "Åbent værksted", "Åben scene"].map(isOpeningHours)).toEqual([false, false, false]);
    expect([isMembersOnly("Generalforsamling i Planted Venner", null, null), isMembersOnly("A", null, "Kun for medlemmer"), isMembersOnly("A", "B", "80 kr (60 kr kun for medlemmer)")]).toEqual([true, true, false]);
    expect(statusOf("En aften (aflyst pga. sygdom)")).toEqual({ title: "En aften", soldOut: null, cancelled: true });
    expect(statusOf("LEGACY OF MELT — COPENHAGEN")).toEqual({ title: "LEGACY OF MELT — COPENHAGEN", soldOut: null, cancelled: false });
  });
});
