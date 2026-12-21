import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { daysOf, dateOf, hoursOf, priceOf, startOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

// The site answers in Latin-1, and says so in its content-type.
const latin1 = (body: string) => new Response(Buffer.from(body, "latin1"), { headers: { "content-type": "text/html; Charset=ISO-8859-1" } });
const run = async (body: string, args: Record<string, unknown>) => {
  const f = fakeFetch(() => latin1(body));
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

type S = { id?: number; title?: string; date?: string; hours?: string; place?: string; places?: string; status?: string };
// A session on the list, as captured: the wide cells repeat what the narrow cell holds.
const session = (s: S, i: number) => {
  const info = `<span class='strong'>${s.title ?? "Gus-gus-gus - Kun onlinekøb"}</span><br/><i title='Dato' class='fa fa-calendar'></i>${s.date ?? "Søn 22. dec 2030"}<br><i title='Tidspunkt' class='fa fa-clock-o'></i>${s.hours ?? "17:00 - 18:05"}<br><i class='fa fa-map-marker'></i>${s.place ?? "Frederiksberg Svømmehal: FREDERIKSBERG KURBAD"}<br><i title='Ledige pladser' class='fa fa-check-square'></i>${s.places ?? "12 ledige pladser"}<br><i title='Pris' class='fa fa-money'></i><span class='strong'>${s.status ?? "DKK  195,00"}</span> `;
  return `<tr class='infinite-item' id='item${s.id ?? 90001 + i}'><td class='liste_wide min992 holdfarve'>&nbsp;</td>
<td class='liste_wide min992'><span class='strong'>${s.title ?? "Gus-gus-gus - Kun onlinekøb"}</span><br/>${s.date ?? "Søn 22. dec 2030"}</td>
<td class='liste_wide min992 holdinfo'>${s.place ?? "Frederiksberg Svømmehal: FREDERIKSBERG KURBAD"}<br>${s.places ?? "12 ledige pladser"}<br><span class='strong'>${s.status ?? "DKK  195,00"}</span></td>
<td class='liste_narrow'><table><tr><td><div class='hold'><div class='holdinfo'>${info}</div></div></td><td><a href='#!' onclick="sende('proc_vishold.asp','vis','1','1','', 'x')">Vis mere</a></td></tr></table></td></tr>`;
};
const page = (sessions: S[], start = "01-12-2030", heading = "Tider fra 1. december og 30 dage frem.") => `<!DOCTYPE html><html><head>
<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"><meta property="og:title" content="Kurbad (65 minutter) med 3 saunagus" /></head>
<body><form id="multiform" name="multiform" method="post"><input type="text" name="dato" id="dato" value='${start}'></form>
<section id="content"><div class='boxmain'><h1 class='nostyle'>${heading}</h1></div><table class='table liste'><tbody class='infinite-container waypoint'>
<tr class='infinite-item row-divider'><td colspan='5'><span class='white strong'>Søndag 22. december 2030</span></td></tr><tr class='norow infinite-item'></tr>
${sessions.map(session).join("\n")}</tbody></table></section></body></html>`;
const PERIOD = { from: "2030-12-02", to: "2030-12-30" };
const LIST = "https://frederiksbergbadene.halbooking.dk/newlook/proc_liste.asp?type=266";

describe("event list", () => {
  test("reads a session into a row with one load of the list, saying what it is, from Latin-1", async () => {
    const { out, calls } = await run(page([{ id: 98682 }]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", LIST]]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "98682",
        title: "Gus-gus-gus",
        date: "2030-12-22",
        time: "17:00",
        endTime: "18:05",
        venue: "Frederiksberg Svømmehal",
        address: "Helgesvej 29, 2000 Frederiksberg",
        area: "cph",
        priceDKK: 195,
        free: false,
        priceText: "DKK 195,00",
        soldOut: null,
        cancelled: false,
        url: "https://frederiksbergbadene.frederiksberg.dk/frederiksberg-svoemmehal/frederiksberg-kurbad/gus-gus-gus",
        ticketUrl: LIST,
        description: "Kurbad (65 minutter) med 3 saunagus. Kun onlinekøb. 12 ledige pladser.",
      },
    ]);
  });

  test("two sessions on one day are two rows, soonest first, only the period's", async () => {
    const { out } = await run(page([{ id: 2, hours: "19:30 - 20:35" }, { id: 1 }, { id: 3, date: "Man 23. dec 2030" }, { id: 4, date: "Ons 1. jan 2031" }]), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([["1", "2030-12-22", "17:00"], ["2", "2030-12-22", "19:30"], ["3", "2030-12-23", "17:00"]]);
  });

  test("a full session is sold out; a cancelled one only with --include-cancelled; one that has begun has no price", async () => {
    const body = page([
      { id: 1, places: "0 ledige pladser" },
      { id: 2, status: "Udsolgt" },
      { id: 3, status: "Aflyst" },
      { id: 4, status: "Tiden er startet" },
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.soldOut, e.cancelled])).toEqual([["1", true, false], ["2", true, false], ["4", null, false]]);
    expect(out.events[2]).toMatchObject({ priceDKK: null, free: null, priceText: null });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events.find((e: any) => e.id === "3")).toMatchObject({ cancelled: true });
  });

  test("sessions only for members or subscribers are left out", async () => {
    const { out } = await run(page([{ id: 1 }, { id: 2, title: "Gus-gus-gus - Kun for medlemmer" }, { id: 3, title: "Abonnementsgus" }]), PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["1"]);
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
  });

  test("Flintholm keeps its own address; a place the CLI does not know keeps its name and no address", async () => {
    const { out } = await run(page([{ id: 1, place: "Flintholm Svømmehal: KURBAD" }, { id: 2, place: "Planted Bad: SAUNA" }]), PERIOD);
    expect(out.events.map((e: any) => [e.venue, e.address])).toEqual([["Flintholm Svømmehal", "Bernhard Bangs Alle 41, 2000 Frederiksberg"], ["Planted Bad", null]]);
  });

  test("--query searches the title and the text", async () => {
    const body = page([{ id: 1 }, { id: 2, title: "Aftenbad" }]);
    expect((await run(body, { ...PERIOD, query: "SAUNAGUS gus-gus" })).out.events.map((e: any) => e.id)).toEqual(["1"]);
  });

  test("not complete: a session of the period that cannot be read, the limit, today, and days past the list's end", async () => {
    expect((await run(page([{ id: 1 }, { id: 2, title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{ id: 1 }, { id: 2, date: "Snart" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one dated outside the period says nothing about it
    expect((await run(page([{ id: 1 }, { id: 2, title: "", date: "Ons 1. jan 2031" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([{ id: 1 }, { id: 2 }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{ id: 1 }]), { to: "2030-12-30" })).out).toMatchObject({ total: 1, complete: false });
    // the list runs from 1 December and 30 days on: 30 December is its last whole day
    expect((await run(page([{ id: 1 }]), { from: "2030-12-02", to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    // a list that starts after --from, or does not say how far it reaches
    expect((await run(page([{ id: 1 }], "05-12-2030"), PERIOD)).out).toMatchObject({ complete: false });
    expect((await run(page([{ id: 1 }], "01-12-2030", "Tider"), PERIOD)).out).toMatchObject({ complete: false });
    // a list whose infinite scroll has another page to load
    const paged = page([{ id: 1 }]).replace("</tbody></table>", "</tbody></table><a class='infinite-more-link' href='proc_liste.asp?type=266&side=2'>Flere</a>");
    expect((await run(paged, PERIOD)).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty list is an empty list; another page, or sessions none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!DOCTYPE html><html><body><p>Ny side</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ date: "22-12-2030" }, { title: "" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("dates, the list's first day and reach, hours and prices", () => {
    expect([dateOf("Søn 3. jan 2031"), dateOf("Mandag 21. december 2026"), dateOf("Man 30. feb 2030"), dateOf("Snart"), dateOf(null)]).toEqual(["2031-01-03", "2026-12-21", null, null, null]);
    expect([startOf("21-12-2026"), startOf("2026-12-21"), startOf(null)]).toEqual(["2026-12-21", null, null]);
    expect([daysOf("Tider fra 21. december og 30 dage frem."), daysOf("Tider")]).toEqual([30, null]);
    expect(hoursOf("17:00 - 18:05")).toEqual({ time: "17:00", endTime: "18:05" });
    expect(hoursOf("9.30")).toEqual({ time: "09:30", endTime: null });
    expect(hoursOf("Hele dagen")).toEqual({ time: null, endTime: null });
    expect([priceOf("DKK  195,00"), priceOf("DKK 1.250,50"), priceOf("DKK 0,00"), priceOf("Tiden er startet")]).toEqual([195, 1250.5, 0, null]);
  });
});
