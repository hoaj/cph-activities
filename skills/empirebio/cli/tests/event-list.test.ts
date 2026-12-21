import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { readHeading, selectEvents, statusOf, toRows, type Block } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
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

const TICKET = "https://billet.empirebio.dk/billetter/10001/20001?org=141";
type E = { kicker?: string; title?: string; text?: string; link?: string; button?: string };
// The markup of a block on the events page, as captured: the button's text stands twice, the second time in its cover.
const block = (e: E) => `<div class="wpb_single_image wpb_content_element"><figure class="wpb_wrapper vc_figure"></figure></div>
  <div class="wpb_text_column wpb_content_element vc_custom_1 no-margin"><div class="wpb_wrapper">
    <h6>${e.kicker ?? "FORPREMIERE / 22. DECEMBER 2030 KL. 19:30"}</h6><h2>${e.title ?? "PLANTET FILMKLUB: <em>FILMEN</em>"}</h2>
    ${e.text ?? "<p>En plantet tekst.<br />Mere af den.</p><p>Og <em>slut</em>.</p>"}
    <a itemprop="url" href="${e.link ?? TICKET}" class="edgtf-btn edgtf-btn-small"><span class="edgtf-btn-text">${e.button ?? "Køb billetter her"}</span>
      <div class="edgtf-btn-cover"><span class="edgtf-btn-text edgtf-btn-cover-text"><span>${e.button ?? "Køb billetter her"}</span></span></div></a></div></div>`;
const STANDING = block({ kicker: "MUSIK I MØRKET", title: "PITCHBLACK PLAYBACK", link: "https://www.empirebio.dk/pitchblack-playback/", button: "Læs mere her" });
const page = (events: E[]) =>
  `<!doctype html><html><body><h1>Events</h1><div class="edgtf-page-content-holder"><div class="wpb_text_column"><div class="wpb_wrapper"><p>Her finder du det fulde overblik.</p></div></div>${STANDING}${events.map(block).join("")}</div></body></html>`;
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a block into a row with one load of the events page, saying what it is", async () => {
    const { out, calls } = await run(page([{}]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://www.empirebio.dk/events/"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("cph-activities ");
    // the page's introduction and its standing block are no events
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "2030-12-22-1930-plantet-filmklub-filmen",
        title: "PLANTET FILMKLUB: FILMEN",
        category: "FORPREMIERE",
        date: "2030-12-22",
        time: "19:30",
        endTime: null,
        venue: "Empire Bio",
        address: "Guldbergsgade 29F, 2200 København N",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: null,
        soldOut: null,
        cancelled: false,
        url: "https://www.empirebio.dk/events/",
        ticketUrl: TICKET,
        description: "En plantet tekst. Mere af den.\nOg slut.",
      },
    ]);
  });

  test("two starts on a day, and two days, are rows of their own", async () => {
    const { out } = await run(page([{ kicker: "KONCERTFILM / 22. DEC. 2030 KL. 17:15 + 19:30" }, { kicker: "SÆRVISNINGER / 26. &amp; 27. DEC. 2030 KL. 12:30", title: "B" }]), PERIOD);
    expect(out.events.map((e: any) => [e.date, e.time])).toEqual([["2030-12-22", "17:15"], ["2030-12-22", "19:30"], ["2030-12-26", "12:30"], ["2030-12-27", "12:30"]]);
    expect(new Set(out.events.map((e: any) => e.id)).size).toBe(4);
  });

  test("an event with a page of its own on the site links to it", async () => {
    const { out } = await run(page([{ link: "https://www.empirebio.dk/plantet-bogklub/", button: "Læs mere" }]), PERIOD);
    expect(out.events[0]).toMatchObject({ url: "https://www.empirebio.dk/plantet-bogklub/", ticketUrl: null });
  });

  test("sold out leaves the title, cancelled ones come only with --include-cancelled", async () => {
    const body = page([
      { title: "A &#8211; UDSOLGT" },
      { title: "B", button: "Udsolgt" },
      { title: "C", kicker: "FORPREMIERE / 22. DECEMBER 2030 KL. 19:30 / UDSOLGT" },
      { title: "AFLYST", kicker: "PLANTET BOGKLUB / 22. DECEMBER 2030 KL. 19:30" },
      { title: "D (UDSKUDT)" },
      { title: "E – AFLYST PGA. SYGDOM" },
    ]);
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    const on = [["A", true, false], ["B", true, false], ["C", true, false]];
    expect(await rows({})).toEqual(on);
    // a cancelled evening's title is gone: its series names it
    expect(await rows({ includeCancelled: true })).toEqual([...on, ["PLANTET BOGKLUB", null, true], ["D", null, true], ["E", null, true]]);
  });

  test("leaves out what only members can enter, not what gives members something extra", async () => {
    const body = page([
      { title: "A", text: "<p>Visningen er kun for medlemmer.</p>" },
      { title: "B", text: "<p>This screening is for Cineville members only.</p>" },
      { title: "C", text: "<p>Forbeholdt Klub Empires medlemmer!</p>" },
      { title: "D", text: "<p>Come with your friends and other Cineville members! First drink is free for Cineville members.</p>" },
      { title: "E", text: "<p>15 kr. rabat, kun for medlemmer.</p>" },
      { title: "F", text: "<p>Gratis forpremiere kun for medlemmer af Klub Empire.</p>" },
      { title: "G", text: "<p>Visningen er kun for Klub Empire-medlemmer.</p>" },
      { title: "H", text: "<p>Deltagelse kræver medlemskab af Klub Empire.</p>" },
      { title: "I", kicker: "MEDLEMSFORPREMIERE / 22. DECEMBER 2030 KL. 19:30" },
    ]);
    expect((await run(body, PERIOD)).out).toMatchObject({ unreadable: 0, complete: true, events: [{ title: "D" }, { title: "E" }] });
  });

  test("leaves out what is not announced yet", async () => {
    const body = page([{}, { kicker: "FORPREMIERE / TBA.", title: "Coming soon", link: "https://empirebio.dk" }, { kicker: "FORPREMIERE / TBA" }, { title: "COMING SOON" }]);
    expect((await run(body, PERIOD)).out).toMatchObject({ total: 1, unreadable: 0, complete: true });
  });

  test("soonest first, only the period's, and --query searches the title, the category and the text", async () => {
    const body = page([
      { title: "Late", kicker: "TALK / 23. DECEMBER 2030 KL. 19:00" },
      { title: "Early", kicker: "PLANTÉT FILMKLUB / 22. DECEMBER 2030 KL. 12:00" },
      { title: "Next year", kicker: "TALK / 2. JANUAR 2031 KL. 19:00" },
    ]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["Early", "Late"]);
    expect((await run(body, { ...PERIOD, query: "plantet filmklub slut" })).out.events.map((e: any) => e.title)).toEqual(["Early"]);
  });

  test("not complete: an unreadable event of the period, the limit, and a period with today in it", async () => {
    expect((await run(page([{}, { title: "" }]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(page([{}, { title: "", kicker: "TALK / 2. JANUAR 2031" }]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    // tickets on sale and no heading or title, tickets on sale and no date, or a date that does not exist
    expect((await run(page([{}, { kicker: "", title: "" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{}, { kicker: "FORPREMIERE" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{}, { kicker: "TALK / 31. FEBRUAR 2030 KL. 19:00" }]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page([{}, { title: "B" }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{}]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("no events beside the standing blocks is an empty list; another layout, or none that can be read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run('<!doctype html><html><body><div class="edgtf-page-content-holder"><p>New blocks</p></div></body></html>', PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ kicker: "FORPREMIERE" }, { title: "" }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("the heading", () => {
  const read = (s: string, today = "2030-12-10") => readHeading(s, today).showings?.map((x) => [x.date, x.time, x.endTime].filter(Boolean).join(" ")) ?? null;

  test("the year it does not write: the coming one, or the one just gone for an entry that still stands", () => {
    expect(read("TALK / 21. DECEMBER KL. 20:00")).toEqual(["2030-12-21 20:00"]);
    expect(read("TALK / 3. FEBRUAR kl. 19:00")).toEqual(["2031-02-03 19:00"]);
    expect(read("TALK / 21. DECEMBER KL. 20:00", "2031-01-05")).toEqual(["2030-12-21 20:00"]);
    expect(read("TALK / 30. dec. – 1. jan.")).toEqual(["2030-12-30", "2030-12-31", "2031-01-01"]);
  });

  test("the ways the cinema has written dates and clocks", () => {
    expect(read("SÆRVISNING / 7. maj. kl. 19.45", "2030-05-01")).toEqual(["2030-05-07 19:45"]);
    expect(read("KONCERTFILM / 7. maj kl. 20:00 + 11. maj kl. 17:00", "2030-05-01")).toEqual(["2030-05-07 20:00", "2030-05-11 17:00"]);
    expect(read("FORPREMIERE / 28. FEB. + 1. MAR. kl. 12:30")).toEqual(["2031-02-28 12:30", "2031-03-01 12:30"]);
    expect(read("KONCERTFILM / 17. + 21. september", "2030-09-01")).toEqual(["2030-09-17", "2030-09-21"]);
    expect(read("SÆRVISNINGER / 7.-10. august kl. 19:30", "2030-08-01")).toEqual(["2030-08-07 19:30", "2030-08-08 19:30", "2030-08-09 19:30", "2030-08-10 19:30"]);
    expect(read("FILM / 20. – 21. feb. + 28. feb. – 1. mar.")).toEqual(["2031-02-20", "2031-02-21", "2031-02-28", "2031-03-01"]);
    expect(read("TALK / 11. januar kl. 19-21.30")).toEqual(["2031-01-11 19:00 21:30"]);
  });

  test("what stands before the date is the category", () => {
    expect(readHeading("BOGKLUB / KAMPDAG SPECIAL / 6. mar. kl. 19:00", "2030-12-10").category).toBe("BOGKLUB / KAMPDAG SPECIAL");
    expect(readHeading("25 ÅRS JUBILÆUM / 25. januar kl. 14:30", "2030-12-10")).toEqual({ category: "25 ÅRS JUBILÆUM", showings: [{ date: "2031-01-25", time: "14:30", endTime: null }] });
  });

  test("none, and one that cannot be read", () => {
    expect(read("FORFATTERTALKS")).toEqual([]);
    expect([read("TALK / 24/1 kl. 19"), read("TALK / 24. januar kl. 29:00"), read("TALK / 24. januar, døre 18:30")]).toEqual([null, null, null]);
  });
});

test("helpers", () => {
  expect(statusOf("AFLYST: Planted")).toEqual({ title: "Planted", soldOut: null, cancelled: true });
  expect(statusOf("Planted – EKSTRAVISNING")).toEqual({ title: "Planted – EKSTRAVISNING", soldOut: null, cancelled: false });
  const b: Block = { kicker: "TALK / 21. DECEMBER KL. 20:00", title: "Planted", text: [], button: null, link: null };
  expect(toRows(b, "2030-12-10")).toMatchObject([{ date: "2030-12-21", ticketUrl: null, description: null }]);
  // the same entry put up twice is one showing
  expect(selectEvents([b, b], { today: "2030-12-10", from: "2030-12-20", to: "2030-12-22", includeCancelled: false, limit: 9 })).toMatchObject({ total: 1, complete: true });
});
