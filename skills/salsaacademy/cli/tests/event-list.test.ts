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

type C = { month?: string | null; day?: string; mon?: string; title?: string; when?: string; body?: string | null; ticket?: boolean };
const card = (c: C) =>
  `<div class="cA-r" style="--acc:#123"><div class="cA-d"><b>${c.day ?? "12"}</b><span>${c.mon ?? "dec"}</span></div><img decoding="async" class="cA-img" src="x.webp" alt="">
  <div class="cA-t"><h3>${c.title ?? "🎄 CHRISTMAS CSA Latin Social: Workshop &amp; Party 🎄"}</h3><p>${c.when ?? "Lørdag · kl. 19:15–00:30"}</p><button type="button" class="cA-mo">Læs mere</button></div>
  ${c.ticket === false ? `<span class="cA-b cA-soon">Billetter kommer snart</span>` : `<a class="cA-b" href="https://copenhagensalsaacademy.dk/product/x/">Billetter</a>`}
  ${c.body === null ? "" : `<div class="cA-i"><div class="cA-ii">${c.body ?? `<p class="cA-in">Workshop and party: the calendar states no price.</p><div class="cA-p"><div class="cA-pt">19:15</div><div class="cA-px">Doors open</div><div class="cA-pt">19:30–20:30</div><div class="cA-px">Workshop with a teacher<span>Beginner level · no partner needed</span></div></div>`}</div></div>`}
</div>`;
/** Cards under month headings: a card's `month` starts a new heading ("december 2030"); null leaves the heading out. */
const page = (cards: C[]) => {
  let body = "";
  let heading: string | null | undefined;
  for (const c of cards) {
    const next = c.month === undefined ? (heading === undefined ? "december 2030" : heading) : c.month;
    if (next !== heading && next !== null) body += `<div class="cA-m">${next}</div>`;
    heading = next;
    body += card(c);
  }
  return `<!doctype html><html><body><main><div class="elementor-shortcode"><div class="csa-cal">${body}</div></div></main></body></html>`;
};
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
      id: "2030-12-12-1915-christmas-csa-latin-social-workshop-party",
      title: "🎄 CHRISTMAS CSA Latin Social: Workshop & Party 🎄",
      date: "2030-12-12",
      time: "19:15",
      address: "Kastanie Allé 20, 1. sal, 2720 Vanløse",
      priceMinDKK: null,
      priceMaxDKK: null,
      free: null,
      ticketUrl: "https://copenhagensalsaacademy.dk/product/x/",
    });
    expect(out.events[0].description).toContain("Workshop with a teacher (Beginner level · no partner needed)");
  });

  test("a card's year is the month heading's above it", async () => {
    const { out } = await run(() => html(page([{ day: "30", mon: "dec" }, { month: "januar 2031", day: "2", mon: "jan" }])), { from: "2030-12-01", to: "2031-01-31" });
    expect(out.events.map((e: any) => e.date)).toEqual(["2030-12-30", "2031-01-02"]);
  });

  test("a card whose tickets are not on sale yet has no ticket link", async () => {
    const { out } = await run(() => html(page([{ ticket: false }])));
    expect(out.events[0]).toMatchObject({ date: "2030-12-12", ticketUrl: null });
  });

  test("never follows a ticket link: every request stays on the site", async () => {
    const { calls } = await run(() => html(page([{}, { day: "13" }])));
    expect(calls.every((r) => new URL(r.url).hostname === "copenhagensalsaacademy.dk")).toBe(true);
  });

  test("a card without a description is a row with the school's address", async () => {
    const { out } = await run(() => html(page([{ body: null }])));
    expect(out.events[0]).toMatchObject({ address: "Kastanie Allé 20, 1. sal, 2720 Vanløse", priceMinDKK: null, description: null });
  });

  test("an evening away from the school is at its own place, and a free intro class does not make it free", async () => {
    // The card as the calendar showed it on 2026-12-18.
    const palladium = `<div class="cA-r"><div class="cA-d"><b>23</b><span>jan</span></div><div class="cA-t"><h3>Palladium Salsa Night @ Folketeatret</h3><p>Lørdag · kl. 20:30–00:30</p></div><a class="cA-b" href="https://www.folketeatret.dk/forestillinger-events/palladium-salsa-night/" target="_blank" rel="noopener">Billetter</a><div class="cA-i"><div class="cA-ii"><p class="cA-in">CSA overtager den elegante foyer i det historiske Folketeatret til en aften med salsa, bachata og latinrytmer midt i København – med et nik til det legendariske Palladium i New York, hvor salsa havde sin guldalder. Ny til salsa? Start aftenen med vores gratis introtime for begyndere – du behøver hverken partner eller erfaring.</p><div class="cA-p"><div class="cA-pt">20:30–21:00</div><div class="cA-px">Introtime i salsa for begyndere – gratis</div><div class="cA-pt">21:00–00:30</div><div class="cA-px">Fest, social dans, animation og follow the leader<span>DJ Chris, Aya &amp; gæster · 70 % salsa, 30 % bachata, chachacha og reggaeton · baren er åben hele natten</span></div></div></div></div></div>`;
    const body = `<!doctype html><html><body><div class="csa-cal"><div class="cA-m">januar 2031</div>${palladium}</div></body></html>`;
    const { out } = await run(() => html(body), { from: "2031-01-23", to: "2031-01-23" });
    expect(out.events[0]).toMatchObject({
      title: "Palladium Salsa Night @ Folketeatret",
      venue: "Folketeatret",
      address: null,
      priceMinDKK: null,
      priceMaxDKK: null,
      free: null,
      priceText: null,
    });
  });

  test("one odd card is counted and the others still come back", async () => {
    const { out } = await run(() => html(page([{}, { day: "13", mon: "jan" }, { day: "soon" }])));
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

  test("the layout before 2026-12-16 (csa-ev-card in csa-events) is Drift, not an empty list", async () => {
    const old = `<!doctype html><html><body><div class="csa-events"><div class="csa-ev-card"><div class="csa-ev-date">12. december 2030 · kl. 19:15</div><h3 class="csa-ev-title">Social</h3></div></div></body></html>`;
    const e = await failure(run(() => html(old)));
    expect(e.kind).toBe("drift");
  });

  test("cards none of which can be read are Drift", async () => {
    const e = await failure(run(() => html(page([{ month: null }, { day: "soon" }]))));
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

test("the host's \"One moment, please...\" page is Imunify360 refusing the address, never Drift (#418)", async () => {
  const wall = `<!DOCTYPE html><html lang="en"><head><title>One moment, please...</title></head><body><div id="outer-container"><div id="container"><div class="throbber"><svg class="spinner"></svg></div><div id="text">Please wait while your request is being verified...</div></div></div></body></html>`;
  const e = await failure(new Client(site, makeDeps(fakeFetch(() => new Response(wall, { headers: { "content-type": "text/html" } })).fetch, home.dir).deps, { confirm: false }).call(listEvents, {}));
  expect([e.kind, e.details.blocked]).toEqual(["network", "imunify360"]);
});
