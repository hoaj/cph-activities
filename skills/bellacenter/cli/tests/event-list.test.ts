import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listEvents from "../src/operations/listEvents";
import { dateOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const PUBLIC = "d18501df-2d96-4c15-8797-0718ed64eb7f";
const TRADE = "1526b8e5-3e06-4825-991b-93e5bbb648ce";

type C = { tag?: string; title?: string | null; from?: string | null; to?: string; href?: string | null };
const card = (c: C) => `<div class="js-event [&amp;>*]:h-full" data-tag-keys=${c.tag ?? PUBLIC}><div class="flex flex-col"><div class="p-24">
  <div class="mb-16 flex text-xs"><div class="px-16 uppercase">${c.from === null ? "" : `<time datetime=${c.from ?? "06-12-2030"}>6. december 2030</time>`}${c.to ? ` - <time datetime=${c.to}>x</time>` : ""}</div></div>
  <div class="flex flex-col gap-12">${c.title === null ? "" : `<h2 class=h5>${c.title ?? "Testmesse 2030"}</h2>`}<div class="prose flex-grow"><p>Kom og  se.</div></div>
  <ul role=list class="flex">${c.href === null ? "" : `<li><a href="${c.href ?? "https://testmesse.dk/"}" target=_blank>Læs mere</a>`}</ul></div></div></div>`;
const filters = `<div class="flex flex-wrap gap-16"><button type=button class="js-show-all-events active js-event-section-filter" aria-pressed=true> Alle </button>
  <button type=button class="js-event-section-filter" data-tag-key=${PUBLIC} aria-pressed=false> Offentlige Events <svg></svg> </button>
  <button type=button class="js-event-section-filter" data-tag-key=${TRADE} aria-pressed=false> Brancheevents &amp; Kongresser <svg></svg> </button></div>`;
const page = (cards: C[], buttons = filters) =>
  `<!doctype html><html><body><section class="section events-section"><div class="container js-event-section"><div class="flex flex-col gap-48"><div class="pb-24"><h2 class="mb-24 h5">Udforsk vores events</h2>${buttons}</div><div aria-live=polite class="grid">${cards.map(card).join("")}</div></div></div></section></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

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
const ids = (out: { events: { id: string }[] }) => out.events.map((e) => e.id);

describe("event list", () => {
  test("reads a card into a row with one plain page load", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(u.origin + u.pathname + u.search).toBe("https://bellacenter.dk/besoegende/kommende-events");
    expect(out.complete).toBe(true);
    expect(out.events).toEqual([
      {
        id: "testmesse-2030-2030-12-06-2030-12-06",
        title: "Testmesse 2030",
        date: "2030-12-06",
        time: null,
        firstDate: "2030-12-06",
        lastDate: "2030-12-06",
        venue: "Bella Center Copenhagen",
        address: "Center Boulevard 5, 2300 København S",
        area: "cph",
        cancelled: false,
        description: "Kom og se.",
        url: "https://testmesse.dk/",
      },
    ]);
  });

  test("an event over several days is one row per day in the period, each with its own id", async () => {
    const { out } = await run(() => html(page([{ from: "30-11-2030", to: "02-12-2030" }])), { from: "2030-12-01", to: "2030-12-31" });
    expect(out.events.map((e: { id: string; date: string; firstDate: string; lastDate: string }) => [e.id, e.date, e.firstDate, e.lastDate])).toEqual([
      ["testmesse-2030-2030-11-30-2030-12-01", "2030-12-01", "2030-11-30", "2030-12-02"],
      ["testmesse-2030-2030-11-30-2030-12-02", "2030-12-02", "2030-11-30", "2030-12-02"],
    ]);
  });

  test("trade events and congresses are left out unless --include-trade", async () => {
    const cards = [{ title: "Kongres", tag: TRADE }, { title: "Messe" }];
    expect(ids((await run(() => html(page(cards)))).out)).toEqual(["messe-2030-12-06-2030-12-06"]);
    const all = (await run(() => html(page(cards)), { from: "2030-12-01", to: "2030-12-31", includeTrade: true })).out;
    expect(ids(all)).toEqual(["kongres-2030-12-06-2030-12-06", "messe-2030-12-06-2030-12-06"]);
  });

  test("the public tag is read from its button, so a new key still works", async () => {
    const key = "00000000-0000-0000-0000-000000000000";
    const { out } = await run(() => html(page([{ tag: key }]).replace(`data-tag-key=${PUBLIC}`, `data-tag-key=${key}`)));
    expect(out.events).toHaveLength(1);
  });

  test("no public filter button is Drift, not an empty list", async () => {
    const e = await failure(run(() => html(page([{}], filters.replace("Offentlige Events", "Til alle")))));
    expect(e.kind).toBe("drift");
  });

  test("--from and --to keep the events in the period", async () => {
    const cards = [{ title: "A", from: "30-11-2030" }, { title: "B" }, { title: "C", from: "01-01-2031" }];
    const { out } = await run(() => html(page(cards)), { from: "2030-12-06" });
    expect(out.events.map((e: { title: string }) => e.title)).toEqual(["B"]);
  });

  test("a cancelled event is left out unless --include-cancelled", async () => {
    const cards = [{ title: "Messe - AFLYST" }, { title: "B" }];
    expect((await run(() => html(page(cards)))).out.events.map((e: { title: string }) => e.title)).toEqual(["B"]);
    const all = (await run(() => html(page(cards)), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true })).out.events;
    expect(all.find((e: { title: string }) => e.title === "Messe - AFLYST")).toMatchObject({ cancelled: true });
  });

  test("a card without a link points at the events page", async () => {
    const { out } = await run(() => html(page([{ href: null }])));
    expect(out.events[0].url).toBe("https://bellacenter.dk/besoegende/kommende-events");
  });

  test("one odd card is counted and the others still come back", async () => {
    const { out } = await run(() => html(page([{}, { title: "X", from: null }, { title: null }])));
    expect(out.events).toHaveLength(1);
    expect(out.unreadable).toBe(2);
    expect(out.complete).toBe(false);
  });

  test("a period that takes in today is not complete: the page may drop an event once it has begun", async () => {
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    const [y, m, d] = today.split("-");
    const { out } = await run(() => html(page([{ from: `${d}-${m}-${y}` }])), { from: today });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("a period before today is not complete: the page lists only coming events", async () => {
    const { out } = await run(() => html(page([{ from: "06-12-2020" }])), { from: "2020-12-06" });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("more rows than --limit are cut and not complete", async () => {
    const { out } = await run(() => html(page([{ to: "07-12-2030" }])), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("an empty list is an empty answer, not Drift", async () => {
    const { out } = await run(() => html(page([])));
    expect(out.events).toEqual([]);
    expect(out.complete).toBe(true);
  });

  test("a page with no events section is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>New design</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("cards none of which can be read are Drift", async () => {
    const e = await failure(run(() => html(page([{ from: null }, { from: "December 6" }]))));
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

test("the card's date reads day-month-year", () => {
  expect(dateOf("17-12-2026")).toBe("2026-12-17");
  expect(dateOf(" 2-5-2027 ")).toBe("2027-05-02");
  expect(dateOf("31-02-2027")).toBeNull();
  expect(dateOf("2027-05-02")).toBeNull();
});

test("the Contract asks only for the events page", () => {
  expect(listEvents.rest?.path).toBe("/besoegende/kommende-events");
  expect(listEvents.rest?.query).toBeUndefined();
});
