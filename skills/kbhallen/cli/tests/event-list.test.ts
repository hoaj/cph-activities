import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { momentOf, plain, statusOf } from "../src/lib/events";
import listEvents from "../src/operations/listEvents";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
const run = async (body: string, args: Record<string, unknown>) => {
  const f = fakeFetch(() => html(body));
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

type E = { slug?: string; title?: string; subtitle?: string; status?: string; start?: string; doors?: string | null; end?: string; text?: string; noDetails?: boolean; unlisted?: boolean };
const DAY = "2030-12-22";
const slugOf = (e: E) => e.slug ?? `planted-band_${DAY}`;
// The markup of an event in the calendar, as captured.
const shown = (e: E) => `<div class="row lzy-row"><div class="col-md-2 col-sm-12 month-year"><div class="inner"><span class="h3">December</span>2030</div></div>
  <div class="col-sm-2 col-xs-6 thumb"><a href="/event/${slugOf(e)}/" class="list-thumb">${e.status ? `<div class="btn btn-default status-btn">${e.status}</div>` : ""}</a></div>
  <div class="col-sm-2 col-xs-6 hidden-xs border-bottom"><a href="/event/${slugOf(e)}/" class="inner"><span class="h3">22.</span>S&oslash;ndag &mdash; 20:00</a></div>
  <div class="col-md-4 col-sm-5 col-xs-6 border-bottom no-right info"><a href="/event/${slugOf(e)}/" class="inner"><span class="h3 v-ellipsis truncate-2">${e.title ?? "Planted Band"}</span><span class="hidden-xs">${e.subtitle ?? "&nbsp;"}</span><span class="visible-xs">22. S&oslash;n..&mdash; 20:00</span></a></div>
  <div class="col-md-2 col-sm-3 col-xs-6 hidden-xs border-bottom no-left"><div class="inner"><a href="/event/${slugOf(e)}/" class="btn btn-default btn-block"><span>Info</span></a></div></div></div>`;
const details = (e: E) => ({
  "@context": "http://schema.org",
  "@type": "Event",
  name: e.title ?? "Planted Band",
  description: e.text ?? "A planted text.\n\nR&amp;B, and more of it.\n\n\u00a0\n\n",
  startDate: e.start ?? `${DAY}T20:00:00`,
  ...(e.doors === null ? {} : { doorTime: e.doors ?? `${DAY}T18:30:00` }),
  endDate: e.end ?? (e.start ?? DAY).slice(0, 10),
  url: `https://kbhallen.dk/event/${slugOf(e)}/`,
});
const page = (events: E[]) => {
  const ld = events.filter((e) => !e.noDetails).map(details);
  return `<!doctype html><html><body><section class="container-fluid width-wrapper listing calendar" id="calendar"><div class="list-month">${events.filter((e) => !e.unlisted).map(shown).join("")}</div></section>${ld.length ? `<script type="application/ld+json">${JSON.stringify(ld)}</script>` : ""}</body></html>`;
};
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads an event into a row with one load of the calendar, saying what it is", async () => {
    const { out, calls } = await run(page([{ subtitle: "Support: Planted Too" }]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://kbhallen.dk/kalender/"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-band_2030-12-22",
        title: "Planted Band",
        subtitle: "Support: Planted Too",
        date: "2030-12-22",
        time: "20:00",
        doorsTime: "18:30",
        endTime: null,
        venue: "K.B. Hallen",
        address: "Peter Bangs Vej 147, 2000 Frederiksberg",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: null,
        status: null,
        soldOut: null,
        cancelled: false,
        url: "https://kbhallen.dk/event/planted-band_2030-12-22/",
        ticketUrl: null,
        description: "A planted text.\nR&B, and more of it.",
      },
    ]);
  });

  test("only the doors, no time at all, and doors after the start", async () => {
    const times = async (e: E) => (await run(page([e]), PERIOD)).out.events.map((r: any) => [r.time, r.doorsTime]);
    expect(await times({ start: DAY, doors: `${DAY}T17:30:00` })).toEqual([["17:30", "17:30"]]);
    expect(await times({ start: DAY, doors: null })).toEqual([[null, null]]);
    expect(await times({ start: `${DAY}T18:30:00`, doors: `${DAY}T20:00:00` })).toEqual([["18:30", null]]);
  });

  test("two showings on one day, and one a day later, are a row each, soonest first", async () => {
    const body = page([
      { slug: "planted-show_2030-12-23", start: "2030-12-23T20:00:00" },
      { slug: "planted-show_2030-12-22-1", start: `${DAY}T20:00:00` },
      { slug: "planted-show_2030-12-22", start: `${DAY}T15:00:00` },
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([
      ["planted-show_2030-12-22", "2030-12-22", "15:00"],
      ["planted-show_2030-12-22-1", "2030-12-22", "20:00"],
      ["planted-show_2030-12-23", "2030-12-23", "20:00"],
    ]);
  });

  test("a waiting list or UDSOLGT is sold out, few tickets and a sale to come are not, cancelled ones come only with --include-cancelled", async () => {
    const body = page([
      { slug: `a_${DAY}`, title: "A", status: "Venteliste" },
      { slug: `b_${DAY}`, title: "B", subtitle: "UDSOLGT (EKSTRA)" },
      { slug: `c_${DAY}`, title: "C", status: "F&aring; billetter" },
      { slug: `d_${DAY}`, title: "D", status: "<span>Salgsstart<br/>18.12&nbsp;&nbsp;10:00</span>" },
      { slug: `e_${DAY}`, title: "AFLYST: E" },
      { slug: `f_${DAY}`, title: "F", status: "Udskudt" },
    ]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.status, e.soldOut, e.cancelled]);
    const open = [["A", "Venteliste", true, false], ["B", null, true, false], ["C", "Få billetter", null, false], ["D", "Salgsstart 18.12 10:00", null, false]];
    expect(await rows({})).toEqual(open);
    expect(await rows({ includeCancelled: true })).toEqual([...open, ["E", null, null, true], ["F", "Udskudt", null, true]]);
  });

  test("only the period's, and --query searches the title, the line under it and the text", async () => {
    const body = page([{ title: "Lörd", subtitle: "Technotoget" }, { slug: "next_2031-01-02", start: "2031-01-02T20:00:00" }]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["Lörd"]);
    expect((await run(body, { ...PERIOD, query: "lord technotoget planted" })).out.total).toBe(1);
    expect((await run(body, { ...PERIOD, query: "opera" })).out.total).toBe(0);
  });

  test("not complete: an event of the period that cannot be read, the limit, and a period with today in it", async () => {
    const other = { slug: `other_${DAY}` };
    expect((await run(page([{}, { ...other, noDetails: true }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { ...other, title: "" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{}, { slug: "snart", start: "Snart" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{}, { slug: "later_2031-01-02", noDetails: true }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page([{}, other]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{}]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an event the page's data has but its list does not show is not a shorter calendar", async () => {
    const other = { slug: `other_${DAY}`, unlisted: true };
    expect((await run(page([{}, other]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { slug: "later_2031-01-02", start: "2031-01-02T20:00:00", unlisted: true }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await failure(run(page([other]), PERIOD))).kind).toBe("drift");
  });

  test("a night that ends after midnight is one evening; an event over several days is not read as its first", async () => {
    expect((await run(page([{ end: "2030-12-23" }]), PERIOD)).out).toMatchObject({ total: 1, complete: true });
    expect((await run(page([{}, { slug: "fair_2030-11-29", start: "2030-11-29", end: "2030-12-02" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
  });

  test("an empty calendar is an empty list; one that is gone, or none of which can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ noDetails: true }]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ start: "Snart" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(momentOf("2030-12-22T20:00:00")).toEqual({ date: "2030-12-22", time: "20:00" });
  expect(momentOf("2030-12-22")).toEqual({ date: "2030-12-22", time: null });
  expect([momentOf("2030-02-30T20:00:00"), momentOf(null)]).toEqual([null, null]);
  expect(statusOf("Planted (UDSOLGT)")).toEqual({ title: "Planted", soldOut: true, cancelled: false });
  expect(statusOf("Planted – EKSTRAKONCERT")).toEqual({ title: "Planted – EKSTRAKONCERT", soldOut: null, cancelled: false });
  expect(plain("A &#8211; B\n\u00a0\n")).toBe("A – B");
});

test("the host's \"One moment, please...\" page is Imunify360 refusing the address, never Drift (#415)", async () => {
  const wall = `<!DOCTYPE html><html lang="en"><head><title>One moment, please...</title></head><body><div id="outer-container"><div id="container"><div class="throbber"><svg class="spinner"></svg></div><div id="text">Please wait while your request is being verified...</div></div></div></body></html>`;
  const e = await failure(new Client(site, makeDeps(fakeFetch(() => new Response(wall, { headers: { "content-type": "text/html" } })).fetch, home.dir).deps, { confirm: false }).call(listEvents, {}));
  expect([e.kind, e.details.blocked]).toEqual(["network", "imunify360"]);
});
