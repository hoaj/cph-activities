import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dateOf, hoursOf, moreQuery, priceOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const UA = "cph-activities (+https://github.com/hoaj/cph-activities)";
const LIST = "https://dgi-byen.halbooking.dk/newlook/proc_liste.asp";
const MORE = "proc_liste.asp?liste=liste1&amp;dato=02-01-2031&amp;forrigetype=230&amp;seson=0&amp;scroll=0";

type H = { id?: number | string; title?: string; date?: string; hours?: string; place?: string; who?: string | null; status?: string; price?: string | null };
// One hold as the list draws it: three times, the narrow box with every value.
const hold = (h: H = {}) => {
  const title = h.title ?? "Saunagus 60 min.";
  const lines = [
    `<span class='strong'>${title}</span>`,
    `<i title='Dato' class='fa fa-calendar'></i>${h.date ?? "Søn 22. dec 2030"}`,
    `<i title='Tidspunkt' class='fa fa-clock-o'></i>${h.hours ?? "14:45 - 15:45"}`,
    `<i class='fa fa-map-marker'></i>${h.place ?? "Vandkulturhuset: Saunahuset"}`,
    ...(h.who === null ? [] : [`<i title='Instruktør' class='fa fa-user'></i>${h.who ?? "Planted Gusmester"}`]),
    `<i title='Ledige' class='fa fa-square'></i>${h.status ?? "+9 ledige pladser"}`,
    ...(h.price === null ? [] : [`<i title='Pris' class='fa fa-info-circle'></i>DKK  ${h.price ?? "200,00"} `]),
  ];
  const id = typeof h.id === "string" ? h.id : `item${h.id ?? 70001}`;
  return `<tr class='infinite-item' id='${id}'>
<td class='liste_wide min992'><span class='strong'>${title}</span><br/>${h.date ?? "Søn 22. dec 2030"}</td>
<td class='liste_medium min640 nofloat'><div><span class='strong'>${title}</span></div></td>
<td class='liste_narrow'><table><tr><td><div class='hold'>
<div class='holdinfo'>${lines.join("<br>")}</div>
</div></td><td><div class='holdknapper'><a href='#!'>Vis mere</a></div></td></tr></table></td>
</tr>`;
};
const page = (holds: string[], more: string | null = null) =>
  `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head><body>
<table class='table liste'><tbody class='infinite-container waypoint'><tr class='infinite-item row-divider'><td colspan='5'><span class='white strong'>Søndag 22. december 2030</span></td></tr>
${holds.join("\n")}</tbody></table>${more ? `<a class='infinite-more-link hidden-print' href='${more}'></a>` : ""}</body></html>`;

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
/** The site: the pages in the order they are asked for. */
const run = async (pages: string[] | string, args: Record<string, unknown>) => {
  const list = Array.isArray(pages) ? pages : [pages];
  const f = fakeFetch(() => html(list[f.calls.length - 1]!));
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
  test("reads a saunagus into a row with one request for the category's list, with the honest user-agent and no cookie", async () => {
    const { out, calls } = await run(page([hold()]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", `${LIST}?kategori=508`]]);
    expect(calls[0]!.headers["user-agent"]).toBe(UA);
    expect(calls[0]!.headers.cookie).toBeUndefined();
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "70001",
        title: "Saunagus 60 min.",
        date: "2030-12-22",
        time: "14:45",
        endTime: "15:45",
        venue: "DGI Byen",
        address: "Tietgensgade 65, 1704 København V",
        area: "cph",
        priceDKK: 200,
        free: false,
        priceText: "200 kr. inkl. adgang til Vandkulturhuset",
        soldOut: null,
        cancelled: false,
        url: "https://dgi-byen.halbooking.dk/newlook/proc_vishold.asp?hold=70001",
        ticketUrl: "https://dgi-byen.halbooking.dk/newlook/proc_vishold.asp?hold=70001",
        description: "Vandkulturhuset: Saunahuset. Gusmester: Planted Gusmester",
      },
    ]);
  });

  test("two holds on one day are two rows, soonest first, only the period's", async () => {
    const body = page([hold({ id: 2, hours: "16:30 - 17:10" }), hold({ id: 1 }), hold({ id: 3, date: "Man 23. dec 2030" }), hold({ id: 4, date: "Tor 2. jan 2031" })]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time, e.endTime])).toEqual([
      ["1", "2030-12-22", "14:45", "15:45"],
      ["2", "2030-12-22", "16:30", "17:10"],
      ["3", "2030-12-23", "14:45", "15:45"],
    ]);
  });

  test("a hold with no gusmester and no sign-up needed (Copenhagen Yoga - Saunagus) has no gusmester in its description", async () => {
    const { out } = await run(page([hold({ title: "Copenhagen Yoga - Saunagus", who: null, status: "Tilmelding ikke nødvendig" })]), PERIOD);
    expect(out.events).toMatchObject([{ title: "Copenhagen Yoga - Saunagus", priceDKK: 200, soldOut: null, description: "Vandkulturhuset: Saunahuset" }]);
  });

  test("a full class is sold out with the price of its length; an event's price is the one shown; a cancelled one only with --include-cancelled", async () => {
    const body = page([
      hold({ id: 1, title: "Saunagus 80 min.", status: "Optaget, også på venteliste", price: null }),
      hold({ id: 2, title: "Nytårs Saunagus - Planted", price: "279,00" }),
      hold({ id: 3, title: "Planted gus", status: "Optaget - 1 på venteliste", price: null, who: null }),
      hold({ id: 4, title: "Saunagus 40 min. - AFLYST" }),
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.priceDKK, e.free, e.soldOut, e.description])).toEqual([
      ["1", 250, false, true, "Vandkulturhuset: Saunahuset. Gusmester: Planted Gusmester"],
      ["2", 279, false, null, "Vandkulturhuset: Saunahuset. Gusmester: Planted Gusmester"],
      ["3", null, null, true, "Vandkulturhuset: Saunahuset"],
    ]);
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[3]).toMatchObject({ id: "4", cancelled: true });
  });

  test("a hold only for members is left out", async () => {
    const { out } = await run(page([hold({ id: 1 }), hold({ id: 2, title: "Saunagus - kun for medlemmer" }), hold({ id: 3, status: "Kræver medlemskab" })]), PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["1"]);
    expect(out).toMatchObject({ total: 1, complete: true });
  });

  test("the next page is the link's query with the category again, read only while the period goes on", async () => {
    const pages = [page([hold({ id: 1, date: "Tor 2. jan 2031" })], MORE), page([hold({ id: 1, date: "Tor 2. jan 2031" }), hold({ id: 2, date: "Fre 3. jan 2031" })])];
    const { out, calls } = await run(pages, { from: "2031-01-01", to: "2031-01-03" });
    expect(calls.map((c) => c.url)).toEqual([`${LIST}?kategori=508`, `${LIST}?kategori=508&liste=liste1&dato=02-01-2031&forrigetype=230&seson=0&scroll=0`]);
    expect(out).toMatchObject({ total: 2, complete: true });
    // a page that ends after the period needs no next one
    expect((await run([page([hold({ id: 1, date: "Tor 2. jan 2031" }), hold({ id: 3, date: "Lør 4. jan 2031" })], MORE)], { from: "2031-01-01", to: "2031-01-03" })).calls).toHaveLength(1);
  });

  test("--query searches the title, the place and the gusmester", async () => {
    const body = page([hold({ id: 1, who: "Anna Planted" }), hold({ id: 2, title: "Nytårs Saunagus" })]);
    expect((await run(body, { ...PERIOD, query: "anna" })).out.events.map((e: any) => e.id)).toEqual(["1"]);
    expect((await run(body, { ...PERIOD, query: "NYTÅRS" })).out.events.map((e: any) => e.id)).toEqual(["2"]);
  });

  test("not complete: a hold of the period that cannot be read, the limit, a period with today in it, paging that stopped", async () => {
    expect((await run(page([hold({ id: 1 }), hold({ id: 2, hours: "Snart" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([hold({ id: 1 }), hold({ id: "x", date: "Man 23. dec 2030" })]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([hold({ id: 1 }), hold({ id: 2, hours: "Snart", date: "Tor 2. jan 2031" })]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([hold({ id: 1 }), hold({ id: 2 })]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([hold()]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    // two pages that end inside the period, the third left unread
    const more = page([hold({ id: 1 })], MORE.replace("02-01-2031", "22-12-2030"));
    const { out, calls } = await run([more, page([hold({ id: 2, date: "Man 23. dec 2030" })], MORE)], PERIOD);
    expect(calls).toHaveLength(2);
    expect(out).toMatchObject({ total: 2, complete: false });
    // a next page that starts before the first one ended is no next page of it
    const back = await run([page([hold({ id: 1, date: "Man 23. dec 2030" })], MORE), page([hold({ id: 2, date: "Søn 22. dec 2030" })])], PERIOD);
    expect(back.out).toMatchObject({ total: 2, complete: false });
  });

  test("an empty list is an empty list; a page of another shape is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<html><body><p>Planted</p></body></html>", PERIOD))).kind).toBe("drift");
    // no hold readable, none a saunagus (the category no longer filters), a next-page link of another shape
    expect((await failure(run(page([hold({ hours: "Snart" })]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([hold({ title: "Crawl for voksne", place: "Vandkulturhuset: Bassin" })]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([hold()], "proc_side.asp?id=1"), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    const { calls } = await run(page([]), PERIOD);
    expect(calls.length).toBeGreaterThan(0);
    const f = fakeFetch(() => html(page([])));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const e = await failure(eventList.run((eventList.args as any).parse({ from: "2030-12-02", to: "2030-12-01" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} }));
    expect(e.kind).toBe("input");
    expect(f.calls).toEqual([]);
  });
});

describe("helpers", () => {
  test("dates, hours and the next-page link", () => {
    expect([dateOf("Man 28. dec 2026"), dateOf("Lør 2. jan 2027"), dateOf("Søn 30. feb 2030"), dateOf("28-12-2026"), dateOf(null)]).toEqual(["2026-12-28", "2027-01-02", null, null, null]);
    expect(hoursOf("14:45 - 15:45")).toEqual({ time: "14:45", endTime: "15:45" });
    expect(hoursOf("7.15-7.55")).toEqual({ time: "07:15", endTime: "07:55" });
    expect(hoursOf("Hele dagen")).toEqual({ time: null, endTime: null });
    expect(moreQuery("proc_liste.asp?liste=liste1&dato=18-01-2027&forrigetype=230&seson=0&scroll=0")).toEqual({ liste: "liste1", dato: "18-01-2027", forrigetype: "230", seson: "0", scroll: "0" });
    expect(moreQuery("proc_liste.asp?liste=liste1&dato=18-01-2027&forrigetype=230&seson=0&scroll=0&kunde=1")).toBe(null);
    expect(moreQuery("proc_liste.asp?dato=18-01-2027")).toBe(null);
  });

  test("a price: the one shown, else a regular class's by its length; never free", () => {
    expect(priceOf("Saunagus 40 min. - Morgenfrisk", null)).toEqual({ priceDKK: 150, free: false, priceText: "150 kr. inkl. adgang til Vandkulturhuset" });
    expect(priceOf("Saunagus 80 min.", undefined)).toMatchObject({ priceDKK: 250 });
    expect(priceOf("Copenhagen Yoga - Saunagus", "DKK 200,00")).toMatchObject({ priceDKK: 200, free: false });
    expect(priceOf("Copenhagen Yoga - Saunagus", null)).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf("Saunagus 90 min.", null)).toMatchObject({ priceDKK: null });
    expect(priceOf("Planted", "DKK 1.250,00")).toMatchObject({ priceDKK: 1250 });
  });
});
