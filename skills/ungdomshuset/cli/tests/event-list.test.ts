import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { arrayAt, flightOf, placeOf, priceOf, signUpOf, startOf, statusOf } from "../src/lib/events";
import site from "../src/site";
import { failure, fakeFetch, html, json, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const TYPES = [
  { _id: "type-concerts", name: "Koncerter", sortOrder: 1 },
  { _id: "type-kitchen", name: "Folkekøkken", sortOrder: 4 },
];
type E = { id?: string; title?: unknown; date?: string; place?: string | null; price?: string | null; type?: string | null; intro?: string[]; link?: string };
// A calendar item in the page's data, as captured.
const item = (e: E = {}) => ({
  _id: `doc-${e.id ?? "1001"}`,
  artists: [{ _key: "a1", _type: "artist", name: "PLANTED BAND", origin: "KBH" }],
  content: null,
  date: e.date ?? "lørdag 21. dec. 2030 kl. 20:00",
  event_type: e.type === null ? null : { _ref: e.type ?? "type-concerts", _type: "reference" },
  image: { _type: "image", asset: { _ref: "image-x", _type: "reference" } },
  introduction: (e.intro ?? ["PLANTED BAND", "", "Fast and loud"]).map((text, i) => ({
    _key: `b${i}`,
    _type: "block",
    children: [{ _key: `s${i}`, _type: "span", marks: [], text }],
    markDefs: i === 0 && e.link ? [{ _key: "l", _type: "link", href: e.link }] : [],
    style: "normal",
  })),
  outro: null,
  place: e.place === undefined ? "Salen " : e.place,
  price: e.price === undefined ? "60 DKK" : e.price,
  slug: { _type: "slug", current: `kalender/${e.id ?? "1001"}` },
  title: e.title ?? "PLANTED RELEASE",
});
const push = (s: string) => `<script>self.__next_f.push(${JSON.stringify([1, s])})</script>`;
// The front page: the calendar list is in the data its scripts stream, split over two of them.
const page = (events: unknown[], types: unknown = TYPES) => {
  const props = JSON.stringify({ events, eventTypes: types, children: "$L18" });
  const flight = `0:["$","$L5",null,{"buildId":"x"}]\n7:["$","div",null,{"children":[["$","$L17",null,${props}]]}]\n`;
  const half = Math.floor(flight.length / 2);
  return `<!DOCTYPE html><html><head><script src="/_next/static/chunks/main.js" async=""></script></head><body><h2>Næste show</h2><script>(self.__next_f=self.__next_f||[]).push([0]);self.__next_f.push([2,null])</script>${push(flight.slice(0, half))}${push(flight.slice(half))}</body></html>`;
};
const run = async (body: string | Response, args: Record<string, unknown>) => {
  const f = fakeFetch(() => (typeof body === "string" ? html(body) : body));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const PERIOD = { from: "2030-12-15", to: "2030-12-31" };

describe("event list", () => {
  test("reads a calendar item into a row with one request for the front page", async () => {
    const { out, calls } = await run(page([item()]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://www.ungdomshuset.dk/"]]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "1001",
        title: "PLANTED RELEASE",
        category: "Koncerter",
        date: "2030-12-21",
        time: "20:00",
        endTime: null,
        venue: "Ungdomshuset",
        room: "Salen",
        address: "Dortheavej 61, 2400 København NV",
        area: "cph",
        priceDKK: 60,
        free: false,
        priceText: "60 DKK",
        soldOut: null,
        cancelled: false,
        url: "https://www.ungdomshuset.dk/kalender/1001",
        ticketUrl: null,
        description: "PLANTED BAND\nFast and loud",
      },
    ]);
  });

  test("two items on one day are two rows, soonest first, only the period's", async () => {
    const body = page([
      item({ id: "2", date: "lørdag 21. dec. 2030 kl. 23:15" }),
      item(),
      item({ id: "3", date: "fredag 3. jan. 2031 kl. 19:00" }),
      item({ id: "4", date: "søndag 15. dec. 2030 kl. 16:00", type: "type-kitchen", title: "FOLKEKØKKEN", price: "Gratis" }),
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time, e.category])).toEqual([
      ["4", "2030-12-15", "16:00", "Folkekøkken"],
      ["1001", "2030-12-21", "20:00", "Koncerter"],
      ["2", "2030-12-21", "23:15", "Koncerter"],
    ]);
    expect(out.events[0]).toMatchObject({ priceDKK: 0, free: true });
  });

  test("a day with no hour, a sign-up instead of a price, a ticket link in the text, a place outside the house", async () => {
    const body = page([
      item({ id: "5", date: "fredag 27. dec. 2030 kl. 00:00", price: "lanuary.dk/tilmelding", type: null, place: "Salen, Svederen" }),
      item({ id: "6", price: "70 / 200 kr (valgfri)", link: "https://billetto.dk/e/planted-1" }),
      item({ id: "7", place: "A PLACE ON NØRREBRO, TBA", price: null, type: "type-unknown" }),
    ]);
    const { out } = await run(body, PERIOD);
    const byId = Object.fromEntries(out.events.map((e: any) => [e.id, e]));
    expect(byId["5"]).toMatchObject({ time: null, category: null, priceDKK: null, free: null, priceText: null, ticketUrl: "https://lanuary.dk/tilmelding", venue: "Ungdomshuset", room: "Salen, Svederen" });
    expect(byId["6"]).toMatchObject({ priceDKK: null, free: null, priceText: "70 / 200 kr (valgfri)", ticketUrl: "https://billetto.dk/e/planted-1" });
    expect(byId["7"]).toMatchObject({ venue: "A PLACE ON NØRREBRO, TBA", room: null, address: null, priceText: null, category: null });
  });

  test("a sold-out item; a cancelled one only with --include-cancelled", async () => {
    const body = page([item({ title: "PLANTED RELEASE - UDSOLGT" }), item({ id: "8", title: "AFLYST: PLANTED NIGHT" })]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.title, e.soldOut, e.cancelled])).toEqual([["PLANTED RELEASE", true, false]]);
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ id: "8", title: "PLANTED NIGHT", cancelled: true });
  });

  test("--query searches the title, the event type and the text", async () => {
    const body = page([item({ id: "1", intro: ["Crust from Malmö"] }), item({ id: "2", type: "type-kitchen", title: "SPIS", intro: [] })]);
    expect((await run(body, { ...PERIOD, query: "MALMO crust" })).out.events.map((e: any) => e.id)).toEqual(["1"]);
    expect((await run(body, { ...PERIOD, query: "folkekøkken" })).out.events.map((e: any) => e.id)).toEqual(["2"]);
  });

  test("not complete: an item of the period that cannot be read, the limit, and a period with today in it", async () => {
    expect((await run(page([item(), item({ id: "2", title: "" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([item(), item({ id: "2", date: "snart" })]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // an unreadable item dated outside the period says nothing about it
    expect((await run(page([item(), item({ id: "2", title: "", date: "fredag 3. jan. 2031 kl. 19:00" })]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([item(), item({ id: "2" })]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([item()]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty calendar is an empty list; a page of another shape, or items none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run(`<!DOCTYPE html><html><body>${push('0:["$","div",null,{}]\n')}</body></html>`, PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([item({ title: 42 })]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([item({ date: "2030-12-21T19:00:00Z" })]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(json({ events: [] }), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("the page's data, joined from its scripts", () => {
    const flight = flightOf(["", "(self.__next_f=self.__next_f||[]).push([0])", 'self.__next_f.push([1,"a:{\\"x\\":[1,"])', 'self.__next_f.push([1,"[2,\\"]\\"]]}\\n"])', "self.__next_f.push([2,null])"]);
    expect(flight).toBe('a:{"x":[1,[2,"]"]]}\n');
    expect(arrayAt(flight, "x")).toEqual([1, [2, "]"]]);
    expect(arrayAt(flight, "y")).toBeUndefined();
  });

  test("dates and starts, in the page's own words", () => {
    expect(startOf("lørdag 26. dec. 2026 kl. 20:00")).toEqual({ date: "2026-12-26", time: "20:00" });
    expect(startOf("lørdag 8. maj 2027 kl. 23:15")).toEqual({ date: "2027-05-08", time: "23:15" });
    expect(startOf("fredag 22. jan. 2027 kl. 00:00")).toEqual({ date: "2027-01-22", time: null });
    expect(startOf("mandag 1. mar. 2027 kl. 18:30")).toEqual({ date: "2027-03-01", time: "18:30" });
    expect([startOf("31. feb. 2027 kl. 20:00"), startOf("26. foo. 2026"), startOf(null)]).toEqual([null, null, null]);
  });

  test("prices: one amount, free only for what is open to all, a sign-up is no price", () => {
    expect(priceOf("80DKK (NOTAFLOK)")).toEqual({ priceDKK: 80, free: false, priceText: "80DKK (NOTAFLOK)" });
    expect(priceOf("50kr")).toMatchObject({ priceDKK: 50, free: false });
    expect(priceOf("80")).toMatchObject({ priceDKK: 80, free: false });
    expect(priceOf("Gratis")).toEqual({ priceDKK: 0, free: true, priceText: "Gratis" });
    expect(priceOf("Gratis for medlemmer")).toMatchObject({ priceDKK: null, free: null });
    expect(priceOf("ONLINE + DOOR: SEE BELOW")).toEqual({ priceDKK: null, free: null, priceText: "ONLINE + DOOR: SEE BELOW" });
    expect(priceOf("lanuary.dk/tilmelding")).toEqual({ priceDKK: null, free: null, priceText: null });
    expect([signUpOf("lanuary.dk/tilmelding"), signUpOf("https://x.dk/a"), signUpOf("60 DKK")]).toEqual(["https://lanuary.dk/tilmelding", "https://x.dk/a", null]);
  });

  test("rooms of the house, and other places", () => {
    expect(placeOf("Dödsmaskinen")).toMatchObject({ venue: "Ungdomshuset", room: "Dödsmaskinen" });
    expect(placeOf("Caféen + Salen")).toMatchObject({ venue: "Ungdomshuset", address: "Dortheavej 61, 2400 København NV" });
    expect(placeOf(null)).toEqual({ venue: "Ungdomshuset", room: null, address: "Dortheavej 61, 2400 København NV" });
    expect(placeOf("Folkets Park")).toEqual({ venue: "Folkets Park", room: null, address: null });
    // the house's own rooms however spelt, and places outside it, from its calendar since 2019
    for (const room of ["Krea", "Kitchen", "Køkkenet", "Cafe/bookcafe", "Whole House", "Begge Sale", "Store Sal", "Dødsmaksinen", "OVERALT!!!!", "Ungeren og Biblioteket"])
      expect(placeOf(room)).toMatchObject({ venue: "Ungdomshuset", room, address: "Dortheavej 61, 2400 København NV" });
    for (const place of ["Blågårdsplads", "DEN RØDE PLADS", "Bispebjerg", "TBA", "Pladsen"]) expect(placeOf(place)).toMatchObject({ venue: place, address: null });
  });

  test("status words", () => {
    expect(statusOf("AFLYST THE BAND")).toEqual({ title: "THE BAND", soldOut: null, cancelled: true });
    expect(statusOf("The Band (sold out)")).toEqual({ title: "The Band", soldOut: true, cancelled: false });
    expect(statusOf("“S.H.A.R.P.ENING FOREVER”\n\nS.H.A.R.P. SKAPUNK NIGHT\n")).toEqual({ title: "“S.H.A.R.P.ENING FOREVER” S.H.A.R.P. SKAPUNK NIGHT", soldOut: null, cancelled: false });
  });

  test("the house's own ways of writing a cancelled item (its calendar since 2021)", () => {
    const off = (raw: string, price?: string) => statusOf(raw, price);
    expect(off("!!AFLYST!!\n\nANARCHY GOES INDY")).toEqual({ title: "ANARCHY GOES INDY", soldOut: null, cancelled: true });
    expect(off("**AFLYST**\n'ses i ungeren skat!' - UNGDOMSHUSETS 17 ÅRS FØDSELSDAG")).toMatchObject({ title: "'ses i ungeren skat!' - UNGDOMSHUSETS 17 ÅRS FØDSELSDAG", cancelled: true });
    expect(off("!!AFLYST OG FLYTTET!! STØTTEFEST FOR INTERNATIONALT FORUM ")).toMatchObject({ title: "STØTTEFEST FOR INTERNATIONALT FORUM", cancelled: true });
    expect(off("/// AFLYST ///\nCHRISTMAS BLOOD 2022")).toMatchObject({ title: "CHRISTMAS BLOOD 2022", cancelled: true });
    expect(off("---UDSKUDT - Ny dato kommer snart---\nSOLBRUD\n---POSTPONED - New date announcement soon---")).toMatchObject({ title: "SOLBRUD", cancelled: true });
    expect(off("CANCELLED \nCrisis Mirror concert:\nROAD TO REMBETIKO")).toMatchObject({ title: "Crisis Mirror concert: ROAD TO REMBETIKO", cancelled: true });
    expect(off("RECLAIM POWER PARTY!\ni salen\n!!! AFLYST !!!")).toMatchObject({ title: "RECLAIM POWER PARTY! i salen", cancelled: true });
    expect(off("Gallamiddag", "CANCELLED/AFLYST!")).toMatchObject({ title: "Gallamiddag", cancelled: true });
    expect(off("THE BAND", "UDSOLGT")).toMatchObject({ title: "THE BAND", soldOut: true, cancelled: false });
    expect(off("Canceled")).toEqual({ title: "Canceled", soldOut: null, cancelled: true });
    expect(off("RISEN FROM THE GRAVE: UNDEAD AND UNCANCELLED!")).toMatchObject({ cancelled: false });
  });
});
