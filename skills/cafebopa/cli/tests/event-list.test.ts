import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dayOf, hoursOf, membersOnly, noEvent, priceOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => {
  home = tempHome();
  // the page's dates have no year: the weekday picks it, near today
  setSystemTime(new Date("2030-12-02T12:00:00Z"));
});
afterEach(() => {
  setSystemTime();
  home.cleanup();
});

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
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

type C = { slug?: string; title?: string; meta?: string[]; text?: string[] };
const rt = (text: string) => `<div class="framer-x1" data-framer-component-type="RichTextContainer"><p class="framer-text">${text}</p></div>`;
// The markup of a card on the events page, as captured: Framer's layers by the names its designer gave them.
const card = (c: C) => `<div class="framer-1yyfb7e"><a class="framer-vMcoi" data-framer-name="Blog Item" href="./events/${c.slug ?? "planted"}">
  <div data-framer-name="Image"><img src="https://framerusercontent.com/images/x.png" alt="Blog Image"></div>
  <div class="framer-69gxzv" data-framer-name="Content">${rt(c.title ?? "Planted DJ's")}
    <div class="framer-1luwaqu"><div data-framer-name="Meta">${(c.meta ?? ["2. december til 31. december, fredag og lørdag", "Kl 22 - 03"]).map((m, i) => (i ? `<div data-framer-name="Dot"></div>` : "") + rt(m)).join("")}</div></div>
    ${c.text ? rt(c.text.join('<br class="framer-text">')) : ""}
    <div data-border="true">${rt("Se begivenhed →")}</div></div></a></div>`;
// The page renders its list once for each screen size.
const page = (cards: C[]) =>
  `<!doctype html><html><body><section data-framer-name="Blog Section"><div data-framer-name="Container">${[1, 2]
    .map(() => `<div class="ssr-variant">${cards.map(card).join("")}</div>`)
    .join("")}</div></section></body></html>`;
const PERIOD = { from: "2030-12-03", to: "2030-12-31" };
// 6 December 2030 is a Friday
const DJS = ["Fredag 6. december – DJ Planted – House / Disko", "Lørdag 7. december – DJ Seed – Funk/ Soul"];

describe("event list", () => {
  test("each named evening of a card's programme is a row, from one load of the events page, saying what it is", async () => {
    const { out, calls } = await run(page([{ slug: "dj-s-resten-af-%C3%A5ret", text: DJS }]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://www.cafebopa.dk/events"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 2, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "dj-planted-2030-12-06-2200",
      title: "DJ Planted",
      date: "2030-12-06",
      time: "22:00",
      endTime: "03:00",
      venue: "Café Bopa",
      address: "Løgstørgade 8, 2100 København Ø",
      area: "cph",
      priceDKK: null,
      free: null,
      priceText: null,
      soldOut: null,
      cancelled: false,
      url: "https://www.cafebopa.dk/events/dj-s-resten-af-%C3%A5ret",
      ticketUrl: null,
      description: "House / Disko",
    });
    expect(out.events[1]).toMatchObject({ id: "dj-seed-2030-12-07-2200", title: "DJ Seed", date: "2030-12-07", description: "Funk/ Soul" });
  });

  test("the card's period is no row, nor the weekends it names without a name", async () => {
    const { out } = await run(page([{ text: DJS.slice(0, 1) }]), { from: "2030-12-13", to: "2030-12-14" });
    expect(out).toMatchObject({ total: 0, complete: true, unreadable: 0, events: [] });
  });

  test("a card with one day and no programme is a row: New Year's Eve from its year, and a night with its own hours", async () => {
    const eve = { slug: "nyt%C3%A5r", title: "Nytår på Planted", meta: ["Nytårsaften 2030/2031", "Fra 17:30 ..."], text: ["Seks retter og DJ.", "Book bord her"] };
    const band = { slug: "planted-band", title: "Planted Band", meta: ["Fredag 13. december", "21:00 – 23:30", "Entré 80 kr."] };
    const { out } = await run(page([eve, band]), PERIOD);
    expect(out.events).toMatchObject([
      { id: "planted-band-2030-12-13-2100", title: "Planted Band", date: "2030-12-13", time: "21:00", endTime: "23:30", priceDKK: 80, free: false, priceText: "Entré 80 kr.", description: null },
      { id: "nytar-pa-planted-2030-12-31-1730", title: "Nytår på Planted", date: "2030-12-31", time: "17:30", endTime: null, description: "Seks retter og DJ.\nBook bord her", url: "https://www.cafebopa.dk/events/nyt%C3%A5r" },
    ]);
  });

  test("two nights of one DJ and two names on one night are each a row, with their own hours", async () => {
    const text = ["Fredag 6. december – DJ Planted", "Lørdag 7. december – DJ Planted", "Lørdag 7. december – Planted Live – 20:00 - 21:30 – Gratis entré"];
    const { out } = await run(page([{ text }]), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime, e.free])).toEqual([
      ["dj-planted-2030-12-06-2200", "22:00", "03:00", null],
      ["planted-live-2030-12-07-2000", "20:00", "21:30", true],
      ["dj-planted-2030-12-07-2200", "22:00", "03:00", null],
    ]);
  });

  test("a line's own hours are never its name, however they are written", async () => {
    const lines = ["21 - 02 – DJ Planted", "DJ Planted – 21 - 02", "DJ Planted – 21-02", "kl. 21-02: DJ Planted"];
    for (const l of lines) {
      const { out } = await run(page([{ text: [`Fredag 6. december – ${l}`] }]), PERIOD);
      expect(out.events).toMatchObject([{ title: "DJ Planted", time: "21:00", endTime: "02:00", description: null }]);
    }
  });

  test("sold out leaves the name; cancelled ones come only with --include-cancelled", async () => {
    const text = ["Fredag 6. december – UDSOLGT – DJ Planted", "Lørdag 7. december – DJ Seed – Funk (AFLYST)"];
    const { out } = await run(page([{ text }]), PERIOD);
    expect(out.events).toMatchObject([{ title: "DJ Planted", soldOut: true, cancelled: false }]);
    const all = await run(page([{ text }]), { ...PERIOD, includeCancelled: true });
    expect(all.out.events.map((e: any) => [e.title, e.description, e.cancelled])).toEqual([
      ["DJ Planted", null, false],
      ["DJ Seed", "Funk", true],
    ]);
  });

  test("an evening only for members, or closed for a private party, is left out", async () => {
    const text = ["Fredag 6. december – Medlemsaften – DJ Planted", "Lørdag 7. december – Lukket for selskab", "Fredag 13. december – DJ Seed"];
    const { out } = await run(page([{ text }]), PERIOD);
    expect(out.events.map((e: any) => e.title)).toEqual(["DJ Seed"]);
  });

  test("soonest first, only the period's, and --query searches the name, the card's title and the text", async () => {
    const text = ["Lørdag 14. december – DJ Seed – Salsa", "Fredag 6. december – DJ Planted – House"];
    const { out } = await run(page([{ text }]), { from: "2030-12-06", to: "2030-12-13" });
    expect(out.events.map((e: any) => e.title)).toEqual(["DJ Planted"]);
    expect((await run(page([{ text }]), { ...PERIOD, query: "salsa" })).out.events.map((e: any) => e.title)).toEqual(["DJ Seed"]);
    expect((await run(page([{ text }]), { ...PERIOD, query: "planted house" })).out.events.map((e: any) => e.title)).toEqual(["DJ Planted"]);
    expect((await run(page([{ text }]), { ...PERIOD, query: "DJ'S" })).out.events.map((e: any) => e.title)).toEqual(["DJ Planted", "DJ Seed"]);
  });

  test("not complete: an unreadable line or card of the period, the limit, and a period with today in it", async () => {
    // a weekday that does not fit the date, and a line with a day and no name
    const wrong = await run(page([{ text: ["Mandag 6. december – DJ Planted", "Lørdag 7. december –", "Fredag 13. december – DJ Seed"] }]), PERIOD);
    expect(wrong.out).toMatchObject({ total: 1, complete: false, unreadable: 2 });
    // a line with a day in another period says nothing of this one; one with no date may be on any day
    expect((await run(page([{ text: ["Lørdag 7. december –"] }]), { from: "2030-12-20", to: "2030-12-31" })).out).toMatchObject({ complete: true, unreadable: 0 });
    expect((await run(page([{ text: ["Mandag 6. december – DJ Planted"] }]), { from: "2030-12-20", to: "2030-12-31" })).out).toMatchObject({ complete: false, unreadable: 1 });
    // a card with a period and no programme, or with no day at all
    expect((await run(page([{ meta: ["5. december til 20. december"], text: ["Julemarked"] }]), PERIOD)).out).toMatchObject({ complete: false, unreadable: 1 });
    expect((await run(page([{ meta: ["5. december til 20. december"] }]), { from: "2030-12-21", to: "2030-12-31" })).out).toMatchObject({ complete: true, unreadable: 0 });
    expect((await run(page([{ meta: ["Snart", "Kl 22 - 03"] }]), PERIOD)).out).toMatchObject({ complete: false, unreadable: 1 });
    expect((await run(page([{ text: DJS }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false, events: [{ title: "DJ Planted" }] });
    expect((await run(page([{ text: DJS }]), { from: "2030-12-02", to: "2030-12-31" })).out).toMatchObject({ total: 2, complete: false });
  });

  test("a line or card that names nobody, or says the café is closed, is no row and nothing missing", async () => {
    const text = ["Fredag 6. december – DJ", "Lørdag 7. december – DJ TBA", "Fredag 13. december – Lukket", "Lørdag 14. december – Ingen DJ", "Fredag 20. december – Privat fest", "Lørdag 21. december – DJ’s", "Fredag 27. december – DJ Seed"];
    const closed = { slug: "lukket", title: "Lukket juleaften", meta: ["Tirsdag 24. december"] };
    const { out } = await run(page([{ text }, closed]), PERIOD);
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
    expect(out.events.map((e: any) => e.title)).toEqual(["DJ Seed"]);
  });

  test("not complete: a weekday that fits only another year, or a line with a day in another form", async () => {
    // 7 December is a Saturday in 2030 and a Friday in 2029: the café's slip, not an evening a year ago
    expect((await run(page([{ text: ["Fredag 7. december – DJ Planted", "Fredag 13. december – DJ Seed"] }]), PERIOD)).out).toMatchObject({ total: 1, complete: false, unreadable: 1 });
    expect((await run(page([{ title: "Planted Band", meta: ["Fredag 7. december", "Kl 21"] }]), PERIOD)).out).toMatchObject({ total: 0, complete: false, unreadable: 1 });
    const forms = ["Fredag 6. december – DJ Planted", "Lør. 7. dec – DJ Seed", "Fredag 13/12 – DJ Sprout", "Fredag 20. og lørdag 21. december – DJ Root", "1. december til 31. december"];
    expect((await run(page([{ text: forms }]), PERIOD)).out).toMatchObject({ total: 1, complete: false, unreadable: 3 });
    // a line in another form on a day out of the period says nothing of it
    expect((await run(page([{ text: ["Fredag 6. december – DJ Planted", "Lør. 7. dec – DJ Seed"] }]), { from: "2030-12-20", to: "2030-12-31" })).out).toMatchObject({ complete: true, unreadable: 0 });
  });

  test("an empty list is an empty list; a page without it, or cards none of which has a title and a meta line, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ total: 0, complete: true, events: [] });
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    const bare = `<!doctype html><html><body><section data-framer-name="Blog Section"><a data-framer-name="Blog Item" href="./events/x"><p>DJ</p></a></section></body></html>`;
    expect((await failure(run(bare, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    for (const bad of [{ from: "2030-02-30" }, { from: "06-12-2030" }, { limit: 0 }]) expect(() => (eventList.args as any).parse(bad)).toThrow();
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(dayOf({ weekday: "Fredag", day: "18", month: "december" }, "2026-12-21")).toBe("2026-12-18");
  expect(dayOf({ weekday: "fredag", day: "15", month: "maj" }, "2026-12-21")).toBe("2026-05-15");
  expect(dayOf({ weekday: "Torsdag", day: "31", month: "december" }, "2026-12-21")).toBe("2026-12-31");
  expect(dayOf({ weekday: "lørdag", day: "2", month: "jan" }, "2026-12-21")).toBe("2027-01-02");
  expect(dayOf({ weekday: "mandag", day: "18", month: "december" }, "2026-12-21")).toBeNull();
  expect(dayOf({ day: "3", month: "januar" }, "2026-12-21")).toBe("2027-01-03");
  expect(dayOf({ day: "1", month: "december" }, "2026-12-21")).toBe("2026-12-01");
  expect(dayOf({ day: "31", month: "december", year: "2026" }, "2026-01-05")).toBe("2026-12-31");
  expect(dayOf({ day: "30", month: "februar" }, "2026-12-21")).toBeNull();
  expect(dayOf({ day: "3", month: "etage" }, "2026-12-21")).toBeNull();
  expect(hoursOf("Kl 22 - 03")).toEqual({ time: "22:00", endTime: "03:00" });
  expect(hoursOf("22:00 - 3:00")).toEqual({ time: "22:00", endTime: "03:00" });
  expect(hoursOf("Fra 17:30 ...")).toEqual({ time: "17:30", endTime: null });
  expect(hoursOf("2026")).toBeNull();
  expect(hoursOf("House / Disko")).toBeNull();
  expect(priceOf("Entré 50,-")).toEqual({ priceDKK: 50, free: false, priceText: "Entré 50,-" });
  expect(priceOf("Fri entré")).toEqual({ priceDKK: 0, free: true, priceText: "Fri entré" });
  expect(priceOf("Gratis med middag")).toBeNull();
  expect(priceOf("100/50 kr.")).toBeNull();
  expect(statusOf("DJ Planted – AFLYST")).toEqual({ title: "DJ Planted", soldOut: null, cancelled: true });
  expect(membersOnly("Kun for medlemmer")).toBe(true);
  expect(membersOnly("10 % rabat for medlemmer")).toBe(false);
  // a real name that only begins like one that names nothing
  for (const name of ["Private Dancer", "Ingen Nåde", "Closed Circuit", "DJ Planted"]) expect(noEvent(name)).toBe(false);
  for (const name of ["Lukket pga. jul", "Privat arrangement", "DJ annonceres senere"]) expect(noEvent(name)).toBe(true);
});
