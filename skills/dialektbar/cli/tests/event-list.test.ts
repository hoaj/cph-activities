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

type E = { id?: number | string; title?: string; start?: string; text?: string };
// A row of the events table, as captured.
const event = (e: E, i: number) => `<tr id="event-row-${e.id ?? 9000 + i}"><td><div class="date-month"><span class="date">22</span><br><span class="month">dec</span></div></td>
  <td><span class="name"><a href="https://untappd.com/venue/1/event/${e.id ?? 9000 + i}" target="_blank" rel="noopener">${e.title ?? "Planted Quiz 1"}</a></span><br>
  <span class="time"><time datetime="${e.start ?? "2030-12-17T19:30:00+01:00"}">19:30</time></span></td>
  <td class="description">${e.text ?? "Planted regler <br>Maks. 4 personer pr. hold. <br>Det koster gratis at deltage! <br>Præmier: Øl &amp; bobler"}</td></tr>`;
const page = (events: E[]) =>
  `<!doctype html><html><body><div class="ut-menu ut-menu-standard dum-menu dum-events" data-no-translation><div class="tab-content events-tab" data-tab-id="events"><table class="events-table"><tbody>${events.map(event).join("")}</tbody></table></div></div></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an event into a row with one load of the events page, saying what it is", async () => {
    const { out, calls } = await run(page([{ id: 8001 }]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://dialektbar.dk/events/"]]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "8001-2030-12-17-1930",
        title: "Planted Quiz 1",
        date: "2030-12-17",
        time: "19:30",
        endTime: null,
        venue: "Dialekt Beer Bar",
        address: "Viktoriagade 1, 1655 København V",
        area: "cph",
        priceDKK: 0,
        free: true,
        priceText: "Det koster gratis at deltage!",
        soldOut: null,
        cancelled: false,
        url: "https://dialektbar.dk/events/#event-row-8001",
        ticketUrl: null,
        description: "Planted regler\nMaks. 4 personer pr. hold.\nDet koster gratis at deltage!\nPræmier: Øl & bobler",
      },
    ]);
  });

  test("two starts are two rows, soonest first, only the period's; a start in UTC is Copenhagen time", async () => {
    const body = page([
      { id: 1, start: "2030-12-17T21:00:00+01:00" },
      { id: 1, start: "2030-12-17T19:30:00+01:00" },
      { id: 2, start: "2030-12-30T23:30:00Z" },
      { id: 3, start: "2031-01-03T19:30:00+01:00" },
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([
      ["1-2030-12-17-1930", "2030-12-17", "19:30"],
      ["1-2030-12-17-2100", "2030-12-17", "21:00"],
      ["2-2030-12-31-0030", "2030-12-31", "00:30"],
    ]);
  });

  test("a sold-out bingo with its price; a cancelled one only with --include-cancelled", async () => {
    const body = page([
      { id: 1, title: "UDSOLGT: Musikbingo", text: "Syng med! <br>Pris: 50 kr. pr. plade" },
      { id: 2, title: "Mød bryggeren – AFLYST", text: "Planted bryggeri" },
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Musikbingo", soldOut: true, priceDKK: 50, free: false, priceText: "Pris: 50 kr. pr. plade" });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ title: "Mød bryggeren", cancelled: true, priceDKK: null, free: null });
  });

  test("an evening only for members is left out; a member discount is fine", async () => {
    const body = page([
      { id: 1, title: "Ølklubben", text: "Kun for medlemmer af ølklubben" },
      { id: 2, title: "Mød bryggeren", text: "Pris: 100 kr. <br>20% rabat for medlemmer" },
      { id: 3, title: "Musikbingo", text: "Pris: 50 kr. <br>10% rabat for medlemmer af Danske Ølentusiaster" },
    ]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["Mød bryggeren", "Musikbingo"]);
  });

  test("--query searches the title and the text", async () => {
    const body = page([{ id: 1, title: "A", text: "Juleøl fra Planted Bryg" }, { id: 2, title: "B", text: "" }]);
    expect((await run(body, { ...PERIOD, query: "planted JULEØL" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: a row of the period that cannot be read, the limit, and a period with today in it", async () => {
    expect((await run(page([{ id: 1 }, { id: 2, title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{ id: 1 }, { id: 2, start: "Snart" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // a start with no offset is no moment in Copenhagen
    expect((await run(page([{ id: 1 }, { id: 2, start: "2030-12-18T19:30:00" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{ id: 1 }, { id: "x" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{ id: 1 }, { id: 2, title: "", start: "2031-01-03T19:30:00+01:00" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([{ id: 1 }, { id: 2 }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{ id: 1 }]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty table is an empty list; another page, or rows none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><p>Ingen events</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ start: "22. december" }]), PERIOD))).kind).toBe("drift");
  });

  test("the site's note that there are no upcoming events, in the table's place, is an empty list", async () => {
    const body = `<!doctype html><html><body><div class="wpb_wrapper"><p class="dum-no-events">Der er ingen kommende events lige nu – kig forbi igen snart.</p></div></body></html>`;
    expect((await run(body, PERIOD)).out).toMatchObject({ events: [], total: 0, unreadable: 0, complete: true });
  });

  test("the table wins over a note of no events before it", async () => {
    const body = page([{ id: 8001 }]).replace("<body>", `<body><p class="dum-no-events">Der er ingen kommende events lige nu</p>`);
    expect((await run(body, PERIOD)).out).toMatchObject({ total: 1 });
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a price: a labelled amount, and free only with no condition", () => {
    expect(priceOf(["Det koster gratis at deltage!"])).toEqual({ priceDKK: 0, free: true, priceText: "Det koster gratis at deltage!" });
    expect(priceOf(["Gratis adgang for medlemmer"])).toEqual({ priceDKK: null, free: null, priceText: "Gratis adgang for medlemmer" });
    expect(priceOf(["Billet: 150,-"])).toMatchObject({ priceDKK: 150, free: false });
    // a word that ends in "é"
    expect(priceOf(["Entré: 50 kr."])).toMatchObject({ priceDKK: 50, free: false });
    expect(priceOf(["Gratis entré!"])).toEqual({ priceDKK: 0, free: true, priceText: "Gratis entré!" });
    // a prize is no price
    expect(priceOf(["Vinderen får et gavekort på 200 kr."])).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf([])).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("starts and status words", () => {
    expect(startOf("2030-06-17T19:30:00+02:00")).toEqual({ date: "2030-06-17", time: "19:30" });
    expect([startOf("2030-02-30T19:30:00+01:00"), startOf(null), startOf("2030-12-17")]).toEqual([null, null, null]);
    expect(statusOf("AFLYST Musikbingo")).toEqual({ title: "Musikbingo", soldOut: null, cancelled: true });
    expect(statusOf("Musikbingo (udsolgt)")).toEqual({ title: "Musikbingo", soldOut: true, cancelled: false });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
    // moved to this day from another: it is on
    expect(statusOf("Musikbingo (udskudt fra 1. december)").cancelled).toBe(false);
    expect(statusOf("Musikbingo (udskudt)").cancelled).toBe(true);
    expect(statusOf("Musikbingo – udskudt til januar")).toEqual({ title: "Musikbingo", soldOut: null, cancelled: true });
  });
});
