import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import listEvents from "../src/operations/listEvents";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type C = { id?: string | null; title?: string; when?: string; body?: string | null };
const article = (c: C) => {
  const id = c.id === undefined ? "2326" : c.id;
  return `<div class="csa-ev-card"><img class="csa-ev-img" src="x.jpg" alt=""><div class="csa-ev-body">
  <div class="csa-ev-date">${c.when ?? "12. december 2030 · kl. 19:15"}</div>
  <h3 class="csa-ev-title">${c.title ?? "🎄 CHRISTMAS CSA Latin Social: Workshop &#038; Party 🎄"}</h3>
  ${id === null ? "" : `<input type="checkbox" class="csa-ev-toggle" id="csaev${id}">`}
  ${c.body === null ? "" : `<div class="csa-ev-desc">${c.body ?? `<p></p><p class="wp-block-paragraph">ℹ︎ ENTRANCE<br />★ PARTY ENTRANCE from 20:30: 70,- kr<br />195,- kr ONLINE<br />225,- kr DROP IN at the entrance<br />★ REGISTRATION: <a href="https://copenhagensalsaacademy.dk/product/x/">here</a></p><p class="wp-block-paragraph">ℹ︎ Address: Kastanie Alle 20 (1. floor), 2720 Vanløse.</p>`}</div>`}
  <label class="csa-ev-more" for="csaev${id}"></label><br><a class="csa-ev-btn" href="https://copenhagensalsaacademy.dk/product/x/" target="_blank">Billetter</a>
</div></div>`;
};
const page = (cards: C[]) => `<!doctype html><html><body><main><div class="elementor-shortcode"><div class="csa-events">${cards.map(article).join("")}</div></div></main></body></html>`;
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

describe("event list", () => {
  test("reads the card into a row with one plain page load and no query string", async () => {
    const { out, calls } = await run(() => html(page([{}])));
    expect(calls).toHaveLength(1);
    const u = new URL(calls[0]!.url);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(u.origin + u.pathname).toBe("https://copenhagensalsaacademy.dk/events-kalender/");
    expect(u.search).toBe(""); // robots.txt disallows ?add-to-cart= on every path
    expect(out.complete).toBe(true);
    expect(out.events[0]).toMatchObject({
      id: "2326",
      title: "🎄 CHRISTMAS CSA Latin Social: Workshop & Party 🎄",
      date: "2030-12-12",
      time: "19:15",
      address: "Kastanie Alle 20, 2720 Vanløse",
      priceMinDKK: 70,
      priceMaxDKK: 225,
      ticketUrl: "https://copenhagensalsaacademy.dk/product/x/",
    });
    expect(out.events[0].description).toContain("PARTY ENTRANCE");
  });

  test("never follows a ticket link: every request stays on the site", async () => {
    const { calls } = await run(() => html(page([{}, { id: "2323" }])));
    expect(calls.every((r) => new URL(r.url).hostname === "copenhagensalsaacademy.dk")).toBe(true);
  });

  test("a card without a description is a row with the school's address", async () => {
    const { out } = await run(() => html(page([{ body: null }])));
    expect(out.events[0]).toMatchObject({ address: "Kastanie Allé 20, 1. sal, 2720 Vanløse", priceMinDKK: null, description: null });
  });

  test("one odd card is counted and the others still come back", async () => {
    const { out } = await run(() => html(page([{}, { id: null }, { id: "7", when: "snart" }])));
    expect(out.total).toBe(1);
    expect(out.unreadable).toBe(2);
    expect(out.complete).toBe(false);
  });

  test("an empty calendar is an empty list, not Drift", async () => {
    const { out } = await run(() => html(page([])));
    expect(out).toMatchObject({ total: 0, events: [], complete: true });
  });

  test("a page with no calendar is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>New design</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("cards none of which can be read are Drift", async () => {
    const e = await failure(run(() => html(page([{ id: null }, { id: "8", when: "snart" }]))));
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

test("the Contract asks only for the calendar page", () => {
  expect(listEvents.rest?.path).toBe("/events-kalender/");
  expect(listEvents.rest?.query).toBeUndefined();
});
