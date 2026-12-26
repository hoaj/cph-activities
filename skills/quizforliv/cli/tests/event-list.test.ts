import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { clockOf, dateOf, priceOf } from "../src/lib/events";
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

type C = { title?: string; badge?: string; day?: string; clock?: string; place?: string; price?: string; action?: string; link?: string | null; facebook?: string | null };
const TICKET = "https://quizforliv.dk/billetter-til-planted-quiz/";
const FACEBOOK = "https://fb.example/e/planted";
const item = (icon: string, text: string) => `<li class="qfl-quiz-card__meta-item"> <span class="qfl-quiz-card__icon" aria-hidden="true">${icon}</span> <span> ${text} </span></li>`;
// The markup of a card in the list, as captured.
const card = (c: C) => `<article class="qfl-quiz-card">
  ${c.link === null ? "" : `<a class="qfl-quiz-card__hit" href="${c.link ?? TICKET}"> <span class="qfl-quiz-card__sr-only">Planted – Køb billet</span> </a>`}
  <div class="qfl-quiz-card__media"> <img class="qfl-quiz-card__image" src="/p.png" alt="" /> <span class="qfl-quiz-card__badge">${c.badge ?? "FODBOLD"}</span></div>
  <div class="qfl-quiz-card__body"><h3 class="qfl-quiz-card__title">${c.title ?? "Planted quiz på Pub &#038; Sport &#8211; En del af DM"}</h3>
  <ul class="qfl-quiz-card__meta">${item("📅", c.day ?? "Søndag 22. december")}${item("🕒", c.clock ?? "19.00–21.15")}${item("📍", c.place ?? "Pub &#038; Sport &#8211; København")}${item("👥", "Maks. 4 pr. hold")}${item("💰", c.price ?? "200 kr. pr. holdbillet")}</ul>
  <div class="qfl-quiz-card__footer">${c.facebook === null ? "" : `<a class="qfl-quiz-card__facebook" href="${c.facebook ?? FACEBOOK}"> Se Facebook-event </a>`} <span class="qfl-quiz-card__cta" aria-hidden="true"> ${c.action ?? "Køb billet"} </span></div></div></article>`;
const page = (months: Record<string, C[]>) =>
  `<!doctype html><html><body><section class="qfl-live-quizzes-page"><h2>Find din næste quiz</h2><div class="qfl-live-quizzes-months">${Object.entries(months)
    .map(([heading, cards]) => `<section class="qfl-live-quizzes-month"><h3 class="qfl-live-quizzes-month__heading"> <span class="qfl-live-quizzes-month__label">${heading}</span></h3><div class="qfl-live-quizzes">${cards.map(card).join("")}</div></section>`)
    .join("")}</div></section></body></html>`;
const december = (...cards: C[]) => page({ "December 2030": cards });
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };

describe("event list", () => {
  test("reads a card into a row with one load of the list, saying what it is", async () => {
    const { out, calls } = await run(december({}), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://quizforliv.dk/pubquizzer/"]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "2030-12-22-1900-pub-sport",
        title: "Planted quiz på Pub & Sport – En del af DM",
        category: "FODBOLD",
        date: "2030-12-22",
        time: "19:00",
        endTime: "21:15",
        venue: "Pub & Sport",
        address: "Vester Voldgade 9, 1552 København V",
        area: "kbh",
        // a ticket is for a team: never shown as what one person pays
        priceDKK: null,
        free: false,
        priceText: "200 kr. pr. holdbillet",
        soldOut: null,
        cancelled: false,
        url: TICKET,
        ticketUrl: TICKET,
        description: "Maks. 4 pr. hold",
      },
    ]);
  });

  test("a quiz with sign-up by e-mail and a price each; a bar whose address is not known", async () => {
    const { out } = await run(december({ link: null, price: "50 kr. pr. person", place: "ØB-Ølbar &#8211; København" }, { link: null, facebook: null, place: "Planted Bar &#8211; Frederiksberg" }), PERIOD);
    expect(out.events).toMatchObject([
      { id: "2030-12-22-1900-oeb-oelbar", address: "Østerbrogade 74, 2100 København Ø", priceDKK: 50, free: false, priceText: "50 kr. pr. person", url: FACEBOOK, ticketUrl: null },
      { venue: "Planted Bar", address: null, url: "https://quizforliv.dk/pubquizzer/", ticketUrl: null },
    ]);
  });

  test("two quizzes in one bar on one day are two rows, each with its own id", async () => {
    const { out } = await run(december({ clock: "20.30–22.00" }, { clock: "18.00–20.00" }), PERIOD);
    expect(out.events.map((e: any) => e.id)).toEqual(["2030-12-22-1800-pub-sport", "2030-12-22-2030-pub-sport"]);
  });

  test("quizzes in other towns are left out, readable or not", async () => {
    const { out } = await run(december({}, { place: "Planted Pub &#8211; Odense" }, { place: "To Planted &#8211; Aarhus", day: "Snart" }, { place: "Salen &#8211; Svendborg" }), PERIOD);
    expect(out).toMatchObject({ total: 1, unreadable: 0, complete: true });
    expect((await run(december({ place: "Planted Pub &#8211; Odense" }), PERIOD)).out).toMatchObject({ events: [], complete: true });
  });

  test("--city: another city's quizzes alone, with the addresses of its bars", async () => {
    const body = december({}, { place: "Børsen &#8211; Svendborg", clock: "18.00" }, { place: "Planted Bar &#8211; Gudme" }, { place: "Børsen &#8211; Odense" });
    const { out } = await run(body, { ...PERIOD, city: "svendborg" });
    expect(out.events.map((e: any) => [e.venue, e.address, e.area])).toEqual([["Børsen", "Gerritsgade 31, 5700 Svendborg", "svendborg"], ["Planted Bar", null, "svendborg"]]);
    expect((await run(body, PERIOD)).out.events.map((e: any) => [e.venue, e.area])).toEqual([["Pub & Sport", "kbh"]]);
  });

  test("the year is the month heading's, soonest first, and only the period's", async () => {
    const body = page({ "December 2030": [{ day: "Mandag 30. december", title: "Late" }, { day: "Mandag 2. december", title: "Early" }], "Januar 2031": [{ day: "Lørdag 4. januar", title: "Next year" }] });
    expect((await run(body, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["Early", "Late"]);
    expect((await run(body, { from: "2031-01-01", to: "2031-01-31" })).out.events).toMatchObject([{ title: "Next year", date: "2031-01-04" }]);
  });

  test("--query searches the title, the subject and the bar", async () => {
    const body = december({ title: "A", badge: "ALMEN VIDEN" }, { title: "B", clock: "20.00", place: "ØB-Ølbar &#8211; København" });
    const titles = async (query: string) => (await run(body, { ...PERIOD, query })).out.events.map((e: any) => e.title);
    expect([await titles("viden sport"), await titles("ølbar"), await titles("nothing")]).toEqual([["A"], ["B"], []]);
  });

  test("sold out leaves the title or stands on the button; cancelled ones come only with --include-cancelled", async () => {
    const body = december({ title: "A (UDSOLGT)", clock: "17.00" }, { title: "B", action: "Udsolgt", clock: "18.00" }, { title: "AFLYST: C", clock: "19.00" }, { title: "D", badge: "AFLYST", clock: "20.00" });
    const rows = async (a: object) => (await run(body, { ...PERIOD, ...a })).out.events.map((e: any) => [e.title, e.category, e.soldOut, e.cancelled]);
    const open = [["A", "FODBOLD", true, false], ["B", "FODBOLD", true, false]];
    expect(await rows({})).toEqual(open);
    expect(await rows({ includeCancelled: true })).toEqual([...open, ["C", "FODBOLD", null, true], ["D", null, null, true]]);
  });

  test("not complete: an unreadable quiz of the period, the limit, a period with today in it, a list with no quiz at all", async () => {
    expect((await run(december({}, { clock: "Aften" }), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(december({}, { day: "Snart" }), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(december({}, { place: "Hemmeligt" }), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(page({ "December 2030": [{}], "Januar 2031": [{ day: "Lørdag 4. januar", clock: "Aften" }] }), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(december({}, { clock: "21.30" }), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(december({}), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    expect((await run(page({}), PERIOD)).out).toMatchObject({ events: [], complete: false });
    // a quiz above the months, whose day names no year
    expect((await run(december({}).replace('<div class="qfl-live-quizzes-months">', (m) => card({ clock: "21.30" }) + m), PERIOD)).out).toMatchObject({ total: 1, complete: false });
  });

  test("a list that is gone, quizzes outside a month, or none that can be read, is Drift", async () => {
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(`<!doctype html><html><body><section class="qfl-live-quizzes-page">${card({})}</section></body></html>`, PERIOD))).kind).toBe("drift");
    expect((await failure(run(december({ day: "Snart" }, { clock: "Aften" }), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(december(), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect([dateOf("Mandag 4. januar", "Januar 2031"), dateOf("30. februar", "Februar 2031"), dateOf("Mandag 4. januar", null), dateOf(undefined, "Januar 2031")]).toEqual(["2031-01-04", null, null, null]);
  expect([clockOf("19.00–21.15"), clockOf("9:30"), clockOf(undefined)]).toEqual([{ time: "19:00", endTime: "21:15" }, { time: "09:30", endTime: null }, { time: null, endTime: null }]);
  expect([priceOf("Gratis"), priceOf("Gratis med billet"), priceOf("100 kr."), priceOf(null)]).toEqual([
    { priceDKK: 0, free: true },
    { priceDKK: null, free: null },
    { priceDKK: null, free: false },
    { priceDKK: null, free: null },
  ]);
});
