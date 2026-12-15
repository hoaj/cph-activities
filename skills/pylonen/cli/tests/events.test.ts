import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import eventList from "../src/commands/event-list";
import { priceOf, slugOf, toRow, withPage } from "../src/lib/events";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const O = "https://pylonen.horse";
const item = (slug: string, start: string, title: string) =>
  `<li><a href="${O}/events/${slug}/"><span class="pylonen-list-number">01</span><time datetime="${start}">x</time><strong>${title}</strong></a></li>`;
const section = (items: string[]) => `<section class="pylonen-section pylonen-programme"><ol class="pylonen-programme-list">${items.join("")}</ol></section>`;
const eventsPage = (next: string[], past: string[] = []) => `<!doctype html><html><body><main>${section(next)}${section(past)}</main></body></html>`;
const eventPage = ({ title = "PLANTED NIGHT", from = "21:00", to = "04:00", organiser = "Planted Crew", entrance = "DKK 110", text = '<p>Planted text.</p><p>Get your <a href="https://tickets.example.test/planted">&gt;tickets here&lt;</a></p>' } = {}) =>
  `<!doctype html><html><body><main><article class="pylonen-section pylonen-event"><h1 id="pylonen-event-title">${title}</h1><dl class="pylonen-event-details">` +
  `<div><dt>Date</dt><dd><time datetime="Sat 19 Dec 2038">Sat 19 Dec 2038</time></dd></div>` +
  `<div><dt>Time</dt><dd><time datetime="${from}">${from}</time> – <time datetime="${to}">${to}</time></dd></div>` +
  (organiser ? `<div><dt>Organiser</dt><dd>${organiser}</dd></div>` : "") +
  (entrance ? `<div><dt>Entrance</dt><dd>${entrance}</dd></div>` : "") +
  `</dl><div class="pylonen-event-description">${text}</div></article></main></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2038-12-19" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op: any, vars: any) => c.call(op, vars), session: { ids: {} }, note: () => {} } as any)) as any;
  return { out, paths: f.calls.map((r) => new URL(r.url).pathname) };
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
const site1 = (next: string[], past: string[] = [], page: (path: string) => Response = () => html(eventPage())) => (r: Recorded) => {
  const path = new URL(r.url).pathname;
  return path === "/events/" ? html(eventsPage(next, past)) : page(path);
};

describe("parsing", () => {
  test("slug from an event link, else null", () => {
    expect(slugOf(`${O}/events/planted-night/`)).toBe("planted-night");
    expect(slugOf(`${O}/about-us/`)).toBeNull();
    expect(slugOf(null)).toBeNull();
  });
  test("a list row: date and start from datetime; unreadable without a real date, link or title", () => {
    expect(toRow({ link: `${O}/events/a/`, start: "2038-12-19T21:00:00", title: "PLANTED" }, O)).toMatchObject({ id: "a:2038-12-19", date: "2038-12-19", time: "21:00", url: `${O}/events/a/` });
    expect(toRow({ link: `${O}/events/a/`, start: "2038-02-31T21:00:00", title: "PLANTED" }, O)).toBeNull();
    expect(toRow({ link: `${O}/events/a/`, start: null, title: "PLANTED" }, O)).toBeNull();
    expect(toRow({ link: null, start: "2038-12-19T21:00:00", title: "PLANTED" }, O)).toBeNull();
    expect(toRow({ link: `${O}/events/a/`, start: "2038-12-19T21:00:00", title: "AFLYST: PLANTED" }, O)!.cancelled).toBe(true);
  });
  test("entrance: kroner amounts, free, else unknown", () => {
    expect(priceOf("DKK 110")).toEqual({ price: "DKK 110", priceMinDKK: 110, priceMaxDKK: 110, free: false });
    expect(priceOf("50-100 kr.")).toMatchObject({ priceMinDKK: 50, priceMaxDKK: 100 });
    expect(priceOf("Free")).toMatchObject({ priceMinDKK: 0, free: true });
    expect(priceOf("Donation")).toMatchObject({ priceMinDKK: null, free: null });
    expect(priceOf(null)).toMatchObject({ price: null, free: null });
  });
  test("no time: the list's midnight is unknown, and the page's empty Time line gives no start", () => {
    const row = toRow({ link: `${O}/events/a/`, start: "2038-11-12T00:00:00", title: "PLANTED" }, O)!;
    expect(row.time).toBeNull();
    const listed = toRow({ link: `${O}/events/a/`, start: "2038-11-12T17:00:00", title: "PLANTED" }, O)!;
    const empty = { title: "PLANTED", details: [{ label: "Time", value: "–", times: ["", ""] }], description: null, links: [] };
    expect(withPage(listed, empty)).toMatchObject({ time: null, endTime: null, endDate: null });
    expect(withPage(row, { ...empty, details: [{ label: "Time", value: "00:00 – 05:00", times: ["00:00", "05:00"] }] })).toMatchObject({ time: "00:00", endTime: "05:00", endDate: "2038-11-12" });
  });
  test("an end at or before the start is the next morning", () => {
    const row = toRow({ link: `${O}/events/a/`, start: "2038-12-19T21:00:00", title: "PLANTED" }, O)!;
    const page = { title: "PLANTED", details: [{ label: "Time", value: "21:00 – 04:00", times: ["21:00", "04:00"] }], description: null, links: [] };
    expect(withPage(row, page)).toMatchObject({ endDate: "2038-12-20", endTime: "04:00" });
    expect(withPage(row, { ...page, details: [{ label: "Time", value: "21:00 – 23:30", times: ["21:00", "23:30"] }] })).toMatchObject({ endDate: "2038-12-19", endTime: "23:30" });
  });
});

describe("event list", () => {
  test("the day's events from both lists, with their pages' details; other days are not asked", async () => {
    const { out, paths } = await run(site1([item("planted-night", "2038-12-19T21:00:00", "PLANTED NIGHT"), item("later", "2038-12-24T15:00:00", "LATER")], [item("earlier", "2038-12-19T11:00:00", "PLANTED MORNING")], (path) => html(eventPage(path === "/events/earlier/" ? { from: "11:00", to: "14:00" } : {}))));
    expect(out).toMatchObject({ from: "2038-12-19", to: "2038-12-19", total: 2, complete: true, unreadable: 0, withoutDetails: 0 });
    expect(out.events.map((e: any) => [e.title, e.time])).toEqual([["PLANTED MORNING", "11:00"], ["PLANTED NIGHT", "21:00"]]);
    expect(out.events[1]).toMatchObject({ venue: "Pylonen", area: "cph", endDate: "2038-12-20", endTime: "04:00", organiser: "Planted Crew", priceMinDKK: 110, ticketUrl: "https://tickets.example.test/planted", soldOut: null, cancelled: false, detailsRead: true });
    expect(out.events[1].description).toContain("Planted text.");
    expect(paths.sort()).toEqual(["/events/", "/events/earlier/", "/events/planted-night/"]);
  });
  test("cancelled only when asked", async () => {
    const list = [item("a", "2038-12-19T21:00:00", "CANCELLED: PLANTED")];
    expect((await run(site1(list))).out.events).toEqual([]);
    expect((await run(site1(list), { from: "2038-12-19", includeCancelled: true })).out.events[0].cancelled).toBe(true);
  });
  test("not complete when the limit cuts rows or a row cannot be read", async () => {
    const two = [item("a", "2038-12-19T19:00:00", "A"), item("b", "2038-12-19T21:00:00", "B")];
    expect((await run(site1(two), { from: "2038-12-19", limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(site1([...two, item("c", "no date", "C")]))).out).toMatchObject({ unreadable: 1, complete: false });
  });
  test("a page that cannot be read leaves its row without details", async () => {
    const { out } = await run(site1([item("a", "2038-12-19T21:00:00", "A")], [], () => html("down", 503)));
    expect(out).toMatchObject({ total: 1, withoutDetails: 1 });
    expect(out.events[0]).toMatchObject({ title: "A", detailsRead: false, price: null });
  });
  test("event links with no list item: the lists' layout changed, Drift", async () => {
    const page = `<!doctype html><html><body><main><div class="new"><a href="${O}/events/a/">A</a></div></main></body></html>`;
    const e = await failure(run(() => html(page)));
    expect(e.kind).toBe("drift");
    expect(e.details.fingerprint).toContain("no_items");
  });
  test("event pages that all lost their details: Drift", async () => {
    const changed = () => html(`<!doctype html><html><body><main><article class="other"><h2>A</h2></article></main></body></html>`);
    const e = await failure(run(site1([item("a", "2038-12-19T21:00:00", "A"), item("b", "2038-12-19T22:00:00", "B")], [], changed)));
    expect(e.kind).toBe("drift");
  });
  test("--to before --from is an input error", async () => {
    const e = await failure(run(site1([]), { from: "2038-12-19", to: "2038-12-18" }));
    expect(e.kind).toBe("input");
  });
});
