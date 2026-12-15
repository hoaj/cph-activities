import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type I = { date?: string; time?: string; title?: string; text?: string | null; place?: string; price?: string | null; link?: string };
// One item as rallys.dk writes it, nested <a> and the commented-out place label included.
const item = (i: I) => `<li class='note-item'>
  <a href='#' class='note-link' contenteditable>
    <div class='row mb-1'><div class='col'>${i.date ?? "16-12-30"}</div><div class='col text-end'><strong>Tid:</strong> ${i.time ?? "18:30"}</div></div>
    <div class='row'><div class='col'><h4 class='note-title'>${i.title ?? "Rallys Quiz"}</h4></div></div>
    ${i.text === null ? "" : `<div class='row'><div class='col'>${i.text ?? "Rallys&#039; månedlige pubquiz. Tilmeld jeres hold på mail: event@rallys.dk"}</div></div>`}
    <div class='row'><div class='col'><!-- <strong>Lokation:</strong> ${i.place ?? "Rallys"} --> ${i.place ?? "Rallys"}</div></div>
    ${i.price === null ? "" : `<div class='row'><div class='col text-end'><strong>Pris :</strong> ${i.price ?? "GRATIS"}</div></div>`}
    ${i.link ? `<a href='${i.link}' class='btn btn-primary mt-2 shadow-lg' target='_blank'>More Info</a>` : ""}
  </a>
</li>`;
const EMPTY = "<li class='note-item'>\n</li>";
const page = (items: string[]) =>
  `<!doctype html><html><body><section id="scrollspyEvents"><h2>Begivenheder / Upcoming Events</h2><ul class="note-grid">${items.join("")}${EMPTY}</ul></section></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  eventList.output!.parse(out);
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
  test("reads the quiz into a row with one plain GET of the front page", async () => {
    const { out, calls } = await run(() => html(page([item({})])));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(new URL(calls[0]!.url).href).toBe("https://rallys.dk/");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "2030-12-16-1830-rallys-quiz",
      title: "Rallys Quiz",
      date: "2030-12-16",
      time: "18:30",
      venue: "Rallys",
      address: "Mozartsvej 9, 2450 København SV",
      area: "cph",
      priceDKK: 0,
      free: true,
      priceText: "GRATIS",
      soldOut: null,
      cancelled: false,
      description: "Rallys' månedlige pubquiz. Tilmeld jeres hold på mail: event@rallys.dk",
      url: "https://rallys.dk/#scrollspyEvents",
      ticketUrl: null,
    });
  });

  test("an event with a Facebook link takes its id and url from it", async () => {
    const link = "https://facebook.com/events/s/tto-stigbergets/2068431704085847/";
    const { out } = await run(() => html(page([item({ date: "16-12-30", time: "14:00", title: "Stigbergets (SE) Tap Takeover", link })])));
    expect(out.events[0]).toMatchObject({ id: "2068431704085847:2030-12-16", url: link, time: "14:00" });
  });

  test("an event elsewhere keeps its place, a price in kroner and the sign-up link in its text", async () => {
    const { out } = await run(() =>
      html(page([item({ date: "29-12-30", time: "15:00", title: "Bridge Pubcrawl i Sydhavnen", text: "Start på Moxy Hotel. Tilmelding her: https://luma.com/a3oqcf64.", place: "Sydhavnen", price: "125 Kr", link: "https://www.facebook.com/events/1655732042126163" })])),
    );
    expect(out.events[0]).toMatchObject({
      id: "1655732042126163:2030-12-29",
      venue: "Sydhavnen",
      address: null,
      priceDKK: 125,
      free: false,
      priceText: "125 Kr",
      ticketUrl: "https://luma.com/a3oqcf64",
    });
  });

  test("a price of a thousand kroner or more keeps every digit; «Fri entré» is free", async () => {
    const { out } = await run(() => html(page([item({ title: "A", price: "1250 kr" }), item({ title: "B", price: "1.250,- kr" }), item({ title: "C", price: "Fri entré" })])));
    expect(out.events.map((e: { priceDKK: number | null; free: boolean | null }) => [e.priceDKK, e.free])).toEqual([[1250, false], [1250, false], [0, true]]);
  });

  test("two days that link one Facebook event are two rows, and each day keeps its own", async () => {
    const link = "https://www.facebook.com/events/555";
    const both = () => html(page([item({ date: "18-12-30", title: "Weekend", link }), item({ date: "19-12-30", title: "Weekend", link })]));
    const { out } = await run(both, { from: "2030-12-19", to: "2030-12-19" });
    expect(out).toMatchObject({ total: 1, complete: true });
    expect(out.events[0]).toMatchObject({ id: "555:2030-12-19", date: "2030-12-19", url: link });
    expect((await run(both)).out.total).toBe(2);
  });

  test("an item without its text or price still gives a row", async () => {
    const { out } = await run(() => html(page([item({ text: null, price: null })])));
    expect(out.events[0]).toMatchObject({ venue: "Rallys", description: null, priceDKK: null, free: null, priceText: null });
  });

  test("keeps only the asked period, soonest first", async () => {
    const { out } = await run(
      () => html(page([item({ date: "20-12-30", title: "B" }), item({ date: "02-01-31", title: "C" }), item({ date: "18-12-30", title: "A" })])),
      { from: "2030-12-17", to: "2030-12-31" },
    );
    expect(out.events.map((e: { title: string }) => e.title)).toEqual(["A", "B"]);
  });

  test("no events at all is an empty, complete list, not Drift", async () => {
    const { out } = await run(() => html(page([])));
    expect(out).toMatchObject({ total: 0, complete: true, unreadable: 0, events: [] });
  });

  test("complete is false when an item cannot be read, the period takes in today, or rows pass --limit", async () => {
    expect((await run(() => html(page([item({}), item({ date: "snart" })])))).out).toMatchObject({ complete: false, unreadable: 1, total: 1 });
    expect((await run(() => html(page([item({})])), { from: "2020-01-01", to: "2030-12-31" })).out.complete).toBe(false);
    const many = await run(() => html(page([item({ title: "A" }), item({ title: "B" })])), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(many.out).toMatchObject({ complete: false, total: 2 });
    expect(many.out.events).toHaveLength(1);
  });

  test("a page without the events list is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>Ny side</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("--to before --from is an input failure", async () => {
    const e = await failure(run(() => html(page([])), { from: "2030-12-10", to: "2030-12-01" }));
    expect(e.kind).toBe("input");
  });
});
