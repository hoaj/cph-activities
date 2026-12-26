import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listEvents from "../src/operations/listEvents";
import { priceOf, statusOf, ticketOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type E = { head?: string; title?: string; ticket?: string | null; text?: string | null; noContent?: boolean };
// The markup of an event on the front page, as captured: the h3 line, the title, a ticket button for a
// paid event, then the text in the next div.
const event = (e: E, i: number) => {
  const ticket = e.ticket === undefined ? null : e.ticket;
  const onclick = ticket ? `<div class="ticket ticket_top_pos" onclick="window.open('${ticket}','_blank')"></div>` : "";
  return `<div class="accordionButton ${i % 2 ? "even" : "odd"}">
    <h3>
      ${e.head ?? "22.12.2030 &#183; 20.00 &#183; Gratis"}
      ${onclick}
    </h3>
    ${e.title ?? "Stand Up Comedy &#8211; Open Mic &#8211; December 2030"}
    ${ticket ? `<div class="ticket ticket_alternate_pos" onclick="window.open('${ticket}','_blank')"></div>` : ""}
  </div>
  ${e.noContent ? "" : `<div class="accordionContent"><div class="accordionInnerContent"><div class="event_photo"></div>
    <div class="accordionText">${e.text === null ? "" : (e.text ?? "<p>Komikernes jamsession.</p><p>&nbsp;</p><p>Kom i god tid!</p>")}</div><br /><br /></div></div>`}
  <div class='horz_spacer_down'></div>`;
};
const page = (events: E[]) =>
  `<!doctype html><html><body><div class="program_top"><h2 id="program">Program</h2></div><div class="accordionWrapper">${events.map(event).join("")}<div></div></div></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler);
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

const BILLETTO = "https://billetto.dk/e/planted-koncert-billetter-1";

describe("event list", () => {
  test("reads the event into a row with one plain load of the front page", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    const u = new URL(calls[0]!.url);
    expect(u.origin + u.pathname + u.search).toBe("https://bartofcafe.dk/");
    expect(out.complete).toBe(true);
    expect(out.events).toEqual([
      {
        id: "2030-12-22-2000-stand-up-comedy-open-mic-december-2030",
        title: "Stand Up Comedy – Open Mic – December 2030",
        date: "2030-12-22",
        time: "20:00",
        venue: "Bartof Café",
        address: "Nordre Fasanvej 46, 2000 Frederiksberg",
        area: "cph",
        priceMinDKK: 0,
        priceMaxDKK: 0,
        free: true,
        priceText: "Gratis",
        soldOut: null,
        cancelled: false,
        url: "https://bartofcafe.dk/#program",
        ticketUrl: null,
        description: "Komikernes jamsession.\nKom i god tid!",
      },
    ]);
  });

  test("a paid, sold-out concert: the price, the ticket link and the status without the status in the title", async () => {
    const { out } = await run(() =>
      html(page([{ head: "09.12.2030 &#183; 20.00 &#183; 100 DKK", title: "UDSOLGT &#8211; The Planted Vibes &#8211; soul og funk", ticket: BILLETTO, text: null }])),
    );
    expect(out.events[0]).toMatchObject({
      id: "2030-12-09-2000-the-planted-vibes-soul-og-funk",
      title: "The Planted Vibes – soul og funk",
      priceMinDKK: 100,
      priceMaxDKK: 100,
      free: false,
      priceText: "100 DKK",
      soldOut: true,
      ticketUrl: BILLETTO,
      description: null,
    });
  });

  test("two starts on one day are two rows, soonest first, each with its own text", async () => {
    const { out } = await run(() =>
      html(
        page([
          { head: "06.12.2030 &#183; 20.00 &#183; 150 DKK", title: "Evening", text: "<p>Late</p>" },
          { head: "06.12.2030 &#183; 15.00 &#183; 100 DKK", title: "Matinee", text: "<p>Early</p>" },
        ]),
      ),
    );
    expect(out.events.map((e: any) => [e.title, e.time, e.description])).toEqual([
      ["Matinee", "15:00", "Early"],
      ["Evening", "20:00", "Late"],
    ]);
  });

  test("one odd event is counted, the others still come back, and the answer is not complete", async () => {
    const { out } = await run(() => html(page([{}, { head: "Snart &#183; 20.00", title: "Planted" }])));
    expect(out.total).toBe(1);
    expect(out.unreadable).toBe(1);
    expect(out.complete).toBe(false);
  });

  test("more rows than --limit is not complete", async () => {
    const { out } = await run(() => html(page([{}, { head: "23.12.2030 &#183; 20.00 &#183; Gratis" }])), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("a period that starts before today is not complete: the page keeps only the latest past events", async () => {
    const { out } = await run(() => html(page([{ head: "22.12.2020 &#183; 20.00 &#183; Gratis" }])), { from: "2020-12-01", to: "2020-12-31" });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("cancelled events come only with --include-cancelled", async () => {
    const events = [{ title: "AFLYST &#8211; Planted koncert" }];
    expect((await run(() => html(page(events)))).out.events).toEqual([]);
    const { out } = await run(() => html(page(events)), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true });
    expect(out.events[0]).toMatchObject({ title: "Planted koncert", cancelled: true });
  });

  test("--query searches the title and the text", async () => {
    const events = [{ title: "Jazz aften", text: "<p>Swing</p>" }, { head: "23.12.2030 &#183; 20.00 &#183; Gratis" }];
    const { out } = await run(() => html(page(events)), { from: "2030-12-01", to: "2030-12-31", query: "swing" });
    expect(out.events.map((e: any) => e.title)).toEqual(["Jazz aften"]);
  });

  test("no event in the period is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([{}])), { from: "2031-01-01" });
    expect(out.total).toBe(0);
    expect(out.events).toEqual([]);
    expect(out.complete).toBe(true);
  });

  test("a page with no programme is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>New design</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("an empty programme is an empty, complete list, not Drift", async () => {
    const { out } = await run(() => html(page([])));
    expect(out.events).toEqual([]);
    expect(out.complete).toBe(true);
  });

  test("a programme whose entries are all unreadable is Drift", async () => {
    const e = await failure(run(() => html(page([{ head: "Snart", title: "Planted" }, { head: "Lukket", title: "Planted" }]))));
    expect(e.kind).toBe("drift");
  });

  test("an unreadable entry dated outside the period leaves the period complete", async () => {
    const { out } = await run(() => html(page([{}, { head: "24.01.2031", title: "" }])), { from: "2030-12-22" });
    expect(out.events).toHaveLength(1);
    expect(out.unreadable).toBe(0);
    expect(out.complete).toBe(true);
  });

  test("an entry whose date cannot be read counts on every day, one dated in the period too", async () => {
    expect((await run(() => html(page([{}, { head: "Lukket 24.-26.12", title: "Juleferie" }])), { from: "2030-12-22" })).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(() => html(page([{}, { head: "22.12.2030", title: "" }])), { from: "2030-12-22" })).out).toMatchObject({ unreadable: 1, complete: false });
  });

  test("the heading's parts are read by what they are, not where they stand", async () => {
    const at = async (head: string) => (await run(() => html(page([{ head }])))).out.events[0];
    expect(await at("22.12.2030 &#183; Gratis")).toMatchObject({ date: "2030-12-22", time: null, free: true, priceText: "Gratis" });
    expect(await at("22.12.2030 &#183; kl. 20.00 &#183; 100 kr.")).toMatchObject({ time: "20:00", priceMinDKK: 100, free: false });
    expect(await at("22.12.2030 &#183; 20.00-23.00 &#183; Gratis")).toMatchObject({ time: "20:00", free: true });
    expect(await at("20.00 &#183; 22.12.2030")).toMatchObject({ date: "2030-12-22", time: "20:00", priceText: null });
  });

  test("status words after the title or in the heading count too, and leave the title", async () => {
    const at = async (e: E) => (await run(() => html(page([e])), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true })).out.events[0];
    expect(await at({ title: "Planted Trio &#8211; AFLYST" })).toMatchObject({ title: "Planted Trio", cancelled: true });
    expect(await at({ title: "Planted Trio (UDSOLGT)" })).toMatchObject({ title: "Planted Trio", soldOut: true });
    expect(await at({ head: "22.12.2030 &#183; 20.00 &#183; 100 DKK &#183; UDSOLGT", title: "Planted Trio" })).toMatchObject({ soldOut: true, priceText: "100 DKK", priceMinDKK: 100 });
    expect(await at({ head: "22.12.2030 &#183; 20.00 &#183; AFLYST", title: "Planted Trio" })).toMatchObject({ cancelled: true, priceText: null });
  });

  test("events without their texts are Drift: the texts could no longer be paired", async () => {
    const e = await failure(run(() => html(page([{}, { noContent: true, head: "23.12.2030 &#183; 20.00 &#183; Gratis" }]))));
    expect(e.kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    const parse = (a: Record<string, unknown>) => (eventList.args as any).safeParse(a).success;
    expect(parse({ from: "2030-02-30" })).toBe(false);
    expect(parse({ limit: "0" })).toBe(false);
    let calls = 0;
    const e = await failure(run(() => (calls++, html(page([{}]))), { from: "2030-12-02", to: "2030-12-01" }));
    expect(e.kind).toBe("input");
    expect(calls).toBe(0);
  });
});

describe("helpers", () => {
  test("prices", () => {
    expect(priceOf("Gratis")).toEqual({ priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: "Gratis" });
    expect(priceOf("100/150 DKK")).toEqual({ priceMinDKK: 100, priceMaxDKK: 150, free: false, priceText: "100/150 DKK" });
    expect(priceOf("1.000 kr.")).toMatchObject({ priceMinDKK: 1000, priceMaxDKK: 1000, free: false });
    expect(priceOf("120,-")).toMatchObject({ priceMinDKK: 120, free: false });
    expect(priceOf("DKK 80")).toMatchObject({ priceMinDKK: 80, free: false });
    expect(priceOf("Dørene åbner 19 · 2 sæt")).toMatchObject({ priceMinDKK: null, priceMaxDKK: null, free: null });
    expect(priceOf("Gratis, 50 kr. for reserveret bord")).toMatchObject({ priceMinDKK: 50, priceMaxDKK: 50, free: false });
    expect(priceOf("Se tekst")).toEqual({ priceMinDKK: null, priceMaxDKK: null, free: null, priceText: "Se tekst" });
    expect(priceOf(null)).toEqual({ priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null });
  });

  test("status words before the title", () => {
    expect(statusOf("UDSOLGT – AFLYST: Planted")).toEqual({ title: "Planted", soldOut: true, cancelled: true });
    expect(statusOf("Udsolgte plader – Planted")).toEqual({ title: "Udsolgte plader – Planted", soldOut: null, cancelled: false });
    expect(statusOf("Planted – udsolgt!")).toEqual({ title: "Planted", soldOut: true, cancelled: false });
    expect(statusOf("Planted [AFLYST]")).toEqual({ title: "Planted", soldOut: null, cancelled: true });
    expect(statusOf("Aflyste drømme")).toEqual({ title: "Aflyste drømme", soldOut: null, cancelled: false });
  });

  test("the ticket link from the button's onclick", () => {
    expect(ticketOf(`window.open('${BILLETTO}','_blank')`)).toBe(BILLETTO);
    expect(ticketOf(null)).toBeNull();
  });
});

test("the Contract asks only for the front page", () => {
  expect(listEvents.rest?.path).toBe("/");
  expect(listEvents.rest?.query).toBeUndefined();
});

test("the host's \"One moment, please...\" page is Imunify360 refusing the address, never Drift (#411)", async () => {
  const wall = `<!DOCTYPE html><html lang="en"><head><title>One moment, please...</title></head><body><div id="outer-container"><div id="container"><div class="throbber"><svg class="spinner"></svg></div><div id="text">Please wait while your request is being verified...</div></div></div></body></html>`;
  const e = await failure(run(() => html(wall)));
  expect([e.kind, e.details.blocked]).toEqual(["network", "imunify360"]);
});
