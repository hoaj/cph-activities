import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { priceOf, startOf, statusOf } from "../src/lib/events";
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

type E = { id?: string; start?: string; title?: string; price?: string; text?: string; ticket?: string };
// The markup of an event's block on the events page, as captured.
const block = (e: E, i: number) => {
  const id = e.id ?? String(901 + i);
  return `<div class="jet-listing-grid__item jet-listing-dynamic-post-${id} jet-equal-columns" data-post-id="${id}"><div class="elementor elementor-3017"><div class="elementor-element e-parent" id="${id}"><div class="e-con-inner">
    <div class="elementor-element billede e-child">${e.price ? `<div class="elementor-widget elementor-widget-heading"><div class="elementor-widget-container"><p class="elementor-heading-title elementor-size-default">${e.price}</p></div></div>` : ""}</div>
    <div class="elementor-element e-child"><div class="jet-listing jet-listing-dynamic-field display-inline"><div class="jet-listing-dynamic-field__inline-wrap"><div class="jet-listing-dynamic-field__content">${e.start ?? "18/12/2030 - 17:00"}</div></div></div>
    <div class="elementor-widget elementor-widget-heading"><div class="elementor-widget-container"><h3 class="elementor-heading-title elementor-size-default">${e.title ?? "Planted Koncert"}</h3></div></div></div>
    <div class="elementor-element elementor-widget elementor-widget-text-editor"><div class="elementor-widget-container">${e.text ?? "<p>A planted evening.</p>"}</div></div>
    ${e.ticket ? `<div class="elementor-widget elementor-widget-button"><a class="elementor-button elementor-button-link elementor-size-sm" href="${e.ticket}"><span class="elementor-button-text">Køb billet</span></a></div>` : ""}</div></div></div></div>`;
};
const page = (events: E[]) =>
  `<!doctype html><html><body><a class="elementor-button elementor-button-link" href="https://sundbryg.dk/kontakt/">Kontakt os</a><h1 class="elementor-heading-title">Events</h1><div class="jet-listing-grid jet-listing"><div class="jet-listing-grid__items">${events.map(block).join("")}</div></div><p class="elementor-heading-title">Kontakt</p></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const titles = (out: any) => out.events.map((e: any) => e.title);

describe("event list", () => {
  test("reads an event into a row with one load of the page, saying what it is", async () => {
    const event = { id: "901", start: "18/12/2030 - 19:30", title: "Øl &amp; Musikbingo", price: "40kr.", text: "<p>Kom til <b>bingo</b></p><p>OBS: Bestil mad</p>", ticket: "https://tickets.example/event/bingo" };
    const { out, calls } = await run(page([event]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://sundbryg.dk/events/"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "901",
        title: "Øl & Musikbingo",
        date: "2030-12-18",
        time: "19:30",
        endTime: null,
        venue: "Svendborgsund Bryghus",
        address: "Nyborgvej 4D, 5700 Svendborg",
        area: "svendborg",
        priceDKK: 40,
        free: false,
        priceText: "40 kr.",
        soldOut: null,
        cancelled: false,
        url: "https://sundbryg.dk/events/#901",
        ticketUrl: "https://tickets.example/event/bingo",
        description: "Kom til bingo\nOBS: Bestil mad",
      },
    ]);
  });

  test("two events on one day as two rows, soonest first, one without a time last, and only the period's", async () => {
    const body = page([{ title: "Next year", start: "02/01/2031 - 17:00" }, { title: "No time", start: "21/12/2030 - 0:00" }, { title: "Late", start: "21/12/2030 - 20:00" }, { title: "Early", start: "21/12/2030 - 9:30" }]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.title, e.time])).toEqual([["Early", "09:30"], ["Late", "20:00"], ["No time", null]]);
    expect(titles((await run(body, { from: "2030-12-22", to: "2031-01-31" })).out)).toEqual(["Next year"]);
  });

  test("an event with no price, ticket or text has them null", async () => {
    const { out } = await run(page([{ text: "" }]), PERIOD);
    expect(out.events[0]).toMatchObject({ priceDKK: null, free: null, priceText: null, ticketUrl: null, description: null });
  });

  test("sold out leaves the title, cancelled ones come only with --include-cancelled, a private party never", async () => {
    const body = page([{ title: "A Bingo &#8211; UDSOLGT" }, { title: "AFLYST: B Koncert" }, { title: "Lukket selskab" }]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A Bingo", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["A Bingo", true, false], ["B Koncert", null, true]]);
  });

  test("not complete: an unreadable event of the period, the limit, today in the period, and no event at all", async () => {
    expect((await run(page([{}, { title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { title: "", start: "02/01/2031 - 17:00" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([{}, { start: "Dato følger" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    const cut = (await run(page([{}, {}]), { ...PERIOD, limit: 1 })).out;
    expect([cut.total, cut.events.length, cut.complete]).toEqual([2, 1, false]);
    expect((await run(page([{}]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: false });
  });

  test("a page of another shape is Drift", async () => {
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ start: "18/12" }, { title: "" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([{}]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("the day and the start; 0:00 is no time", () => {
  expect(startOf("29/01/2027 - 17:00")).toEqual({ date: "2027-01-29", time: "17:00" });
  expect([startOf("09/10/2027 - 0:00"), startOf("09/10/2027")]).toEqual([{ date: "2027-10-09", time: null }, { date: "2027-10-09", time: null }]);
  expect([startOf("31/02/2027 - 17:00"), startOf("29. januar 2027"), startOf(null)]).toEqual([null, null, null]);
});

test("the price as the page writes it", () => {
  const free = { priceDKK: 0, free: true };
  expect([priceOf("Fri entré"), priceOf("Gratis")]).toEqual([{ ...free, priceText: "Fri entré" }, { ...free, priceText: "Gratis" }]);
  for (const text of ["185", "185kr", "185 kr.", "185,-"]) expect([text, priceOf(text)]).toEqual([text, { priceDKK: 185, free: false, priceText: "185 kr." }]);
  expect(priceOf("Fra 399kr")).toEqual({ priceDKK: 399, free: false, priceText: "Fra 399 kr." });
  // not a price of one amount: only the words
  for (const text of ["Fri entré før kl. 18", "100/150 kr.", "Udsolgt"]) expect(priceOf(text)).toEqual({ priceDKK: null, free: null, priceText: text });
});

test("a status is a word of its own beside the title", () => {
  expect(statusOf("Planted Bingo UDSKUDT")).toEqual({ title: "Planted Bingo", soldOut: null, cancelled: true });
  expect(statusOf("UDSOLGT! Planted Bingo")).toEqual({ title: "Planted Bingo", soldOut: true, cancelled: false });
  for (const title of ["Planted Bingo NÆSTEN UDSOLGT", "Planted Aflyst Bingo", "Planted Bingo - januar"]) expect(statusOf(title)).toEqual({ title, soldOut: null, cancelled: false });
});
