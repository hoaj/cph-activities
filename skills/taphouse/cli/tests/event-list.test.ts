import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dateOf, priceOf, statusOf, timesOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html" } });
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

// The page gives no year, so the planted days are counted from today, as the command reads them.
const TODAY = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const day = (n: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const MONTHS = ["jan", "feb", "marts", "april", "maj", "juni", "juli", "aug", "sep", "okt", "nov", "dec"];
const D1 = day(20);
const D2 = day(21);
const PERIOD = { from: day(1), to: day(60) };

type C = { id?: string; title?: string; time?: string; text?: string; date?: string; weekday?: string; ticket?: string; facebook?: string | null };
// The markup of a card on the events page, as captured.
const card = (c: C, i: number) => {
  const date = c.date ?? D1;
  const d = new Date(`${date}T12:00:00Z`);
  const fb = c.facebook === undefined ? `https://www.facebook.com/events/${9000 + i}` : c.facebook;
  return `<div class="event-card" id="event-${c.id ?? `Planted${i}`}"> <div><img src="/eventImages/1.webp" class="event_thumbnail-image"></div>
  <div class="event_card-content-wrapper"> <div class="event-description_wrapper"> <div class="event-description_inner"> <div>
  <h5 style="font-size:1.6rem">${c.title ?? "Quiz på Taphouse - Planted 🍺"}</h5> <div class="text-size-small">${c.time ?? "Kl. 20.00"}</div> </div>
  <div class="event-description" style="white-space: pre-line;">${c.text ?? "A planted quiz.\n\n💰 60 kr. pr. deltager, betales ved ankomst\nVinderholdet får et gavekort på 250 kr."}</div> </div>
  <div class="event-description_fade"></div> <button class="event-description_toggle" data-label-more="Vis mere"></button> </div>
  <div class="eventButtons"> ${c.ticket ? `<a href="${c.ticket}" class="button"><div>Billetter</div></a>` : ""} ${fb ? `<a href="${fb}" class="button"><div>Facebook</div></a>` : ""} </div> </div>
  <div class="event-date_container"> <h6 class="text-align-center">${c.weekday ?? WEEKDAYS[d.getUTCDay()]}</h6> <h2>${d.getUTCDate()}<span class="text-size-medium">.</span></h2>
  <h6 class="text-align-center">${MONTHS[d.getUTCMonth()]}</h6> </div> </div>`;
};
const page = (cards: C[]) =>
  `<!DOCTYPE html><html lang="da"><body><main class="main-wrapper"><div class="section_events padding-global"><div class="container-large"><h1>Kommende events</h1>
  <div class="event_card-wrapper">${cards.map(card).join("")}</div></div></div>
  <div class="container-large"><h3>Tidligere events</h3><div class="past-events_wrapper"><div class="past-event_container"><div class="nowrap">2020-01-01</div><h5>Old</h5></div></div></div></main></body></html>`;
const TICKET = "https://dinnerbooking.example/eventbooking/event/1";

describe("event list", () => {
  test("reads a card into a row with one load of the events page, saying what it is", async () => {
    const { out, calls } = await run(page([{ id: "55kDdTHitzv", facebook: "https://www.facebook.com/events/1627391148450546" }]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://taphouse.dk/events"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: `1627391148450546-${D1}-2000`,
        title: "Quiz på Taphouse - Planted",
        date: D1,
        time: "20:00",
        endTime: null,
        venue: "Taphouse",
        address: "Lavendelstræde 15, 1462 København K",
        area: "cph",
        // the price per head, not the winners' gift card
        priceDKK: 60,
        free: false,
        priceText: "60 kr. pr. deltager",
        soldOut: null,
        cancelled: false,
        url: "https://taphouse.dk/events#event-55kDdTHitzv",
        ticketUrl: null,
        facebookUrl: "https://www.facebook.com/events/1627391148450546",
        description: "A planted quiz. 💰 60 kr. pr. deltager, betales ved ankomst Vinderholdet får et gavekort på 250 kr.",
      },
    ]);
  });

  test("a tasting with tickets and no price in its text, a card with no Facebook event, an end time, free entry", async () => {
    const body = page([
      { title: "Blindsmagning på Taphouse - Planted 🍺🙈🏆", time: "Kl. 16.00", text: "7 x 10 cl øl. Køb billet på forhånd.", ticket: TICKET },
      { id: "NoFb", date: D2, facebook: null, title: "Planted Tap Takeover", time: "Kl. 15.00 - 22.00", text: "Gratis entré, kom forbi!" },
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events).toMatchObject([
      { title: "Blindsmagning på Taphouse - Planted", time: "16:00", priceDKK: null, free: null, priceText: null, ticketUrl: TICKET, facebookUrl: "https://www.facebook.com/events/9000" },
      { id: `NoFb-${D2}-1500`, time: "15:00", endTime: "22:00", priceDKK: 0, free: true, priceText: "Gratis entré", ticketUrl: null, facebookUrl: null },
    ]);
  });

  test("two events on one day are two rows, soonest first, and --query searches the title and the text", async () => {
    const body = page([{ title: "Quiz", time: "Kl. 20.00" }, { title: "Blindsmagning", time: "Kl. 16.00", text: "Planted stout" }, { title: "Later", date: day(90) }]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.title, e.time])).toEqual([["Blindsmagning", "16:00"], ["Quiz", "20:00"]]);
    expect(new Set(out.events.map((e: any) => e.id)).size).toBe(2);
    expect((await run(body, { ...PERIOD, query: "STOUT" })).out.events.map((e: any) => e.title)).toEqual(["Blindsmagning"]);
  });

  test("sold out stays with the word left out, cancelled ones come only with --include-cancelled", async () => {
    const body = page([{ title: "A - UDSOLGT 🍺" }, { title: "AFLYST: B" }]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["A", true, false], ["B", null, true]]);
  });

  test("an event for members alone is no row", async () => {
    const body = page([{ title: "Medlemsaften: Planted" }, { title: "Planted", text: "Kun for medlemmer af ølklubben." }, { title: "Open", text: "Rabat for medlemmer, 100 kr. pr. person" }]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.title, e.priceDKK])).toEqual([["Open", 100]]);
  });

  test("not complete: an unreadable card of the period, the limit, and a period with today in it", async () => {
    expect((await run(page([{}, { title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { title: "", date: day(90) }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    // a weekday that fits the day in no year near
    expect((await run(page([{}, { date: D2, weekday: "fredagen" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{}, { date: D2 }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{ date: TODAY }]), { to: day(30) })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty list is an empty list; a page of another shape, or cards none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!DOCTYPE html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ title: "" }, { weekday: "x" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    const f = fakeFetch(() => html(page([])));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const e = await failure(eventList.run((eventList.args as any).parse({ from: "2030-12-02", to: "2030-12-01" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} }) as Promise<unknown>);
    expect(e.kind).toBe("input");
    expect(f.calls).toEqual([]);
  });
});

test("helpers", () => {
  // 21 December is a Monday in 2026 and a Tuesday in 2027
  expect(dateOf("mandag", "21.", "dec", "2026-12-21")).toBe("2026-12-21");
  expect(dateOf("søndag", "10.", "jan", "2026-12-21")).toBe("2027-01-10");
  expect(dateOf("tirsdag", "21.", "dec", "2026-12-21")).toBe("2027-12-21");
  expect(dateOf("søndag", "21.", "marts", "2026-12-21")).toBe("2027-03-21");
  expect([dateOf("mandag", "30.", "feb", "2026-12-21"), dateOf("mandag", "21.", "xyz", "2026-12-21"), dateOf(undefined, null, undefined, "2026-12-21")]).toEqual([null, null, null]);
  expect(timesOf("Kl. 20.00")).toEqual({ time: "20:00", endTime: null });
  expect(timesOf("Hele dagen")).toEqual({ time: null, endTime: null });
  expect(statusOf("ØJ-DAG PÅ TAPHOUSE 2026 🎄🍺")).toEqual({ title: "ØJ-DAG PÅ TAPHOUSE 2026", soldOut: null, cancelled: false });
  expect(priceOf("Gratis med entré til festivalen")).toEqual({ priceDKK: null, free: null, priceText: null });
  expect(priceOf("Pris: 150 kr.")).toEqual({ priceDKK: 150, free: false, priceText: "Pris: 150 kr." });
  // the tail of a bigger number, a decimal or a range is no price; free entry for members alone is not free
  for (const t of ["1.200 kr. pr. person", "49,50 kr. pr. person", "100-150 kr. pr. person", "Pris: 100-150 kr.", "Pris: 49,50 kr.", "Gratis adgang for medlemmer"])
    expect(priceOf(t)).toEqual({ priceDKK: null, free: null, priceText: null });
  expect(priceOf("- Quizstart kl. 20.00\n- 60 kr. pr. deltager").priceDKK).toBe(60);
});
