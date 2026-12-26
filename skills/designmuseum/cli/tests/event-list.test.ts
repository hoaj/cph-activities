import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { clockOf, daysOf, isForMembers, priceOf, slugOf, statusOf, themesOf } from "../src/lib/events";
import listEnglishEvents from "../src/operations/listEnglishEvents";
import listEvents from "../src/operations/listEvents";
import site from "../src/site";
import { failure, fakeFetch, html, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type E = { slug?: string; kind?: string; days?: string[]; tags?: string[]; title?: string; text?: string; period?: string[]; time?: string; en?: boolean };
type P = { facts?: string; text?: string; subheading?: string };
const attr = (v: unknown) => JSON.stringify(v).replace(/"/g, "&quot;");
// The markup of an entry in the calendar and of an event's own page, as captured.
const entry = (e: E) => `<div class="event" data-tags="${e.tags ? attr(e.tags) : ""}" data-type="${e.kind ?? "single"}" data-day="${attr(e.days ?? ["2030-12-20"])}">
  <a href="https://designmuseum.dk/${e.en ? "en/" : ""}event/${e.slug ?? "planted-talk"}/"><div class="event__content"><h3 class="event__header">${e.title ?? "Planted talk"}</h3><span class="event__description"><p>${e.text ?? "A &amp; B."}</p></span>
  <div class="event__time"><div class="event__dates">${(e.period ?? ["2030-12-20"]).map((d) => `<time datetime="${d}T13:34:18+00:00"><span class="day">x</span></time>`).join(" — ")}</div>
  <div class="event__weekday"><div class="event__weekday__day"><span class="weekday">fre</span></div><div class="event__weekday__time"><span class="time">${e.time ?? "17:00"}</span></div></div></div></div></a></div>`;
const calendar = (entries: E[]) => `<!doctype html><html><body><main><div class="events"><div class="events__events"><div class="events__filter"></div>${entries.map(entry).join("")}</div></div></main></body></html>`;
const FACTS = `<p><strong>Sted</strong><br />Festsalen.</p><p><strong>Dato og tidspunkt<br /></strong>Fredag den 20. december kl. 17.00-18.30. Dørene åbner kl. 16.30.</p>
  <p><strong>Pris<br /></strong><strong>Almindelig billet:</strong> 120 kroner. Billetten inkluderer et glas vin.<br /><strong>Studerende eller årskortholdere: </strong>90 kroner.</p>
  <p><a class="btn" href="//shop.designmuseum.dk/vare/planted/"><span class="btn__text">TILMELD DIG HER</span></a></p><p><strong>Bemærk:</strong> Museets udstillinger kræver entrébillet.</p>`;
const event = (p: P = {}) => `<!doctype html><html><body><main><div class="standard__intro__heading"><p class="subheading">${p.subheading ?? "Det sker"}</p><h1>Planted</h1></div>
  <div class="standard__intro__meta">${p.facts ?? FACTS}</div><div class="standard__intro__content">${p.text ?? "<p>A planted text.</p>"}<div class="standard__event__link"><a href="https://designmuseum.dk/event"><span>Se kalender</span></a></div></div></main></body></html>`;

const run = async (entries: E[], pages: Record<string, P>, args: Record<string, unknown>, english: E[] = []) => {
  const f = fakeFetch((req) => {
    const path = new URL(req.url).pathname;
    if (path === "/event/") return html(calendar(entries));
    if (path === "/en/event/") return html(calendar(english));
    const page = pages[path.split("/").at(-2)!];
    return page ? html(event(page)) : html("not found", 404);
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const when = (text: string, price = "Gratis, men tilmelding er nødvendig.") => `<p><strong>Dato og tid</strong><br />${text}</p><p><strong>Entré</strong><br />${price}</p>`;
const starts = (out: any) => out.events.map((e: any) => [e.date, e.time, e.endTime]);
const TOUR: E = { slug: "planted-tour", kind: "permanent", days: ["sunday"], tags: ["omvisninger"], title: "Gratis omvisninger: NYT TEMA", period: [], time: "14:00" };
const TOUR_PAGE: P = {
  facts: when("Alle søndage fra kl. 14.00-15.00. En tilsvarende gratis omvisning på engelsk starter kl. 16.00.", "Omvisningen kræver en entrébillet til museet eller årskort."),
  text: "<p>Hver søndag.</p><h3><strong>8. december 2030: Planted theme</strong></h3><p>Its text.</p><h3>9. december 2030: Monday theme</h3><p>Other text.</p>",
};

describe("event list", () => {
  test("reads an event from the calendar and its own page, saying what it is", async () => {
    const { out, calls } = await run([{ tags: ["talks"] }], { "planted-talk": {} }, PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://designmuseum.dk/event/", "https://designmuseum.dk/event/planted-talk/", "https://designmuseum.dk/en/event/"]);
    expect(calls.every((c) => c.headers["user-agent"]!.startsWith("cph-activities "))).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-talk-2030-12-20-1700",
        title: "Planted talk",
        tags: ["talks"],
        date: "2030-12-20",
        time: "17:00",
        endTime: "18:30",
        venue: "Designmuseum Danmark",
        room: "Festsalen",
        address: "Bredgade 68, 1260 København K",
        area: "cph",
        priceDKK: 120,
        free: false,
        priceText: "Almindelig billet: 120 kroner. Studerende eller årskortholdere: 90 kroner.",
        soldOut: null,
        cancelled: false,
        url: "https://designmuseum.dk/event/planted-talk/",
        ticketUrl: "https://shop.designmuseum.dk/vare/planted/",
        description: "A & B.\nA planted text.",
      },
    ]);
  });

  test("two starts on one day are two rows, with an id each", async () => {
    const { out } = await run([{}], { "planted-talk": { facts: when("Fredag den 20. december<br />Kl. 10.00-12.30<br />Kl. 13.30-16.00") } }, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([["planted-talk-2030-12-20-1000", "10:00", "12:30"], ["planted-talk-2030-12-20-1330", "13:30", "16:00"]]);
  });

  test("a recurring event is on the days its page names, not every week the calendar fills in", async () => {
    const club: E = { kind: "recurring", days: ["2030-12-01", "2030-12-08", "2030-12-15", "2030-12-22"], period: ["2030-12-01", "2030-12-29"], time: "10:30" };
    const { out } = await run([club], { "planted-talk": { facts: when("Søndag den 1. december<br />Kl. 10.30-12.30<br />Søndag den 29. december<br />Kl. 10.30-12.30") } }, PERIOD);
    expect(starts(out)).toEqual([["2030-12-01", "10:30", "12:30"], ["2030-12-29", "10:30", "12:30"]]);
    expect(out.complete).toBe(true);
    // a period over New Year: the year is the calendar's
    const winter = { ...club, days: [], period: ["2030-12-19", "2031-01-16"] };
    const both = await run([winter], { "planted-talk": { facts: when("Torsdage den 19. december og 16. januar kl. 17-19") } }, { from: "2030-12-01", to: "2031-01-31" });
    expect(starts(both.out)).toEqual([["2030-12-19", "17:00", "19:00"], ["2031-01-16", "17:00", "19:00"]]);
  });

  test("a recurring event whose page names no days, or a period, or a day outside the calendar's, is unreadable", async () => {
    const e: E = { kind: "recurring", days: [], period: ["2030-12-01", "2030-12-29"] };
    for (const text of ["To torsdage om måneden fra kl. 18.00-20.00.", "Fra 10. til 14. december kl. 10-15.", "Søndag den 5. januar kl. 10-12."]) {
      expect((await run([e], { "planted-talk": { facts: when(text) } }, PERIOD)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    }
  });

  test("a recurring event that is on every week but some, or has a deadline among its days, is unreadable", async () => {
    const e: E = { kind: "recurring", days: [], period: ["2030-12-01", "2030-12-29"] };
    for (const text of ["Hver søndag kl. 10-12 undtagen den 15. december.", "Alle søndage fra den 1. december kl. 10-12.", "Søndag den 22. december kl. 10-12. Tilmelding senest den 15. december."]) {
      expect((await run([e], { "planted-talk": { facts: when(text) } }, PERIOD)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    }
  });

  test("one day that is cancelled or sold out says nothing of the other days", async () => {
    const all = { ...PERIOD, includeCancelled: true };
    const status = (out: any) => out.events.map((e: any) => [e.date.slice(8), e.title, e.soldOut, e.cancelled]);
    const club: E = { kind: "recurring", days: [], period: ["2030-12-01", "2030-12-29"], title: "Club" };
    const two = when("Søndag den 1. december kl. 10-12 (AFLYST)<br />Søndag den 29. december kl. 10-12", "50 kr. Værkstedet den 1. december er udsolgt.");
    expect(status((await run([club], { "planted-talk": { facts: two } }, all)).out)).toEqual([["01", "Club", null, true], ["29", "Club", null, false]]);
    const facts = `<p>Bemærk: Omvisningen den 1. december er aflyst.</p>${TOUR_PAGE.facts}`;
    const text = "<h3>8. december 2030: AFLYST</h3><h3>15. december 2030: Ingen omvisning</h3><h3>22. december 2030: UDSOLGT: Planted</h3>";
    const { out } = await run([TOUR], { "planted-tour": { facts, text } }, PERIOD);
    expect(status(out)).toEqual([["22", "Gratis omvisninger: Planted", true, false], ["29", "Gratis omvisninger: NYT TEMA", null, false]]);
    expect((await run([TOUR], { "planted-tour": { facts, text } }, all)).out.total).toBe(5);
    // a date in English is not read: say that something may be wrong
    const english = { "tour-en": { facts: "<p>Note: The tour on December 8 is cancelled.</p><p><strong>Date and time</strong><br />Every Sunday, 16.00-17.00.</p>" } };
    expect((await run([], english, PERIOD, [{ ...TOUR, en: true, slug: "tour-en", time: "4:00 pm" }])).out).toMatchObject({ total: 5, unreadable: 1, complete: false });
  });

  test("an exhibition, on in the opening hours, is no row", async () => {
    const e: E = { kind: "recurring", days: [], period: ["2030-11-30", "2030-12-30"], time: "10:00" };
    const { out } = await run([e], { "planted-talk": { facts: when("I hele museets åbningstid fra 30. november til 30. december.", "Der er fri adgang.") } }, PERIOD);
    expect(out).toMatchObject({ total: 0, unreadable: 0, complete: true });
  });

  test("the Sunday tour: each Sunday but those the museum is closed on, with the day's theme, and an extra day the page names", async () => {
    const { out } = await run([TOUR], { "planted-tour": TOUR_PAGE }, PERIOD);
    expect(out.events.map((e: any) => [e.date, e.time, e.endTime, e.title, e.description])).toEqual([
      ["2030-12-01", "14:00", "15:00", "Gratis omvisninger: NYT TEMA", "A & B."],
      ["2030-12-08", "14:00", "15:00", "Gratis omvisninger: Planted theme", "Its text."],
      ["2030-12-09", "14:00", "15:00", "Gratis omvisninger: Monday theme", "Other text."],
      ["2030-12-15", "14:00", "15:00", "Gratis omvisninger: NYT TEMA", "A & B."],
      ["2030-12-22", "14:00", "15:00", "Gratis omvisninger: NYT TEMA", "A & B."],
      ["2030-12-29", "14:00", "15:00", "Gratis omvisninger: NYT TEMA", "A & B."],
    ]);
    expect(out.events[0]).toMatchObject({ free: null, priceDKK: null, priceText: "Omvisningen kræver en entrébillet til museet eller årskort." });
    // 24 December 2028 is a Sunday
    expect((await run([TOUR], { "planted-tour": TOUR_PAGE }, { from: "2028-12-24", to: "2028-12-24" })).out.events).toEqual([]);
  });

  test("of the English calendar only the weekly tour at an hour of its own, and its page only when it is on", async () => {
    const english: E[] = [{ ...TOUR, en: true, slug: "tour-in-danish", time: "2:00 pm" }, { ...TOUR, en: true, slug: "free-tour", title: "Free guided tour", time: "4:00 pm" }, { en: true, slug: "planted-talk-en" }];
    const pages = { "planted-tour": TOUR_PAGE, "free-tour": { facts: "<p><strong>Date and time</strong><br />Every Sunday, 16.00-17.00.</p><p><strong>Admission</strong><br />The guided tour requires an entrance ticket to the museum.</p>" } };
    const sunday = await run([TOUR], pages, { from: "2030-12-08" }, english);
    expect(sunday.out.events.map((e: any) => [e.title, e.time, e.endTime, e.free, e.url])).toEqual([
      ["Gratis omvisninger: Planted theme", "14:00", "15:00", null, "https://designmuseum.dk/event/planted-tour/"],
      ["Free guided tour", "16:00", "17:00", null, "https://designmuseum.dk/en/event/free-tour/"],
    ]);
    const monday = await run([TOUR], pages, { from: "2030-12-02" }, english);
    expect(monday.out).toMatchObject({ total: 0, complete: true });
    expect(monday.calls.map((c) => new URL(c.url).pathname)).toEqual(["/event/", "/event/planted-tour/", "/en/event/"]);
  });

  test("what is only for holders of an annual pass is left out, unasked when the calendar says so", async () => {
    const { out, calls } = await run(
      [{ slug: "pass-day", title: "UDSOLGT: KUN MED ÅRSKORT: Tag en ven med" }, { slug: "smile" }, { slug: "pass" }, {}],
      { smile: { facts: `<p>Arrangementet er eksklusivt for årskortholdere og gratis at deltage i.</p>${when("Fredag den 20. december kl. 17-18")}` }, pass: { subheading: "ÅRSKORT" }, "planted-talk": {} },
      PERIOD,
    );
    expect(out.events.map((e: any) => e.id)).toEqual(["planted-talk-2030-12-20-1700"]);
    expect(out.complete).toBe(true);
    expect(calls.some((c) => c.url.includes("pass-day"))).toBe(false);
  });

  test("sold out by the title or the page; cancelled ones come only with --include-cancelled", async () => {
    const entries: E[] = [{ slug: "a", title: "Udsolgt: Talk: A" }, { slug: "b", title: "B" }, { slug: "c", title: "AFLYST: C" }];
    const pages = { a: {}, b: { facts: when("Fredag den 20. december kl. 17-18", "Arrangementet er udsolgt.") }, c: {} };
    const rows = async (a: object) => (await run(entries, pages, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.soldOut, e.cancelled]);
    expect(await rows({})).toEqual([["Talk: A", true, false], ["B", true, false]]);
    expect(await rows({ includeCancelled: true })).toEqual([["Talk: A", true, false], ["B", true, false], ["C", null, true]]);
  });

  test("asks only for the pages of the period, and --query searches the title and the text", async () => {
    const entries: E[] = [{ slug: "a", title: "Broderi" }, { slug: "b" }, { slug: "later", days: ["2031-02-01"], period: ["2031-02-01"] }];
    const { out, calls } = await run(entries, { a: {}, b: {} }, { ...PERIOD, query: "broderi planted" });
    expect(out.events.map((e: any) => e.title)).toEqual(["Broderi"]);
    expect(calls.some((c) => c.url.includes("later"))).toBe(false);
  });

  test("not complete: an entry with no link or no date, the limit, and a period with today in it", async () => {
    const pages = { "planted-talk": {}, b: {} };
    expect((await run([{}, { slug: "" }], pages, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([{}, { slug: "b", days: [], period: [] }], pages, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([{}, { slug: "b" }], pages, { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run([{}], pages, { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty calendar is an empty list; one that is gone, that cannot be read, or an event's page of another shape, is Drift", async () => {
    expect((await run([], {}, PERIOD)).out).toMatchObject({ events: [], complete: true });
    const other = async (body: string) => {
      const f = fakeFetch(() => html(body));
      const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
      return failure(Promise.resolve(eventList.run((eventList.args as any).parse(PERIOD), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })));
    };
    expect((await other("<!doctype html><html><body><p>New design</p></body></html>")).kind).toBe("drift");
    expect((await other(calendar([{ title: "" }, { time: "" }]))).kind).toBe("drift");
    // the calendar's markup where an event's page should be
    expect((await other(calendar([{}]))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run([], {}, { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(["18:45", "4:00 pm", "12:15 am", "12:00 pm", "8.30", "Snart", "25:00"].map(clockOf)).toEqual(["18:45", "16:00", "00:15", "12:00", "08:30", null, null]);
  expect([slugOf("https://designmuseum.dk/event/a-b/"), slugOf("https://designmuseum.dk/en/event/c/"), slugOf("https://designmuseum.dk/event/"), slugOf(null)]).toEqual(["a-b", "c", null, null]);
  expect(statusOf("Talk (UDSOLGT)")).toEqual({ title: "Talk", soldOut: true, cancelled: false });
  const days = (...lines: string[]) => daysOf(lines).days.map((d) => `${d.day}.${d.month} ${d.hours.map((h) => `${h.time}-${h.endTime}`).join()}`);
  expect(days("8. og 15. oktober kl. 17.30–19.30.")).toEqual(["8.oktober 17:30-19:30", "15.oktober 17:30-19:30"]);
  expect(days("Lørdag den 5. april kl. 10 og 13.")).toEqual(["5.april 10:00-null,13:00-null"]);
  expect(days("Søndag den 15. Marts klokken 13.00-15.00. Dørene åbner kl. 12.30.")).toEqual(["15.Marts 13:00-15:00"]);
  const page = { heading: "x", subheading: null, facts: [], links: [], themes: ["27. december: A", "3. januar: B", "4. januar 2031: C", "Om omvisningen"], text: ["27. december: A", "a", "3. januar: B", "Se kalender"] };
  // a theme's date has no year: the one nearest today
  expect([...themesOf(page, "2030-12-20")]).toEqual([["2030-12-27", { title: "A", text: "a" }], ["2031-01-03", { title: "B", text: null }], ["2031-01-04", { title: "C", text: null }]]);
  const price = (...lines: string[]) => [priceOf(lines).free, priceOf(lines).priceDKK];
  expect(price("Værkstedet er gratis. Bemærk, at entré til museets udstillinger er ikke inkluderet.")).toEqual([true, 0]);
  expect(price("Der er fri adgang til julebordet, og det kræver ikke entrébillet.")).toEqual([true, 0]);
  expect(price("Gratis med entré.")).toEqual([null, null]);
  expect(price("Værkstedet er gratis med CopenPay, og du behøver ingen tilmelding.")).toEqual([null, null]);
  expect(price("Gratis for børn under 18 år.")).toEqual([null, null]);
  expect(price("Børn: 115 kroner.", "Voksne: 185 kroner.")).toEqual([false, 185]);
  expect(price()).toEqual([null, null]);
  // a discount for them is not a members-only event
  expect(["Adgang kun med entrébillet eller årskort.", "Kun med årskort eller entrébillet.", "Gratis kun med årskort, ellers 100 kr."].map((s) => isForMembers(s))).toEqual([false, false, false]);
  expect(["Kun for klubmedlemmer", "Kun adgang for medlemmer af klubben", "Eksklusivt arrangement for årskortholdere", "Gratis, kun for årskortholdere"].map((s) => isForMembers(s))).toEqual([true, true, true, true]);
  expect([isForMembers("Årskortholdere: 50 kroner med årskort"), isForMembers("ONLY WITH ANNUAL PASS: Bring a friend")]).toEqual([false, true]);
});

test("the host's \"One moment, please...\" page is Imunify360 refusing the address, never Drift (#412)", async () => {
  const wall = `<!DOCTYPE html><html lang="en"><head><title>One moment, please...</title></head><body><div id="outer-container"><div id="container"><div class="throbber"><svg class="spinner"></svg></div><div id="text">Please wait while your request is being verified...</div></div></div></body></html>`;
  for (const op of [listEvents, listEnglishEvents]) {
    const e = await failure(new Client(site, makeDeps(fakeFetch(() => html(wall)).fetch, home.dir).deps, { confirm: false }).call(op, {}));
    expect([op.name, e.kind, e.details.blocked]).toEqual([op.name, "network", "imunify360"]);
  }
});
