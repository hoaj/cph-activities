import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listEvents from "../src/operations/listEvents";
import { whenOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type C = { slug?: string | null; title?: string; when?: string | null };
const item = (c: C) => `<div role="listitem" class="kalender-preview-wrap w-dyn-item"><img src="x.jpg" class="billede-begivenhed"/>
  <h6 class="heading-begivenhed">${c.title ?? "F.C. København-FC Testby"}</h6>
  ${c.when === null ? "" : `<p class="dato-begivenhed">${c.when ?? "6/12/2030 18:45"}</p>`}
  ${c.slug === null ? "" : `<a href="/begivenheder/${c.slug ?? "fck-testby"}" class="button-preview-begivenhed w-button">SE MERE</a>`}</div>`;
const page = (cards: C[]) =>
  `<!doctype html><html><body><div class="collection-list-wrapper w-dyn-list">${
    cards.length ? `<div role="list" class="collection-wrap w-dyn-items">${cards.map(item).join("")}</div>` : `<div class="w-dyn-empty"><div>No items found.</div></div>`
  }</div></body></html>`;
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

describe("event list", () => {
  test("reads a card into a row with one plain page load", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(u.origin + u.pathname + u.search).toBe("https://www.parkenstadion.dk/kalender");
    expect(out.complete).toBe(true);
    expect(out.events).toEqual([
      {
        id: "fck-testby",
        title: "F.C. København-FC Testby",
        date: "2030-12-06",
        time: "18:45",
        venue: "Parken",
        address: "Per Henrik Lings Allé 2, 2100 København Ø",
        area: "cph",
        cancelled: false,
        url: "https://www.parkenstadion.dk/begivenheder/fck-testby",
      },
    ]);
  });

  test("two showings of one act are two rows, soonest first, each with its own id", async () => {
    const cards = [
      { slug: "act-2030-2", title: "Act", when: "19/12/2030 20:00" },
      { slug: "act-2030-1", title: "Act", when: "18/12/2030 20:00" },
    ];
    const { out } = await run(() => html(page(cards)));
    expect(out.events.map((e: { id: string; date: string }) => [e.id, e.date])).toEqual([
      ["act-2030-1", "2030-12-18"],
      ["act-2030-2", "2030-12-19"],
    ]);
  });

  test("--from and --to keep the events in the period", async () => {
    const cards = [{ slug: "a", when: "30/11/2030 18:00" }, { slug: "b" }, { slug: "c", when: "1/1/2031 18:00" }];
    const { out } = await run(() => html(page(cards)), { from: "2030-12-06" });
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["b"]);
  });

  test("a cancelled event is left out unless --include-cancelled", async () => {
    const cards = [{ slug: "a", title: "Koncert - AFLYST" }, { slug: "b" }];
    expect((await run(() => html(page(cards)))).out.events.map((e: { id: string }) => e.id)).toEqual(["b"]);
    const all = (await run(() => html(page(cards)), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true })).out.events;
    expect(all.find((e: { id: string }) => e.id === "a")).toMatchObject({ cancelled: true });
  });

  test("one odd card is counted and the others still come back", async () => {
    const { out } = await run(() => html(page([{}, { slug: "x", when: null }, { slug: null, title: "No link" }])));
    expect(out.events).toHaveLength(1);
    expect(out.unreadable).toBe(2);
    expect(out.complete).toBe(false);
  });

  test("a period that takes in today is not complete: the calendar may drop an event once it has begun", async () => {
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    const [y, m, d] = today.split("-");
    const { out } = await run(() => html(page([{ when: `${+d!}/${+m!}/${y} 23:59` }])), { from: today });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("more events than --limit are cut and not complete", async () => {
    const { out } = await run(() => html(page([{ slug: "a" }, { slug: "b" }])), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(out.events).toHaveLength(1);
    expect(out.complete).toBe(false);
  });

  test("an empty calendar is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([])));
    expect(out.events).toEqual([]);
    expect(out.complete).toBe(true);
  });

  test("a page with no event list is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>New design</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("a list whose items lost their class is still read", async () => {
    const body = page([{}]).replace("kalender-preview-wrap ", "kalender-card ");
    const { out } = await run(() => html(body));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["fck-testby"]);
  });

  test("no card and no empty-list note is Drift, not an empty calendar", async () => {
    const body = `<!doctype html><html><body><div class="collection-list-wrapper w-dyn-list"><div role="list" class="collection-wrap"><div class="kalender-card">x</div></div></div></body></html>`;
    const e = await failure(run(() => html(body)));
    expect(e.kind).toBe("drift");
  });

  test("cards none of which can be read are Drift", async () => {
    const e = await failure(run(() => html(page([{ when: null }, { slug: "b", when: "December 6" }]))));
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

test("the card's date reads day/month/year with or without a clock", () => {
  expect(whenOf("10/12/2026 18:45")).toEqual({ date: "2026-12-10", time: "18:45" });
  expect(whenOf(" 3/7/2027  20.00 ")).toEqual({ date: "2027-07-03", time: "20:00" });
  expect(whenOf("3/7/2027")).toEqual({ date: "2027-07-03", time: null });
  expect(whenOf("31/2/2027 20:00")).toBeNull();
  expect(whenOf("10/12/26")).toBeNull();
});

test("the Contract asks only for the calendar page", () => {
  expect(listEvents.rest?.path).toBe("/kalender");
  expect(listEvents.rest?.query).toBeUndefined();
});
