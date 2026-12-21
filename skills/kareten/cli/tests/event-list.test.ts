import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { endOf, lineStatus, priceOf, slugOf, statusOf, titleOf } from "../src/lib/events";
import site from "../src/site";
import { failure, fakeFetch, html, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type Card = { post?: number; category?: string; title?: string; slug?: string; shop?: number };
type Page = { title?: string; time?: string; text?: string; noTitle?: boolean };
// A card of the calendar and an event's page, as captured.
const card = (c: Card, i: number) => {
  const slug = c.slug ?? `planted-${i + 1}`;
  const href = `https://kareten.dk/tickets/${slug}/`;
  return `<article class="elementor-post elementor-grid-item post-${c.post ?? 9001 + i} type-tickets status-publish hentry" data-category="${c.category ?? "Stand-Up"}">
  <div class="elementor-post__card"><a class="elementor-post__thumbnail__link" href="${href}"><div class="elementor-post__thumbnail"><img src="x.jpg"></div></a>
  <div class="elementor-post__text"><h3 class="elementor-post__title"><a href="${href}"> ${c.title ?? "22.12.2030 &#8211; Planted Comedy"} </a></h3>
  <div class="links"><a class="elementor-post__read-more" href="${href}">SE EVENT »</a>
  <a class="elementor-post__read-more" href="https://shop.kareten.dk/tickets-details/${c.shop ?? 500 + i}" target="_blank">KØB BILLETTER »</a></div></div></div></article>`;
};
const calendar = (cards: Card[]) =>
  `<!doctype html><html><body><section id="tikets-archive"><div class="elementor-posts-container elementor-posts">${cards.map(card).join("")}</div></section></body></html>`;
const page = (p: Page = {}) => `<!doctype html><html><body><div class="karaten-ticket-page"><div class="kareten-container">
  <div class="col-full">${p.noTitle ? "" : `<div class="ticket_title"> ${p.title ?? "22.12.2030 &#8211; Planted Comedy"} </div>`}</div>
  <div class="ticket_info col-66"><div class="ticket_date_wrap">
    <div class="category ticket_date_info"><i class="fa fa-list"></i> Stand-Up </div>
    <div class="day ticket_date_info"><i class="fa fa-calendar-check-o"></i> Mandag </div>
    <div class="time ticket_date_info"><i class="fa fa-clock-o"></i> ${p.time ?? "20:00"} </div>
    <div class="ticket ticket_date_info"><a href="https://shop.kareten.dk/tickets-details/777"><i class="fa fa-ticket"></i> BILLET &gt;&gt;</a></div>
  </div>
  <div class="ticket_description">${p.text ?? "<p>Stand up i Kellervenner<br />med planted gæster.</p><p>Det koster 125 kr. at deltage.</p><p>Steak 189 kr.</p>"}</div>
  </div></div></div></body></html>`;

/** Runs the command against a calendar of `cards` and event pages from `pages` by slug (the default page for any other). */
const run = async (cards: Card[], args: Record<string, unknown>, pages: Record<string, Page> = {}) => {
  const f = fakeFetch((r) => {
    const slug = /\/tickets\/([^/]+)\/$/.exec(r.url)?.[1];
    return html(slug ? page(pages[slug]) : calendar(cards));
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a card and its page into a row, saying what it is", async () => {
    const { out, calls } = await run([{ post: 7001, slug: "22-12-2030-planted-comedy" }], PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://kareten.dk/da/kalender/", "https://kareten.dk/tickets/22-12-2030-planted-comedy/"]);
    for (const c of calls) expect(c.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "7001",
        title: "Planted Comedy",
        category: "Stand-Up",
        date: "2030-12-22",
        time: "20:00",
        endTime: null,
        venue: "Kellervenner (Restaurant Kareten)",
        address: "Hollænderdybet 1, 2300 København S",
        area: "cph",
        priceDKK: 125,
        free: false,
        priceText: "Det koster 125 kr. at deltage.",
        soldOut: null,
        cancelled: false,
        url: "https://kareten.dk/tickets/22-12-2030-planted-comedy/",
        ticketUrl: "https://shop.kareten.dk/tickets-details/777",
        description: "Stand up i Kellervenner\nmed planted gæster.\nDet koster 125 kr. at deltage.\nSteak 189 kr.",
      },
    ]);
  });

  test("a dinner in the restaurant, with its end from the text; only the period's pages are read", async () => {
    const cards = [{ slug: "a", title: "24.12.2030 – Planted Juleaften" }, { slug: "b", title: "03.01.2031 – Later" }, { slug: "c", title: "30.11.2030 – Earlier" }];
    const { out, calls } = await run(cards, PERIOD, { a: { time: "17:30", text: "<p>Menu kl. 17.30-23</p>" } });
    expect(calls).toHaveLength(2);
    expect(out.events).toMatchObject([{ title: "Planted Juleaften", venue: "Restaurant Kareten", time: "17:30", endTime: "23:00", priceDKK: null, priceText: null }]);
  });

  test("two showings on one day are two rows, soonest first", async () => {
    const cards = [{ post: 2, slug: "late", title: "22.12.2030 – Show" }, { post: 1, slug: "early", title: "22.12.2030 – Show" }];
    const { out } = await run(cards, PERIOD, { late: { time: "21:30" }, early: { time: "19:00" } });
    expect(out.events.map((e: any) => [e.id, e.time])).toEqual([["1", "19:00"], ["2", "21:30"]]);
  });

  test("sold out from the text's first line or the title; a cancelled one only with --include-cancelled", async () => {
    const cards = [{ slug: "full" }, { slug: "off", title: "23.12.2030 – Planted Bingo – AFLYST" }, { slug: "off2", title: "24.12.2030 – Planted Quiz" }];
    const pages = { full: { text: "<p><strong>UDSOLGT &#8211; UDSOLGT &#8211; UDSOLGT</strong><br />Juleaften</p>" }, off2: { text: "<p>AFLYST!</p>" } };
    const { out } = await run(cards, PERIOD, pages);
    expect(out.events.map((e: any) => [e.title, e.soldOut])).toEqual([["Planted Comedy", true]]);
    const all = (await run(cards, { ...PERIOD, includeCancelled: true }, pages)).out.events;
    expect(all.map((e: any) => [e.title, e.cancelled])).toEqual([["Planted Comedy", false], ["Planted Bingo", true], ["Planted Quiz", true]]);
  });

  test("an event for members only is left out", async () => {
    const { out } = await run([{ slug: "m" }, { slug: "o" }], PERIOD, { m: { text: "<p>Medlemsaften i Kellervenner</p>" } });
    expect(out.events.map((e: any) => e.url)).toEqual(["https://kareten.dk/tickets/o/"]);
  });

  test("--query searches the title, the category and the text", async () => {
    const cards = [{ slug: "a", category: "Banko", title: "22.12.2030 – A" }, { slug: "b", title: "22.12.2030 – B" }];
    expect((await run(cards, { ...PERIOD, query: "banko" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
    expect((await run(cards, { ...PERIOD, query: "GÆSTER kellervenner" })).out.events).toHaveLength(2);
  });

  test("not complete: a card of the period that cannot be read, the limit, and a period with today in it", async () => {
    expect((await run([{}, { title: "Snart – Planted" }], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([{}, { slug: "Not A Slug" }], PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // a card dated outside the period says nothing about it
    expect((await run([{}, { title: "03.01.2031 – Planted", slug: "Bad Slug" }], PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    const limited = await run([{}, {}, {}], { ...PERIOD, limit: 2 });
    expect(limited.calls).toHaveLength(3);
    expect(limited.out).toMatchObject({ total: 2, complete: false });
    expect((await run([{}], { to: "2030-12-31" })).out).toMatchObject({ complete: false });
  });

  test("an empty calendar is an empty list; another page, or cards none of which can be read, is Drift", async () => {
    expect((await run([], PERIOD)).out).toMatchObject({ events: [], complete: true });
    const other = fakeFetch(() => html("<html><body><p>Ny side</p></body></html>"));
    const c = new Client(site, makeDeps(other.fetch, home.dir).deps, { confirm: false });
    const call = (op: any, vars: any) => c.call(op, vars);
    expect((await failure(eventList.run((eventList.args as any).parse(PERIOD), { call, session: { ids: {} }, note: () => {} }) as Promise<unknown>)).kind).toBe("drift");
    expect((await failure(run([{ title: "Planted" }], PERIOD))).kind).toBe("drift");
    // an event's page without its title is a changed layout too
    expect((await failure(run([{ slug: "x" }], PERIOD, { x: { noTitle: true } }))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    const { calls } = await run([], PERIOD);
    expect(calls).toHaveLength(1);
    expect((await failure(run([], { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price only from the line that states it, and free only for what is open to all", () => {
    expect(priceOf(["Menu: steak 189 kr.", "Pris DKK 1.199,- per person."])).toEqual({ priceDKK: 1199, free: false, priceText: "Pris DKK 1.199,- per person." });
    expect(priceOf(["Billetpris: DKK 350"])).toMatchObject({ priceDKK: 350 });
    expect(priceOf(["Gratis entré"])).toEqual({ priceDKK: 0, free: true, priceText: "Gratis entré" });
    expect(priceOf(["Gratis entré med middag"])).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf(["Det koster 125/100 kr."])).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf([])).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("titles, slugs, ends and status words", () => {
    expect(titleOf("24.12.2026 – Juleaften 2026")).toEqual({ date: "2026-12-24", name: "Juleaften 2026" });
    expect([titleOf("30.02.2030 – X"), titleOf("Juleaften"), titleOf("24.12.2026 – ")]).toEqual([null, null, null]);
    expect([slugOf("https://kareten.dk/tickets/a-b-1/"), slugOf("https://shop.kareten.dk/tickets-details/1"), slugOf(null)]).toEqual(["a-b-1", null, null]);
    expect(endOf("20:00", ["Onsdag 10. febr. kl. 20–22 inviterer vi"])).toBe("22:00");
    expect(endOf("19:00", ["kl. 20–22"])).toBe(null);
    expect(lineStatus("UDSOLGT – UDSOLGT – UDSOLGT")).toEqual({ soldOut: true, cancelled: false });
    expect(lineStatus("Udsolgt sidst, så kom tidligt")).toEqual({ soldOut: null, cancelled: false });
    expect(lineStatus("AFLYST pga. sygdom")).toEqual({ soldOut: null, cancelled: true });
    expect(lineStatus("AFLYSTE arrangementer refunderes")).toEqual({ soldOut: null, cancelled: false });
    expect(statusOf("UDSOLGT: Burns Night")).toEqual({ title: "Burns Night", soldOut: true, cancelled: false });
  });
});
