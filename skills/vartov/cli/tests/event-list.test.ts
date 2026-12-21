import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { datesOf, hoursOf, placeOf, priceOf, slugOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type E = { slug: string; day?: string; title?: string; url?: string; pageDay?: string; hours?: string; place?: string; ticket?: string; text?: string; page?: string };
// The site names no year, so the planted days follow today: the first is 100 days ahead.
const iso = (n: number) => new Date(Date.now() + (100 + n) * 24 * 3600_000).toISOString().slice(0, 10);
const DAY = iso(0);
const day = (n: number) => `${Number(iso(n).slice(8))}/${Number(iso(n).slice(5, 7))}`;
const PERIOD = { from: iso(-9), to: iso(21) };
const HOST = "https://grundtvigskforum.dk";
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
const urlOf = (e: E) => e.url ?? `${HOST}/kalender/${e.slug}`;
// The markup of the calendar and of an event's page, as captured.
const item = (e: E) => `<li class="list__item"><article class="item item--vartov"><a href="${urlOf(e)}" class="item__media"><div class="item__media__date">${e.day ?? day(0)}</div></a>
  <a href="${urlOf(e)}" class="item__content"><div class="item__label">Arrangement <span>Vartov</span></div><h4 class="item__title">${e.title ?? "Planted"}</h4></a></article></li>`;
const calendar = (events: E[]) => `<!doctype html><html><body><section class="list" data-component="list"><ul class="list__items">${events.map(item).join("")}</ul></section></body></html>`;
const page = (e: E) => e.page ?? `<!doctype html><html><body><section class="event-top"><h1 class="event-top__heading">${e.title ?? "Planted"}</h1><dl class="event-top__details">
  <dt>Dato</dt><dd>${e.pageDay ?? e.day ?? day(0)}</dd><dt>Tid</dt><dd>${e.hours ?? "17:00 – 19:00"}</dd><dt>Sted</dt><dd>${e.place ?? "Store Sal – Vartov<br />\nFarvergade 27H 1. sal, 1463 København K"}</dd></dl>
  ${e.ticket ?? ""}</section><section class="event-content"><div class="block block--text"><div class="text__content">${e.text ?? "<p>A planted text.</p>"}</div></div></section>
  <ul class="entries__list">${item({ slug: "related" })}</ul></body></html>`;

const run = async (events: E[], args: Record<string, unknown> = PERIOD, list = calendar(events)) => {
  const f = fakeFetch((r) => {
    const path = decodeURIComponent(new URL(r.url).pathname);
    if (path === "/kalender") return html(list);
    const e = events.find((x) => path === `/kalender/${x.slug}`);
    return e ? html(page(e)) : html("<!doctype html><html><body>404</body></html>", 404);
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

describe("event list", () => {
  test("reads an event from the calendar and its own page, and only the pages of the period, saying what it is", async () => {
    const e = {
      slug: "plantet-sangaften-på-dansk", title: "Plantet sangaften &amp; tale", ticket: `<a href="${HOST}/shop/events/planted" class="event-top__ticket button">Køb billet</a>`,
      text: "<p>First line.</p><p>Second line.</p><h4><strong>ENTRÉ:</strong> 60 kr.<br>40 kr. for studerende og medlemmer af Grundtvigsk Forum</h4>",
    };
    const { out, calls } = await run([e, { slug: "later", day: day(24) }]);
    expect(calls.map((c) => c.url)).toEqual([`${HOST}/kalender?type=vartov`, `${HOST}/kalender/plantet-sangaften-p%C3%A5-dansk`]);
    expect(calls.every((c) => c.headers["user-agent"]!.startsWith("cph-activities "))).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "plantet-sangaften-på-dansk",
        title: "Plantet sangaften & tale",
        date: DAY,
        time: "17:00",
        endTime: "19:00",
        venue: "Store Sal – Vartov",
        address: "Farvergade 27, opgang H, 1. sal, 1463 København K",
        area: "cph",
        priceDKK: 60,
        free: false,
        priceText: "ENTRÉ: 60 kr. / 40 kr. for studerende og medlemmer af Grundtvigsk Forum",
        soldOut: null,
        cancelled: false,
        url: `${HOST}/kalender/plantet-sangaften-p%C3%A5-dansk`,
        ticketUrl: `${HOST}/shop/events/planted`,
        description: "First line.\nSecond line.\nENTRÉ: 60 kr.\n40 kr. for studerende og medlemmer af Grundtvigsk Forum",
      },
    ]);
  });

  test("two events on one day are two rows, soonest first; a ticket link in the text; --query searches the text", async () => {
    const events = [
      { slug: "evening", hours: "19:00 – 21:00", text: '<p>Folkedans.</p><p>Læs mere <a href="https://example.dk/om">her</a>. <a href="https://example.dk/billet">KØB BILLET HER</a></p>' },
      { slug: "morning", hours: "10:00" },
    ];
    const { out } = await run(events);
    expect(out.events.map((e: any) => [e.id, e.date, e.time, e.endTime, e.ticketUrl])).toEqual([
      ["morning", DAY, "10:00", null, null],
      ["evening", DAY, "19:00", "21:00", "https://example.dk/billet"],
    ]);
    expect((await run(events, { ...PERIOD, query: "FOLKEDANS planted" })).out.events.map((e: any) => e.id)).toEqual(["evening"]);
  });

  test("sold out by the button or the title; cancelled ones come only with --include-cancelled", async () => {
    const events = [
      { slug: "a", ticket: '<a href="https://example.dk/x" class="event-top__ticket button">Udsolgt</a>' },
      { slug: "b", title: "Planted – AFLYST" },
      { slug: "c", text: "<p>Arrangementet er desværre aflyst.</p>" },
      { slug: "d", title: "UDSOLGT: Planted", text: "<p>Vi taler om aflyste møder.</p>" },
    ];
    const rows = async (a: object) => (await run(events, { ...PERIOD, ...a })).out.events.map((e: any) => [e.id, e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["a", "Planted", true, false], ["d", "Planted", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["a", "Planted", true, false], ["b", "Planted", null, true], ["c", "Planted", null, true], ["d", "Planted", true, false]]);
  });

  test("leaves out members' events, a series sold as one ticket and what is outside the municipalities, and is still complete", async () => {
    const { out, calls } = await run([
      { slug: "agm", title: "Generalforsamling i Planted" },
      { slug: "members", text: "<p>Aftenen er kun for medlemmer.</p>" },
      { slug: "series", pageDay: `${day(0)} – ${day(35)}` },
      { slug: "pass", text: "<p>Partoutbillet til alle fire forelæsninger 350 kr.</p><p>Billetten gælder til alle fire foredrag.</p>" },
      { slug: "far", place: "Planted Kirke, Kirkevej 1, 7190 Billund" },
      { slug: "airport", place: "Planted Hal, Hallen 1, 2770 Kastrup" },
      { slug: "weekend", pageDay: `${day(0)} – ${day(1)}` },
      { slug: "single", text: "<p>ENTRÉ: 100 kr.</p><p>Partoutbillet til alle fire foredrag: 350 kr.</p>" },
      { slug: "discount", text: "<p>ENTRÉ: 100 kr. / 60 kr. kun for medlemmer</p><p>Rabatten er kun for medlemmer.</p>" },
      { slug: "open", text: "<p>Entré: 75 kr. Medlemmer 50 kr.</p>", place: "Planted Kirke, Kirkevej 1, 2000 Frederiksberg" },
    ]);
    expect(out.events.map((e: any) => [e.id, e.address, e.priceDKK])).toEqual([
      ["weekend", "Farvergade 27, opgang H, 1. sal, 1463 København K", null],
      ["single", "Farvergade 27, opgang H, 1. sal, 1463 København K", 100],
      ["discount", "Farvergade 27, opgang H, 1. sal, 1463 København K", 100],
      ["open", "Kirkevej 1, 2000 Frederiksberg", 75],
    ]);
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
    // the title alone says it: its page is not asked for
    expect(calls.some((c) => c.url.endsWith("/agm"))).toBe(false);
  });

  test("not complete: an event that cannot be read, the limit, an empty calendar, and a period with today in it", async () => {
    const good = { slug: "good" };
    expect((await run([good, { slug: "x", day: "Snart" }])).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([good, { slug: "x", url: "https://example.dk/x" }])).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([good, { slug: "x", pageDay: day(1) }])).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([good, { slug: "x", place: "Et sted" }])).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([good, { slug: "x", page: "<!doctype html><html><body><p>Odd page</p></body></html>" }])).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([good, { slug: "two" }], { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run([])).out).toMatchObject({ events: [], complete: false });
    expect((await run([good], { to: PERIOD.to })).out).toMatchObject({ total: 1, complete: false });
    // one that cannot be read, in another period, says nothing about this one
    expect((await run([good, { slug: "x", day: day(24), place: "Et sted" }])).out).toMatchObject({ unreadable: 0, complete: true });
  });

  test("a calendar that is gone, or event pages none of which can be read, is Drift", async () => {
    expect((await failure(run([], PERIOD, "<!doctype html><html><body><p>New design</p></body></html>"))).kind).toBe("drift");
    const odd = "<!doctype html><html><body><p>New design</p></body></html>";
    expect((await failure(run([{ slug: "a", page: odd }, { slug: "b", page: odd }]))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run([], { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("the year of a day with none", () => {
    expect(datesOf(["13/1", "13/1", "16/9"], "2026-12-21")).toEqual(["2027-01-13", "2027-01-13", "2027-09-16"]);
    // today; one that began last month and still runs; one listed a little out of order
    expect(datesOf(["12/11", "21/12", "10/2", "3/2"], "2026-12-21")).toEqual(["2026-11-12", "2026-12-21", "2027-02-10", "2027-02-03"]);
    // the same day a year on, after months of others
    expect(datesOf(["13/1", "16/9", "21/12", "5/1"], "2026-12-21")).toEqual(["2027-01-13", "2027-09-16", "2027-12-21", "2028-01-05"]);
    expect(datesOf(["Snart", null, "31/2", "29/2"], "2026-12-21")).toEqual([null, null, null, "2028-02-29"]);
  });

  test("prices", () => {
    const p = (...lines: string[]) => Object.values(priceOf(lines)).slice(0, 2);
    expect(p("ENTRÉ inkl. en sandwich og en vand: 200 kr.", "150 kr. for studerende")).toEqual([200, false]);
    expect(p("ENTRÈ: 1.200 kr. som går til et formål.")).toEqual([1200, false]);
    expect(p("Entré: Medlemmer 50 kr. / ikke-medlemmer 75 kr.")).toEqual([75, false]);
    expect(p("Entré: 60 kr. (40 kr. for studerende)")).toEqual([60, false]);
    expect(p("Entré: 50 kr. (medlemmer), 75 kr. (ikke-medlemmer)")).toEqual([75, false]);
    expect(p("ENTRÉ: Partoutbillet til alle fire foredrag 350 kr. / Enkeltbillet 100 kr.")).toEqual([100, false]);
    expect(p("Pris(er)", "Standardbillet: 650 kr.")).toEqual([650, false]);
    expect(p("FRI ENTRÉ inkl. en gratis øl til alle.")).toEqual([0, true]);
    expect(p("Alle kan være med – og der er fri entré.")).toEqual([0, true]);
    expect(p("Der er fri entré for medlemmer.")).toEqual([null, null]);
    expect(p("Entréen går til et godt formål.", "Mød op.")).toEqual([null, null]);
    expect(priceOf(["ENTRÉ: Gratis for unge under 25 år. Skriv til planted@example.dk. Alle over 25 år køber en billet til 40 kr. FIND BILLET HER."])).toEqual({
      priceDKK: 40, free: null, priceText: "ENTRÉ: Gratis for unge under 25 år. Alle over 25 år køber en billet til 40 kr.",
    });
  });

  test("places, hours, slugs and titles", () => {
    expect(placeOf(["Vartov, Farvergade 27H, 1463 København K"])).toEqual({ venue: "Vartov", address: "Farvergade 27, opgang H, 1463 København K" });
    expect(placeOf(["Farvergade 27, 1463 København K"])).toEqual({ venue: "Vartov", address: "Farvergade 27, 1463 København K" });
    expect([placeOf(null), placeOf(["Gården i Vartov"])]).toEqual([
      { venue: "Vartov", address: "Farvergade 27, 1463 København K" },
      { venue: "Gården i Vartov", address: "Farvergade 27, 1463 København K" },
    ]);
    expect([hoursOf("9:00 – 21:00"), hoursOf("Hele dagen")]).toEqual([{ time: "09:00", endTime: "21:00" }, { time: null, endTime: null }]);
    expect([slugOf(`${HOST}/kalender/bes%C3%B8g`), slugOf(`${HOST}/kalender`), slugOf("https://example.dk/kalender/x")]).toEqual(["besøg", null, null]);
    expect(statusOf("Planted: Et foredrag")).toEqual({ title: "Planted: Et foredrag", soldOut: null, cancelled: false });
  });
});
