import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { pagesOf, startOf, statusOf } from "../src/lib/events";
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

type E = { id?: number; title?: string; start?: string; more?: string; type?: string };
const text = (t: string) => `<div class="elementor-element elementor-widget elementor-widget-text-editor"><div class="elementor-widget-container"> ${t} </div></div>`;
// The markup of a tile on the events page, as captured.
const tile = (e: E, i: number) => {
  const [id, title, type] = [e.id ?? i + 1, e.title ?? "Planted Quiz", e.type ?? "event---copenhagen"];
  return `<article id="post-${id}" class="elementor-post elementor-grid-item ecs-post-loop post-${id} ${type} type-${type} status-publish hentry">
    <style>#post-${id} .x{background-image:url("https://kappabar.example/2030-01-01.jpg");}</style>
    <div data-elementor-type="loop" class="elementor elementor-921 post-${id} ${type} type-${type}">${text(title)}
    <div class="elementor-element elementor-widget elementor-widget-heading"><h2 class="elementor-heading-title elementor-size-default">${title}</h2></div>
    ${text(e.start ?? "2030-12-18 19:00:00")}${e.more ? text(e.more) : ""}</div></article>`;
};
const list = (events: E[], pages = 1) =>
  `<div class="ecs-posts elementor-posts-container" data-settings="{&quot;current_page&quot;:1,&quot;max_num_pages&quot;:${pages},&quot;load_method&quot;:&quot;&quot;}">${events.map(tile).join("")}</div>`;
const page = (inner: string) =>
  `<!doctype html><html><body><div id="events"><h2 class="elementor-heading-title">EVENTS</h2>${text("<p>Hver uge stabler vi events på benene.</p>")}${inner}</div>
  <div id="contact"><div class="ecs-posts" data-settings="{&quot;max_num_pages&quot;:9}"><article id="post-9" class="type-info---copenhagen"><h2 class="elementor-heading-title">KONTAKT</h2></article></div></div></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a tile into a row with one load of the events page, saying what it is", async () => {
    const { out, calls } = await run(page(list([{ id: 1913, title: "Året der gik &#8211; Quiz" }])), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://kappabar.dk/copenhagen/events/"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "1913",
        title: "Året der gik – Quiz",
        date: "2030-12-18",
        time: "19:00",
        endTime: null,
        venue: "Kappa Bar CPH",
        address: "Rådhusstræde 4A, 1466 København K",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: null,
        soldOut: null,
        cancelled: false,
        url: "https://kappabar.dk/copenhagen/events/#post-1913",
        ticketUrl: null,
        description: null,
      },
    ]);
  });

  test("two on one day are two rows, soonest first, and only the period's", async () => {
    const body = page(list([{ title: "Late", start: "2030-12-18 20:00:00" }, { title: "Early", start: "2030-12-18 17:00:00" }, { title: "Last week", start: "2030-11-27 19:00:00" }, { title: "Next year", start: "2031-01-08 19:00:00" }]));
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.id, e.title])).toEqual([["2", "Early"], ["1", "Late"]]);
  });

  test("another text in a tile is its description, and --query searches it and the title", async () => {
    const body = page(list([{ title: "Kappa 3 Kamp", more: "Planted turnering i Mario Kart" }, { title: "Pokémon Quiz" }]));
    expect((await run(body, PERIOD)).out.events[0]).toMatchObject({ title: "Kappa 3 Kamp", description: "Planted turnering i Mario Kart" });
    expect((await run(body, { ...PERIOD, query: "mario kamp" })).out.events.map((e: any) => e.title)).toEqual(["Kappa 3 Kamp"]);
    expect((await run(body, { ...PERIOD, query: "pokemon" })).out.events.map((e: any) => e.title)).toEqual(["Pokémon Quiz"]);
  });

  test("sold out leaves the title, cancelled ones come only with --include-cancelled", async () => {
    const body = page(list([{ title: "A Quiz &#8211; UDSOLGT" }, { title: "AFLYST: B Quiz" }]));
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["A Quiz", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["A Quiz", true, false], ["B Quiz", null, true]]);
  });

  test("an event of another Kappa Bar is not a row", async () => {
    const { out } = await run(page(list([{ title: "Here" }, { title: "Aarhus Quiz", type: "event---aarhus" }])), PERIOD);
    expect(out.events.map((e: any) => e.title)).toEqual(["Here"]);
  });

  test("not complete: an unreadable tile of the period, the limit, a second page, and a period with today in it", async () => {
    expect((await run(page(list([{}, { title: "" }])), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page(list([{}, { title: "", start: "2031-01-08 19:00:00" }])), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(page(list([{}, { start: "Snart" }])), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    const cut = (await run(page(list([{}, {}])), { ...PERIOD, limit: 1 })).out;
    expect([cut.total, cut.events.length, cut.complete]).toEqual([2, 1, false]);
    expect((await run(page(list([{}], 2)), PERIOD)).out).toMatchObject({ total: 1, complete: false });
    expect((await run(page(list([{}])), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("no list is no events, but not complete; a list or a page of another shape is Drift", async () => {
    expect((await run(page(""), PERIOD)).out).toMatchObject({ events: [], unreadable: 0, complete: false });
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page(list([])), PERIOD))).kind).toBe("drift");
    expect((await failure(run(page(list([{ start: "" }, { start: "18. december" }])), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page(list([{}])), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(startOf(["Planted", "2030-12-18 19:30:00"])).toEqual({ date: "2030-12-18", time: "19:30" });
  expect(startOf(["2030-12-18 00:00:00"])).toEqual({ date: "2030-12-18", time: null });
  expect([startOf(["2030-02-30 19:00:00"]), startOf([null])]).toEqual([null, null]);
  expect([pagesOf('{"max_num_pages":2}'), pagesOf("{}"), pagesOf(null)]).toEqual([2, null, null]);
  expect(statusOf("Planted Quiz UDSKUDT")).toEqual({ title: "Planted Quiz", soldOut: null, cancelled: true });
  expect(statusOf("UDSOLGT! Planted Quiz")).toEqual({ title: "Planted Quiz", soldOut: true, cancelled: false });
  for (const title of ["Planted Quiz NÆSTEN UDSOLGT", "CANCELLED SHOWS QUIZ", "Planted Aflyst Quiz"]) expect(statusOf(title)).toEqual({ title, soldOut: null, cancelled: false });
  expect(statusOf("Planted Quiz – Hosted by Planted")).toEqual({ title: "Planted Quiz – Hosted by Planted", soldOut: null, cancelled: false });
});
