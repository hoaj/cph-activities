import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { datesOf, hoursOf, isClosed, priceOf, startsOf, statusOf, weekdaysOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
const ORIGIN = "https://www.rundetaarn.dk";

type I = { slug?: string; kind?: string; header?: string; title?: string; teaser?: string; href?: string };
type P = { title?: string; dato?: string; tid?: string | null; sted?: string | null; pris?: string; text?: string[]; ticket?: string };
// An item of the Det sker list, as captured.
const item = (i: I) => `<a href="${i.href ?? `${ORIGIN}/event/${i.slug ?? "planted-koncert"}/`}" class="event-item ${i.kind ?? "koncert"}">
  <div class="event-image"><picture><img class="b-lazy" alt=""/></picture></div>
  <div class="event-info"><div class="month">dec.</div><div class="dates">22.</div><div class="small-header"> ${i.header ?? "Koncert"} </div></div>
  <div class="event-teaser"><h3>${i.title ?? "Planted koncert"}</h3><p>${i.teaser ?? "En planted koncert i Sneglegangen."}</p><div class="read-more">Læs mere</div></div></a>`;
const HOURS = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["TouristAttraction"],
      openingHoursSpecification: [
        { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday"], opens: "10:00", closes: "21:00", validFrom: "2030-10-01", validThrough: "2031-03-31" },
        { "@type": "OpeningHoursSpecification", dayOfWeek: ["Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], opens: "10:00", closes: "18:00", validFrom: "2030-10-01", validThrough: "2031-03-31" },
        { "@type": "OpeningHoursSpecification", opens: "00:00", closes: "00:00", validFrom: "2030-12-24", validThrough: "2030-12-24" },
        { "@type": "OpeningHoursSpecification", opens: "10:00", closes: "15:00", validFrom: "2030-12-31", validThrough: "2030-12-31" },
      ],
    },
  ],
};
const list = (items: I[], hours: unknown = HOURS) => `<!doctype html><html><head>
  <script type="application/ld+json" class="yoast-schema-graph">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"}]}</script>
  ${hours ? `<script type="application/ld+json">${JSON.stringify(hours)}</script>` : ""}</head>
  <body><main id="content"><div class="wrapper events"><div class="event-grid content">${items.map(item).join("")}</div></div></main></body></html>`;
const info = (label: string, value: string | null | undefined) => (value == null ? "" : `<div class="info-item"><div class="small-header">${label}</div><div class="info-text">${value}</div></div>`);
// An event's own page, as captured.
const page = (p: P) => `<!doctype html><html><body><main id="content"><div class="wrapper">
  <div class="event-info content"><h1>${p.title ?? "Planted koncert"}</h1>
    ${info("Dato", p.dato ?? "22.12.2030")}${info("Tid", p.tid === undefined ? "19:30" : p.tid)}${info("Sted", p.sted === undefined ? "Bibliotekssalen" : p.sted)}${info("Pris", p.pris ?? "120 kr.")}</div>
  <div class="content regular"><h1>${p.title ?? "Planted koncert"}</h1>${(p.text ?? ["<strong>Planted tekst.</strong>"]).map((t) => `<p class="wp-block-paragraph">${t}</p>`).join("")}
    ${p.ticket ? `<p><a href="${p.ticket}">Køb billet</a></p>` : ""}</div></div></main></body></html>`;
const OBSERVATORY: P = {
  title: "Besøg Observatoriet",
  dato: "05.10.2030 <br> -<br> 30.03.2031",
  tid: "18:00\n - 21:00",
  sted: "Observatoriet",
  pris: "Inkluderet i entré",
  text: ["<strong>Kig gennem kikkerten, når vi hver mandag og tirsdag i vinterhalvåret byder indenfor.</strong>", "Hver mandag og tirsdag kl. 18-21."],
};
const OBS_ITEM: I = { slug: "besoeg-observatoriet", kind: "astronomi", header: "Astronomi / Observatoriet", title: "Besøg Observatoriet", teaser: "Hver mandag og tirsdag i vinterhalvåret." };

const run = async (items: I[], pages: Record<string, P | string>, args: Record<string, unknown>, hours: unknown = HOURS) => {
  const f = fakeFetch((r) => {
    if (r.url === `${ORIGIN}/det-sker/`) return html(list(items, hours));
    const slug = /\/event\/([^/]+)\/$/.exec(r.url)?.[1] ?? "";
    const p = pages[slug];
    return p === undefined ? html("not found", 404) : html(typeof p === "string" ? p : page(p));
  });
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

describe("event list", () => {
  test("reads an event into a row from the list and its own page, saying what it is, and never opens an exhibition", async () => {
    const items = [{ slug: "planted-udstilling", kind: "udstilling", header: "Udstilling / Bibliotekssalen", title: "Planted udstilling" }, {}];
    const { out, calls } = await run(items, { "planted-koncert": { ticket: "https://shop.rundetaarn.dk/arrangement?e=planted" } }, PERIOD);
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}/det-sker/`, `${ORIGIN}/event/planted-koncert/`]);
    // the host's firewall refuses what says Chrome and is not
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-koncert-2030-12-22-1930",
        title: "Planted koncert",
        category: "Koncert",
        date: "2030-12-22",
        time: "19:30",
        endTime: null,
        venue: "Rundetaarn",
        room: "Bibliotekssalen",
        address: "Købmagergade 52A, 1150 København K",
        area: "cph",
        priceDKK: 120,
        free: false,
        priceText: "120 kr.",
        soldOut: null,
        cancelled: false,
        url: `${ORIGIN}/event/planted-koncert/`,
        ticketUrl: "https://shop.rundetaarn.dk/arrangement?e=planted",
        description: "En planted koncert i Sneglegangen.",
      },
    ]);
  });

  test("two showings its text gives on the day are two rows; only the period's", async () => {
    const text = ["Værket kan opleves enten kl. 19.30 og igen kl. 21.00. Det tager 20 min."];
    const { out } = await run([{}, { slug: "senere" }], { "planted-koncert": { text }, senere: { dato: "03.01.2031" } }, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([
      ["planted-koncert-2030-12-22-1930", "19:30", null],
      ["planted-koncert-2030-12-22-2100", "21:00", null],
    ]);
  });

  test("the observatory: a row on each evening of its own weekdays, none on a day the tower is closed or closes before it", async () => {
    const { out } = await run([OBS_ITEM], { "besoeg-observatoriet": OBSERVATORY }, { from: "2030-12-16", to: "2031-01-01" });
    // 2030-12-24 is a Tuesday the tower is closed; 2030-12-31 a Tuesday it closes at 15:00
    expect(out.events.map((e: any) => e.date)).toEqual(["2030-12-16", "2030-12-17", "2030-12-23", "2030-12-30"]);
    expect(out.events[0]).toMatchObject({
      id: "besoeg-observatoriet-2030-12-16-1800", category: "Astronomi", room: "Observatoriet", time: "18:00", endTime: "21:00",
      priceDKK: null, free: null, priceText: "Inkluderet i entré", url: `${ORIGIN}/event/besoeg-observatoriet/`,
    });
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
  });

  test("an event over days with no weekdays in its own words, or other weekdays in two places, or no opening hours, is unreadable", async () => {
    const noDays = { ...OBSERVATORY, text: ["Kig gennem kikkerten i vinterhalvåret."] };
    const obs = { ...OBS_ITEM, teaser: "I vinterhalvåret." };
    expect((await run([obs], { "besoeg-observatoriet": noDays }, PERIOD)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    const twoRules = { ...OBSERVATORY, text: ["Hver tirsdag og onsdag kl. 18-21."] };
    expect((await run([OBS_ITEM], { "besoeg-observatoriet": twoRules }, PERIOD)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    expect((await run([OBS_ITEM], { "besoeg-observatoriet": OBSERVATORY }, PERIOD, null)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    // one outside the period says nothing about it
    expect((await run([obs], { "besoeg-observatoriet": { ...noDays, dato: "05.10.2031 - 30.03.2032" } }, PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("a sold-out event; a cancelled one only with --include-cancelled", async () => {
    const pages = { "planted-koncert": { title: "UDSOLGT: Planted koncert" }, aflyst: { title: "Stjernebar &#8211; AFLYST", tid: "20:00" } };
    const items = [{}, { slug: "aflyst", title: "Stjernebar" }];
    const { out } = await run(items, pages, PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Planted koncert", soldOut: true });
    expect((await run(items, pages, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ title: "Stjernebar", cancelled: true });
  });

  test("the tower says sold out, or cancelled, in the price instead of the title", async () => {
    const pages = { "planted-koncert": { pris: "UDSOLGT" }, aflyst: { pris: "Aflyst", tid: "20:00" }, udsolgt: { pris: "Udsolgt", tid: "21:00" } };
    const items = [{}, { slug: "aflyst" }, { slug: "udsolgt" }];
    const { out } = await run(items, pages, { ...PERIOD, includeCancelled: true });
    expect(out.events.map((e: any) => [e.time, e.soldOut, e.cancelled, e.priceText])).toEqual([
      ["19:30", true, false, "UDSOLGT"],
      ["20:00", null, true, "Aflyst"],
      ["21:00", true, false, "Udsolgt"],
    ]);
  });

  test("--query searches the title, the kind and the line", async () => {
    const items = [{}, { slug: "talk", header: "Foredrag", title: "Om lys", teaser: "Med en astronom" }];
    const { out } = await run(items, { "planted-koncert": {}, talk: { title: "Om lys" } }, { ...PERIOD, query: "FOREDRAG astronom" });
    expect(out.events.map((e: any) => e.title)).toEqual(["Om lys"]);
  });

  test("not complete: an item whose days cannot be read, one with no page link, the limit, and a period with today in it", async () => {
    expect((await run([{}, { slug: "snart" }], { "planted-koncert": {}, snart: { dato: "Snart" } }, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([{}, { href: "https://shop.rundetaarn.dk/arrangementer" }], { "planted-koncert": {} }, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([{}, { slug: "to" }], { "planted-koncert": {}, to: {} }, { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run([{}], { "planted-koncert": {} }, { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty list is an empty list; another page, or items none of which links to an event, is Drift", async () => {
    expect((await run([], {}, PERIOD)).out).toMatchObject({ events: [], complete: true });
    const f = fakeFetch(() => html("<html><body><h1>Ny side</h1></body></html>"));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const ctx = { call: (op: any, vars: any) => c.call(op, vars), session: { ids: {} }, note: () => {} };
    expect((await failure(eventList.run((eventList.args as any).parse(PERIOD), ctx as any))).kind).toBe("drift");
    expect((await failure(run([{ href: "https://shop.rundetaarn.dk/x" }], {}, PERIOD))).kind).toBe("drift");
    // an event page without its facts beside the title
    expect((await failure(run([{}], { "planted-koncert": "<html><body><main><h1>Ny side</h1></main></body></html>" }, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 301 }).success).toBe(false);
    const f = fakeFetch(() => html(list([])));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const ctx = { call: (op: any, vars: any) => c.call(op, vars), session: { ids: {} }, note: () => {} };
    expect((await failure(eventList.run((eventList.args as any).parse({ from: "2030-12-02", to: "2030-12-01" }), ctx as any))).kind).toBe("input");
    expect(f.calls).toHaveLength(0);
  });
});

describe("helpers", () => {
  test("a price: free only for what is open to all, never when the entrance is paid", () => {
    expect(priceOf("Inkluderet i entré")).toEqual({ priceDKK: null, free: null, priceText: "Inkluderet i entré" });
    expect(priceOf("Gratis når entré er betalt")).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf("Gratis med entrébillet")).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf("Gratis")).toEqual({ priceDKK: 0, free: true, priceText: "Gratis" });
    expect(priceOf("150 kr. inkl. entré")).toMatchObject({ priceDKK: 150, free: false });
    expect(priceOf("")).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("days, hours, weekdays, showings, closed days and status words", () => {
    expect(datesOf(["05.10.2030", "-", "30.03.2031"])).toEqual({ start: "2030-10-05", end: "2031-03-30" });
    expect([datesOf(["21.12.2030"]), datesOf(["30.02.2030"]), datesOf(["30.03.2031 - 05.10.2030"]), datesOf(null)]).toEqual([{ start: "2030-12-21", end: "2030-12-21" }, null, null, null]);
    expect(hoursOf("18:00 - 21:00")).toEqual({ time: "18:00", endTime: "21:00" });
    expect(hoursOf("kl. 19.30")).toEqual({ time: "19:30", endTime: null });
    expect(hoursOf("Hele dagen")).toEqual({ time: null, endTime: null });
    expect(weekdaysOf(["hver mandag og tirsdag", "Hver mandag og tirsdag kl. 18-21"])).toEqual([1, 2]);
    expect(weekdaysOf(["alle lørdage, søndage og mandage"])).toEqual([0, 1, 6]);
    expect([weekdaysOf(["i vinterhalvåret"]), weekdaysOf(["hver mandag", "hver tirsdag"]), weekdaysOf(["hvert år"])]).toEqual([null, null, null]);
    expect(startsOf("16:30", ["kl. 16.30 og igen kl. 17.30"])).toEqual(["16:30", "17:30"]);
    // a span of hours, or another start than the page's, is no second showing
    expect(startsOf("18:00", ["kl. 18 og 21 holder vi åbent", "kl. 10.00 og kl. 12.00"])).toEqual(["18:00"]);
    expect(startsOf(null, ["kl. 16.30 og igen kl. 17.30"])).toEqual([]);
    const hours = HOURS["@graph"][0]!.openingHoursSpecification;
    expect([isClosed(hours, "2030-12-23", "18:00"), isClosed(hours, "2030-12-24", "18:00"), isClosed(hours, "2030-12-31", "18:00"), isClosed(hours, "2030-12-31", "11:00")]).toEqual([false, true, true, false]);
    // a Wednesday evening is past the week's closing time; a day outside every line is not closed
    expect([isClosed(hours, "2030-12-18", "18:00"), isClosed(hours, "2031-06-01", "18:00")]).toEqual([true, false]);
    expect(statusOf("UDSOLGT Stjernebar")).toEqual({ title: "Stjernebar", soldOut: true, cancelled: false });
    expect(statusOf("Stjernebar (aflyst pga. sygdom)")).toEqual({ title: "Stjernebar", soldOut: null, cancelled: true });
  });
});
