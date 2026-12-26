import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { placeOf, priceOf, whenOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
const ORIGIN = "https://www.svendborgfolkeuniversitet.dk";
/** The site: its front page at "/", and each talk's page at its slug. */
const run = async (pages: Record<string, string>, args: Record<string, unknown>) => {
  const f = fakeFetch((c) => (pages[new URL(c.url).pathname] ? html(pages[new URL(c.url).pathname]!) : html("<!doctype html><html><body><p>Siden findes ikke</p></body></html>")));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, paths: f.calls.map((x) => new URL(x.url).pathname), calls: f.calls };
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

// The markup of the front page, as captured: the menu with old talks, the season's list in two columns.
const paragraph = (day: string, slug: string | null, title: string) =>
  `<p class="bodytext"><span>${day}</span><br>${slug ? `<a href="/${slug}" data-track-event="click">${title}&nbsp;</a>` : title}<br>Ved<span> Planted Speaker, SDU</span></p>`;
const front = (talks: string[], season = "Forårssemestret 2031") =>
  `<!doctype html><html><body><header><nav><ul><li><a href="/planted-old">Planted Old</a></li></ul></nav></header><div role="main" class="row designRow"><div class="module text"><p class="lightbodytext">Tegn abonnement på <a href="/nyhedsbrev">vores nyhedsbrev</a></p></div>
  <div class="module text"><h1 class="subtitle"><span>${season}</span></h1></div><div class="module text"><p class="smallsubtitle">Foredrag</p></div><div class="module text">${talks.join("")}</div></div><footer><p class="bodytext"><a href="/kontakt">Kontakt</a></p></footer></body></html>`;
// A talk's own page.
type T = { title?: string; day?: string; sted?: string; price?: string; text?: string; ticket?: string };
const talk = (t: T = {}) =>
  `<!doctype html><html><body><div role="main" class="row designRow"><div class="module text"><h1 class="subtitle">${t.title ?? "Planted Talk"}</h1></div><div class="module text"><p class="bodytext">Ved <span>Planted Speaker</span></p><p class="bodytext">${t.day ?? "Mandag d. 27. januar 2031 kl. 19.00-21.00"}</p>
  <p class="bodytext">Sted: ${t.sted ?? '<a href="/find-vej/sef">SEF, Fåborgvej 44, 5700 Svendborg</a>&nbsp;(Auditoriet).'}</p><p class="bodytext">${t.price ?? "Entré: 75 kr."}</p></div>${t.ticket ? `<a class="module button" href="${t.ticket}" role="button"><span class="buttonLabel">Køb billet</span></a>` : ""}
  <div class="module text"><p class="bodytext">${t.text ?? "A planted text, on 24. februar 2022."}</p></div></div></body></html>`;
const MONDAY = "Mandag d. 27. januar kl. 19.00-21.00";
/** One talk of 27 January 2031, as its page says. */
const one = (t: T, day = MONDAY) => ({ "/": front([paragraph(day, "planted-talk", "Planted Talk")]), "/planted-talk": talk(t) });
const PERIOD = { from: "2031-01-20", to: "2031-02-02" };

describe("event list", () => {
  test("reads the season's list and the talk's own page into a row, saying what it is", async () => {
    const { out, paths, calls } = await run(one({ ticket: "https://tickets.example/sales/1" }), PERIOD);
    expect(paths).toEqual(["/", "/planted-talk"]);
    expect(calls.every((c) => c.headers["user-agent"]!.startsWith("hvaskerder "))).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "planted-talk",
        title: "Planted Talk",
        date: "2031-01-27",
        time: "19:00",
        endTime: "21:00",
        venue: "SEF (Auditoriet)",
        address: "Fåborgvej 44, 5700 Svendborg",
        area: "svendborg",
        priceDKK: 75,
        free: false,
        priceText: "75 kr.",
        soldOut: null,
        cancelled: false,
        url: `${ORIGIN}/planted-talk`,
        ticketUrl: "https://tickets.example/sales/1",
        description: "Ved Planted Speaker\nEntré: 75 kr.\nA planted text, on 24. februar 2022.",
      },
    ]);
  });

  test("only the period's pages are read, never the menu's old talks, soonest first", async () => {
    const pages = {
      "/": front([paragraph("Torsdag d. 30. januar kl. 19.30-21.30", "later", "Later"), paragraph("Mandag d. 27, januar kl. 19.00-21.00", "sooner", "Sooner"), paragraph("Tirsdag d. 11. marts kl. 18.45-21.00", "march", "March")]),
      "/later": talk({ title: "Later", day: "Torsdag den 30. januar 2031 kl. 19.30-21.30" }),
      "/sooner": talk({ title: "Sooner" }),
      "/march": talk({ title: "March", day: "Tirsdag d. 11. marts 2031 kl. 18.45-21.00" }),
      "/planted-old": talk({ title: "Old" }),
    };
    const { out, paths } = await run(pages, PERIOD);
    expect(paths).toEqual(["/", "/later", "/sooner"]);
    expect(out.events.map((e: any) => [e.date, e.title])).toEqual([["2031-01-27", "Sooner"], ["2031-01-30", "Later"]]);
    expect((await run(pages, { from: "2031-02-03", to: "2031-02-09" })).out).toMatchObject({ total: 0, complete: true });
  });

  test("a page with no year is this season's when its weekday fits; one of another year or day is not shown", async () => {
    expect((await run(one({ day: "Mandag d. 27. januar19.00-21.00" }), PERIOD)).out).toMatchObject({ complete: true, events: [{ date: "2031-01-27", time: "19:00", endTime: "21:00" }] });
    for (const day of ["Mandag d. 27. januar 2025 kl. 19.00-21.00", "Søndag d. 27. januar kl. 19.00-21.00", "Tirsdag d. 28. januar 2031 kl. 19.00-21.00", "Dato følger"])
      expect([day, (await run(one({ day }), PERIOD)).out]).toMatchObject([day, { total: 0, unreadable: 1, complete: false }]);
    // nor is a list whose season is not the talks'
    expect((await failure(run({ ...one({}), "/": front([paragraph(MONDAY, "planted-talk", "Planted Talk")], "Forårssemestret 2030") }, PERIOD))).kind).toBe("drift");
  });

  test("left out: a course of several days, what is for members, and a place outside Svendborg Kommune", async () => {
    for (const t of [{ text: "Kun for medlemmer." }, { title: "Årsmøde 2031" }, { sted: "Hallen, Vej 2, 5000 Odense C" }, { text: "Mandag d. 3. februar 2031 kl. 19.00-21.00" }])
      expect([t, (await run(one(t), PERIOD)).out]).toMatchObject([t, { total: 0, unreadable: 0, complete: true }]);
    const course = front([paragraph("Mandage kl. 19.00-21.00", "planted-course", "Planted Course"), paragraph(MONDAY, "planted-talk", "Planted Talk")]);
    expect(await run({ "/": course, "/planted-talk": talk() }, PERIOD)).toMatchObject({ paths: ["/", "/planted-talk"], out: { total: 1, complete: true } });
    // free for the members of the association that arranges it is open to all
    expect((await run(one({ price: "Pris: 50 kr. (Medlemmer af Planted Forening: gratis)." }), PERIOD)).out.events[0]).toMatchObject({ priceDKK: 50, free: false, priceText: "50 kr." });
  });

  test("sold out and cancelled, from the list or the page; cancelled ones come only with --include-cancelled", async () => {
    expect((await run(one({ title: "Planted Talk – UDSOLGT" }), PERIOD)).out.events[0]).toMatchObject({ title: "Planted Talk", soldOut: true, cancelled: false });
    const all = { ...PERIOD, includeCancelled: true };
    for (const pages of [one({ title: "AFLYST: Planted Talk" }), one({ text: "Aflyst på grund af sygdom." }), one({}, `${MONDAY} AFLYST`)]) {
      expect((await run(pages, PERIOD)).out).toMatchObject({ total: 0, complete: true });
      expect((await run(pages, all)).out.events[0]).toMatchObject({ title: "Planted Talk", soldOut: null, cancelled: true });
    }
    expect((await run(one({ text: "Et foredrag om et aflyst møde." }), PERIOD)).out.events[0]).toMatchObject({ cancelled: false });
  });

  test("not complete: an odd page, a talk with no page or no day, the limit, today in the period, and an empty list", async () => {
    const two = [paragraph(MONDAY, "planted-talk", "Planted Talk"), paragraph("Torsdag d. 30. januar kl. 19.30-21.30", "gone", "Gone")];
    expect((await run({ "/": front(two), "/planted-talk": talk() }, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    for (const odd of [paragraph("Torsdag d. 30. januar kl. 19.30-21.30", null, "No page yet"), paragraph("Dato følger", "gone", "No day yet")])
      expect((await run({ "/": front([two[0]!, odd]), "/planted-talk": talk() }, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    const cut = (await run({ "/": front(two), "/planted-talk": talk(), "/gone": talk({ day: "Torsdag d. 30. januar 2031 kl. 19.30-21.30" }) }, { ...PERIOD, limit: 1 })).out;
    expect([cut.total, cut.events.length, cut.complete]).toEqual([2, 1, false]);
    expect((await run(one({}), { to: "2031-02-02" })).out).toMatchObject({ total: 1, complete: false });
    expect((await run({ "/": front([]) }, PERIOD)).out).toMatchObject({ events: [], unreadable: 0, complete: false });
  });

  test("a front page or talks of another shape are Drift", async () => {
    expect((await failure(run({ "/": "<!doctype html><html><body><p>New design</p></body></html>" }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ "/": front([paragraph("27/1", "planted-talk", "Planted Talk")]) }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ "/": front([paragraph(MONDAY, "gone", "Gone")]) }, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(one({}), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("the day and the hours of a line", () => {
  expect(whenOf("Tirsdag d. 9. marts 2027 kl.  18.45-21.00")).toEqual({ date: "2027-03-09", time: "18:45", endTime: "21:00" });
  expect(whenOf("Torsdag d. 11. marts kl. 19.00 - 21.30", "2027")).toEqual({ date: "2027-03-11", time: "19:00", endTime: "21:30" });
  expect(whenOf("Tirsdag d. 13. april 18.45", "2027")).toEqual({ date: "2027-04-13", time: "18:45", endTime: null });
  for (const line of ["Tirsdag d. 9. marts kl. 18.45", "Tilmelding senest mandag d. 8. marts 2027 kl. 12.00", "Onsdag d. 31. februar 2027 kl. 19.00", "Tirsdag d. 9. marts 2027"]) expect([line, whenOf(line)]).toEqual([line, null]);
});

test("the place: the house with its room, and the address", () => {
  expect(placeOf("Sted: SEF, Fåborgvej 44, 5700 Svendborg  ( Auditoriet).")).toEqual({ venue: "SEF (Auditoriet)", address: "Fåborgvej 44, 5700 Svendborg" });
  expect(placeOf("Sted: Skallen, Møllergade 99, Svendborg.")).toEqual({ venue: "Skallen", address: "Møllergade 99, Svendborg" });
  expect(placeOf("Sted: Møllergade 99, Svendborg")).toEqual({ venue: null, address: "Møllergade 99, Svendborg" });
  expect(placeOf(undefined)).toEqual({ venue: null, address: null });
});

test("the price: a line of its own, free only for everyone", () => {
  expect(priceOf(["En bog til 200 kr.", "Entré: 75 kr."])).toEqual({ priceDKK: 75, free: false, priceText: "75 kr." });
  expect(priceOf(["Deltagelse er gratis, man møder bare op."])).toEqual({ priceDKK: 0, free: true, priceText: "Deltagelse er gratis" });
  expect(priceOf(["Pris: gratis"])).toMatchObject({ free: true });
  for (const line of ["Gratis entré for medlemmer", "Der er gratis kaffe", "Pris: se hjemmesiden"]) expect([line, priceOf([line])]).toEqual([line, { priceDKK: null, free: null, priceText: null }]);
});
