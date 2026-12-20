import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { elsewhere, startOf, statusOf } from "../src/lib/events";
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

type E = { id?: number; meta?: string; title?: string; start?: string; doors?: string; price?: string; info?: string; ticket?: string; text?: string };
// The markup of an event on the front page, as captured.
const event = (e: E, i: number) => `<article class="event post-${e.id ?? i + 1} type-event category-koncert" itemscope itemtype="https://schema.org/MusicEvent">
  <header class="event-header"><div class="event-toggle"><p class="event-meta"> 22.12.2030 <svg class="icon-star"></svg> ${e.meta ?? "Koncert"} </p>
    <h2 class="event-title" itemprop="name"> ${e.title ?? "Planted Band (UK)"} </h2></div>
    ${e.info ? `<p class="event-ticket-info">${e.info}</p>` : ""}${e.ticket ? `<a class="event-ticket-link" href="${e.ticket}">Info/billetter</a>` : ""}</header>
  <div class="event-content collapse" id="event-${e.id ?? i + 1}"><div class="event-text"><div class="event-details">
    <meta itemprop="startDate" content="${e.start ?? "20301222 20:00"}"><meta itemprop="doorTime" content="${e.doors ?? "19:00 "}">
    <span itemprop="offers"><meta itemprop="price" content="${e.price ?? "160"}"></span></div>
    ${e.ticket ? `<a class="event-ticket-link mvm" href="${e.ticket}">Køb billetter</a>` : ""}
    <div class="event-description" itemprop="description">${e.text ?? "<p>A planted text.</p><p>More of it.</p>"}</div></div></div></article>`;
const page = (events: E[]) => `<!doctype html><html><body><div id="events" class="events">${events.map(event).join("")}</div></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const TICKET = "https://www.ticketmaster.example/event/1";

describe("event list", () => {
  test("reads an event into a row with one load of the front page, saying what it is", async () => {
    const { out, calls } = await run(page([{ id: 8001, ticket: TICKET }]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://rust.dk/"]);
    // the host's firewall refuses what says Chrome and is not
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "8001",
        title: "Planted Band (UK)",
        category: "Koncert",
        date: "2030-12-22",
        time: "20:00",
        doorsTime: "19:00",
        venue: "RUST",
        address: "Guldbergsgade 8, 2200 København N",
        area: "cph",
        priceDKK: 160,
        free: false,
        priceText: "160 kr.",
        ageFrom: null,
        soldOut: null,
        cancelled: false,
        url: "https://rust.dk/#event-8001",
        ticketUrl: TICKET,
        description: "A planted text.\nMore of it.",
      },
    ]);
  });

  test("the nightclub: the doors are its start, the age stands in its text, the price is not known", async () => {
    const { out } = await run(page([{ meta: "NATKLUB", title: "RUST Natklub", start: "20301222 ", doors: "23:00 ", price: "", info: "Tickets At The Door", text: "<p>• Age: 21+</p>" }]), PERIOD);
    expect(out.events[0]).toMatchObject({ category: "NATKLUB", time: "23:00", doorsTime: "23:00", ageFrom: 21, priceDKK: null, free: null, priceText: "Tickets At The Door", ticketUrl: null });
  });

  test("Conga is free, and opens when its timetable says", async () => {
    const { out } = await run(page([{ meta: "CONGA", start: "20301222 ", doors: " ", price: "", info: "FREE @ CONGA", text: "<p>TIMETABLE<br>19:00 Conga opens<br>20:30 Music begins</p>" }]), PERIOD);
    expect(out.events[0]).toMatchObject({ time: "19:00", doorsTime: "19:00", priceDKK: 0, free: true });
  });

  test("a concert RUST holds elsewhere is at that house, not at RUST's address", async () => {
    const { out } = await run(page([{ meta: "RUST Sleeps Around - Planted Kirke" }]), PERIOD);
    expect(out.events[0]).toMatchObject({ venue: "Planted Kirke", address: null });
    expect([elsewhere("Koncert"), elsewhere(null)]).toEqual([null, null]);
  });

  test("sold out and few tickets leave the title, cancelled ones come only with --include-cancelled", async () => {
    const body = page([{ title: "A &#8211; UDSOLGT" }, { title: "B (US) &#8211; FÅ BILLETTER" }, { title: "AFLYST: C" }]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A", true, false], ["B (US)", null, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["A", true, false], ["B (US)", null, false], ["C", null, true]]);
  });

  test("soonest first, only the period's, and --query searches the title, the category and the text", async () => {
    const body = page([{ title: "Late", start: "20301223 20:00" }, { title: "Early", meta: "RUST IN PEACE", start: "20301222 19:30" }, { title: "Next year", start: "20310102 20:00" }]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["Early", "Late"]);
    expect((await run(body, { ...PERIOD, query: "peace planted" })).out.events.map((e: any) => e.title)).toEqual(["Early"]);
  });

  test("not complete: an unreadable entry of the period, the limit, and a period with today in it", async () => {
    expect((await run(page([{}, { title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { title: "", start: "20310102 20:00" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([{}, { start: "Snart" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{}, {}]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{}]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty programme is an empty list; one that is gone, or none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ start: "" }, { start: "Snart" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(startOf("20301222 20:00")).toEqual({ date: "2030-12-22", time: "20:00" });
  expect(startOf("20301222 ")).toEqual({ date: "2030-12-22", time: null });
  expect([startOf("20300230 20:00"), startOf(null)]).toEqual([null, null]);
  expect(statusOf("Planted – EKSTRAKONCERT")).toEqual({ title: "Planted – EKSTRAKONCERT", soldOut: null, cancelled: false });
});
