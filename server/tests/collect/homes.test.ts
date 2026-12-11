import { describe, expect, test } from "bun:test";
import { askHome, HOME_PROMPT, type HomeAnswer, homeKey, homeOf, homePage, homeQuestion, homesDue, parseHomeAnswer, quotedYes, readHome } from "../../src/collect/homes";
import type { Row } from "../../src/events";
import { row } from "../events/helpers";
import { CASES } from "./homes/cases";

/** DR Koncerthuset's page of #154 as it was on 10 Dec 2026, its menus and scripts left out. */
const DR = `<!DOCTYPE html><html lang="da"><head><title>Trine Therkelsen | DR Koncerthuset | K&#xF8;b billet nu</title>
<script>var x = "Koncerten er aflyst";</script></head><body>
<h1 class="headline--xlarge event-page__title">Trine Therkelsen</h1>
<div class="event-page__sticky-header__right__details"><p class="bold upper">Koncertsalen</p><p class="upper">06. december 2026 KL. 14.00</p></div>
<div class="btn btn--main-cta-colors btn--inactive">Event er afholdt</div>
<h3>flere datoer</h3>
<a class="additional-events__event additional-events__event--disabled" role="link" aria-disabled="true">
  <span class="headline--small dr-publik">Trine Therkelsen</span>
  <span class="additional-events__event__status text--small bold upper">Aflyst</span>
  <span class="additional-events__event__venue bold upper">Koncertsalen</span> <span>06. december 2026 KL. 19.00</span></a>
<h2>om eventen</h2>
<p>Kom med og oplev Trine Therkelsen, n&#xE5;r DR Koncerthuset sl&#xE5;r d&#xF8;rene op til en magisk og hjertevarm aften med kendte julesange.</p>
<p><strong>Bem&#xE6;rk:</strong> Grundet sygdom er denne koncert desv&#xE6;rre aflyst.</p>
<p>Trine Therkelsen udgav albummet Juleminder, som var blandt de mest lyttede albums i hele landet.</p>
</body></html>`;

/** The shape of Copenhagen's houses' pages (kk.dk): the date, then the status. */
const kk = (status: string, related = "") => `<html><head><title>Planted Milonga | Kultur og Fritid N</title></head><body>
<h1 class="visually-hidden">Primær navigation</h1><h1 class="page-title"><span>Planted Milonga</span></h1>
<div>Dato &amp; tid</div><div>Fre. 18. dec. 2026</div><div>Kl. 20 - 23.59</div><div>${status}</div>
<p>Kom med til en begyndervenlig tango-danseaften.</p>${related}</body></html>`;

const asRow = (title: string, date: string, over: Partial<Row> = {}) => row({ title, date, time: "20:00", venue: "Planted Hall", ...over });
const question = (html: string, r: Row) => {
  const page = homePage(html);
  return page && homeQuestion(page, r);
};

describe("which pages are put to the model", () => {
  test("#154: DR Koncerthuset's page of «Trine Therkelsen: Juleminder», with the other start's «Aflyst», which is no link", () => {
    const q = question(DR, asRow("Trine Therkelsen: Juleminder", "2026-12-06", { times: ["14:00", "19:00"], endTime: "20:30", venue: "DR Koncerthuset" }))!;
    expect(q.input).toStartWith("Event: Trine Therkelsen: Juleminder\nDate: 2026-12-06 (Sunday, 6 December 2026)\nStart: 14:00, 19:00\nPlace: DR Koncerthuset\nPage text:\n");
    expect(q.text).toContain("Trine Therkelsen Aflyst Koncertsalen 06. december 2026 KL. 19.00");
    expect(q.text).toContain("Bemærk: Grundet sygdom er denne koncert desværre aflyst.");
    // nor a script's words
    expect(homePage(DR.replace(/<p><strong>[\s\S]*?<\/p>|<a [\s\S]*?<\/a>/g, ""))).toBeNull();
  });
  test("a cancel word of its own, in a heading, a status line, an aside or the text; only those lines, the dates and times are sent", () => {
    expect(question(kk("Eventet er aflyst"), asRow("Planted Milonga", "2026-12-18"))?.text).toBe("…\nDato & tid\nFre. 18. dec. 2026\nKl. 20 - 23.59\nEventet er aflyst\nKom med til en begyndervenlig tango-danseaften.");
    expect(homePage(`<html><head><title>AFLYST!!! Bach XV | Vigerslev Kirke</title></head><body><h1>Bach XV</h1></body></html>`)).not.toBeNull();
    expect(homePage(kk("", "<aside>Arrangementet er annulleret.</aside>"))).not.toBeNull();
    expect(homePage(kk("", "<p>The show was canceled.</p>"))).not.toBeNull();
    const long = kk("Eventet er aflyst", Array.from({ length: 20 }, (_, i) => `<p>Linje ${i}.</p>`).join(""));
    expect(question(long, asRow("Planted Milonga", "2026-12-18"))!.text).not.toContain("Linje 3.");
  });
  test.each([
    ["no cancel word", kk("", "<p>For dig, der er udsat for vold.</p><p>Koncerten er udsolgt.</p>")],
    ["a related event's", kk("", "<h2>Relaterede events</h2><div>Aflyst</div><div>Planted Runway</div>")],
    ["another event's card", kk("", `<a href="/det-sker/planted-runway"><h3>Planted Runway</h3><p>Arrangementet er desværre aflyst.</p></a>`)],
    ["a menu's or a footer's", kk("", "<nav>Aflyste arrangementer</nav><footer>Aflysninger</footer>")],
    ["another event's under «Det sker også»", kk("", "<h2>Det sker også</h2><div>Planted Runway</div><p>Eventet er aflyst.</p>")],
    ["another event's under «Oplev også»", kk("", "<h2>Oplev også</h2><div>Planted Runway</div><p>Eventet er aflyst.</p>")],
    ["another event's under «Anbefalet»", kk("", "<h2>Anbefalet til dig</h2><div>Planted Runway</div><p>Eventet er aflyst.</p>")],
  ])("not a page with %s", (_, html) => {
    expect(homePage(html)).toBeNull();
  });
  test("a sentence that begins as a heading of others does not cut the page: «Anbefales til børn»", () => {
    expect(homePage(kk("", "<p>Anbefales til børn over 6 år.</p><p>Eventet er aflyst.</p>"))).not.toBeNull();
  });
  test("another date's card stays, though it is a link, on one line: the model is to see that the page has several dates, each with its status", () => {
    const sibling = kk("Eventet er aflyst", `<a href="/det-sker/planted-milonga-19"><h3>Planted Milonga</h3><p>Lør. 19. dec. 2026</p></a>`);
    expect(question(sibling, asRow("Planted Milonga", "2026-12-18"))!.text).toContain("Planted Milonga Lør. 19. dec. 2026");
    const link = CASES.find((c) => c.name === "#154 DR Trine Therkelsen, 14:00, before the day, the 19:00 a link")!;
    expect(question(link.html, row(link.row))!.text).toContain("Trine Therkelsen Aflyst Koncertsalen 06. december 2026 KL. 19.00");
    const english = kk("Eventet er aflyst", `<a href="/det-sker/planted-milonga-19"><h3>Planted Milonga</h3><p>19th December, 7pm</p></a>`);
    expect(question(english, asRow("Planted Milonga", "2026-12-18"))!.text).toContain("Planted Milonga 19th December, 7pm");
  });
  test("a brugbyen row's starts are all the times its page lists that day, as toEvents shows them", () => {
    const days = [{ date: "2026-12-15", time: "10:00", endTime: "12:00" }, { date: "2026-12-15", time: "14:00", endTime: "16:00" }];
    const q = question(kk("Kl. 10 er aflyst, kl. 14 som planlagt."), asRow("Planted Milonga", "2026-12-15", { source: "brugbyen", time: "10:00", endTime: "12:00", page: { days } }))!;
    expect(q.input).toContain("\nStart: 10:00, 14:00\nPlace:");
  });
  test("not a page about something else: a front page whose calendar has a cancelled event, or a venue in the title", () => {
    const front = `<html><head><title>Planted Spillefolk</title></head><body><h1>Velkommen</h1><p>Fre. 18/12 Planted Milonga</p><p>AFLYST</p></body></html>`;
    expect(question(front, asRow("Planted Milonga", "2026-12-18"))).toBeNull();
    const venue = `<html><head><title>Kulturhuset Islands Brygge</title></head><body><h1>Kulturhuset Islands Brygge</h1><p>Koncerten er desværre aflyst.</p></body></html>`;
    expect(question(venue, asRow("Loppemarked i Kulturhuset Islands Brygge", "2026-12-12"))).toBeNull();
  });
  test("the fixed cases: each reaches the model with its own page's words, but a postponement, which has no cancel word, and a card under «Det sker også»", () => {
    for (const c of CASES) {
      const q = question(c.html, row(c.row));
      if (c.name === "postponed" || c.name.includes("«Det sker også»")) expect(q, c.name).toBeNull();
      else expect(q?.input, c.name).toContain(`Event: ${c.row.title}\nDate: ${c.row.date}`);
    }
  });
  test("the same question has the same key; another text, date, start or model another", () => {
    const r = asRow("Planted Milonga", "2026-12-18");
    const key = (html: string, over: Partial<Row> = {}, model = "planted-model") => homeKey(question(html, { ...r, ...over })!.input, model);
    expect(key(kk("Eventet er aflyst"))).toBe(key(kk("Eventet er aflyst")));
    expect(new Set([key(kk("Eventet er aflyst")), key(kk("Eventet er desværre aflyst")), key(kk("Eventet er aflyst"), { time: "21:00" }), key(kk("Eventet er aflyst"), { title: "Planted Milonga 2" }), key(kk("Eventet er aflyst"), {}, "other-model")]).size).toBe(5);
  });
});

describe("the model's report and the code's verdict", () => {
  const LLM = { baseUrl: "https://llm.test/v1", apiKey: "planted-key", model: "planted-model" };
  const text = "18. dec. 2026\nEventet er   aflyst\nKom med.";
  const r = asRow("Planted Milonga", "2026-12-18");
  const said = (about: HomeAnswer["about"], quote: string, showings: string[] = []): HomeAnswer => ({ showings, quote, about });
  test("only the page's own words, with a cancel word", () => {
    expect(quotedYes(said("event", "Eventet er aflyst"), text, r)).toBe(true);
    expect(quotedYes(said("event", "Eventet  er\naflyst"), text, r)).toBe(true);
    expect(quotedYes(said("event", "Eventet er desværre aflyst"), text, r)).toBe(false);
    expect(quotedYes(said("event", "Kom med."), text, r)).toBe(false);
    expect(quotedYes(said("event", ""), text, r)).toBe(false);
  });
  test("a relative day, a part, a condition, the past, another event or nothing never counts", () => {
    for (const about of ["relative", "part", "condition", "past", "other", "none"] as const) expect(quotedYes(said(about, "Eventet er aflyst"), text, r), about).toBe(false);
  });
  test("in 3 lines in a row at most", () => {
    const four = "18. dec. 2026\nKoncerten\ner\naflyst\nKom med.";
    expect(quotedYes(said("event", "Koncerten er aflyst"), four, r)).toBe(true);
    expect(quotedYes(said("date", "18. dec. 2026 Koncerten er aflyst"), four, r)).toBe(false);
  });
  test("not on a quote that names another date or time than the showing's: its date, its starts or its end", () => {
    const yes = (quote: string, over: Partial<Row> = {}) => quotedYes(said("date", quote), `18. dec. 2026\n${quote}`, { ...r, endTime: "23:59", ...over });
    const own = ["Koncerten den 18. december er aflyst.", "Fre. 18. dec. 2026 kl. 20 - 23.59: AFLYST", "Dec 18: cancelled", "Aflyst 18/12 kl. 20:00", "2026-12-18 aflyst"];
    for (const quote of [...own, "18th December: cancelled", "the 18th of December: cancelled", "18-12-2026 aflyst", "18.12.2026 aflyst", "18.12.26 aflyst", "18/12/26 aflyst"]) expect(yes(quote), quote).toBe(true);
    const other = ["Koncerten den 13. december er aflyst.", "Dec 13: cancelled", "Aflyst 13/12", "2026-12-13 aflyst", "18. december: koncerten kl. 19.00 er aflyst.", "18/12 kl. 19 er aflyst"];
    for (const quote of [...other, "13th December: cancelled", "December 13th: cancelled", "13-12-2026 aflyst", "13.12.2026 aflyst", "13.12.26 kl. 20.00: Aflyst", "13/12/26 aflyst", "13-12-26 aflyst", "18/12 kl. 20.30 er aflyst"]) expect(yes(quote), quote).toBe(false);
    // each of a row's starts is its own; a row with no start has no time of its own
    expect(yes("Koncerterne 18. december kl. 20.00 og 22.00 er aflyst.", { times: ["20:00", "22:00"] })).toBe(true);
    expect(yes("Koncerterne 18. december kl. 20.00 og 22.00 er aflyst.")).toBe(false);
    expect(yes("Koncerten 18. december kl. 20.00 er aflyst.", { time: null, endTime: null })).toBe(false);
  });
  test("the event as such: more than one word, no date or time, on a row of one start and a page of no other showing", () => {
    const yes = (page: string, answer: HomeAnswer = said("event", "Eventet er aflyst"), over: Partial<Row> = {}) => quotedYes(answer, page, { ...r, ...over });
    expect(yes(text)).toBe(true);
    expect(yes("18. dec. 2026\nAflyst\nKom med.", said("event", "Aflyst"))).toBe(false);
    expect(yes("18. dec. 2026\nEventet 18. december er aflyst", said("event", "Eventet 18. december er aflyst"))).toBe(false);
    expect(yes(text, undefined, { times: ["20:00", "22:00"] })).toBe(false);
    expect(yes(`19. dec. 2026\n${text}`)).toBe(false);
    // a time on the date's line: another start of the day
    expect(yes("18. dec. 2026 kl. 20.00\nEventet er aflyst")).toBe(true);
    expect(yes("18. dec. 2026 kl. 22.00\nEventet er aflyst")).toBe(false);
    // a showing the model lists: the row's own, or another
    expect(yes(text, said("event", "Eventet er aflyst", ["2026-12-18 20:00"]))).toBe(true);
    expect(yes(text, said("event", "Eventet er aflyst", ["2026-12-18"]))).toBe(true);
    expect(yes(text, said("event", "Eventet er aflyst", ["2026-12-18 20:00", "2026-12-18 22:00"]))).toBe(false);
    expect(yes(text, said("event", "Eventet er aflyst", ["2026-12-18 20:00", "2026-12-19 20:00"]))).toBe(false);
  });
  test("a date: the quote names the row's date and, on a day of several starts, each of the row's", () => {
    const at = (quote: string, time: string, showings: string[] = [], over: Partial<Row> = {}) =>
      quotedYes(said("date", quote, showings), `Søndag 6. december\n${quote}`, asRow("Planted Milonga", "2026-12-06", { time, ...over }));
    expect(at("Koncerten 6. december er aflyst", "20:00")).toBe(true);
    expect(at("Koncerten 13. december er aflyst", "20:00")).toBe(false);
    expect(at("Koncerten er aflyst", "20:00")).toBe(false);
    expect(at("Kl. 20 er aflyst", "20:00")).toBe(false);
    // a day of 14:00 and 19:00, which the model lists
    const day = ["2026-12-06 14:00", "2026-12-06 19:00"];
    expect(at("Koncerten 6. december er aflyst", "19:00", day)).toBe(false);
    expect(at("Aflyst 6. december kl. 19.00", "19:00", day)).toBe(true);
    expect(at("Aflyst 6. december kl. 19.00", "14:00", day)).toBe(false);
    // a row of both starts, as KultuNaut's of #154
    expect(at("Aflyst 6. december kl. 19.00", "14:00", day, { times: ["14:00", "19:00"] })).toBe(false);
    expect(at("6. december kl. 14.00 og kl. 19.00 er aflyst", "14:00", day, { times: ["14:00", "19:00"] })).toBe(true);    // a row with no start: its date alone is enough on a day of one showing, never on a day of several
    expect(at("Koncerten 6. december er aflyst", "20:00", [], { time: null })).toBe(true);
    expect(at("Eftermiddagsforestillingen den 6. december er aflyst", "20:00", ["2026-12-06 14:00", "2026-12-06 19:30"], { time: null })).toBe(false);
  });
  test("#154: the 19:00's card counts for the 19:00, not the 14:00, nor for KultuNaut's row of both", () => {
    const c = CASES.find((x) => x.name === "#154 DR Trine Therkelsen, 19:00, before the day")!;
    const yes = (over: Partial<Row>, answer: HomeAnswer) => {
      const r = row({ ...c.row, ...over });
      return quotedYes(answer, question(c.html, r)!.text, r);
    };
    const card = said("date", "Aflyst Koncertsalen 06. december 2026 KL. 19.00", ["2026-12-06 14:00", "2026-12-06 19:00"]);
    expect(yes({ time: "19:00" }, card)).toBe(true);
    expect(yes({ time: "14:00" }, card)).toBe(false);
    expect(yes({ time: "14:00", times: ["14:00", "19:00"] }, card)).toBe(false);
    // «denne koncert» on a page of two starts is of neither
    expect(yes({ time: "14:00" }, said("event", "Grundet sygdom er denne koncert desværre aflyst."))).toBe(false);
  });
  test("asked once at temperature 0 for JSON; an answer of another shape, or none, throws", async () => {
    let body: Record<string, unknown> = {};
    const answering = (content: string, status = 200) =>
      (async (_: string, init: RequestInit) => ((body = JSON.parse(String(init.body))), new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { total_tokens: 900 } }), { status }))) as unknown as typeof fetch;
    expect(await askHome(LLM, "Event: Planted", answering('```json\n{"showings": ["2026-12-18 20:00"], "quote": "Eventet er aflyst", "about": "event"}\n```'))).toEqual({ showings: ["2026-12-18 20:00"], quote: "Eventet er aflyst", about: "event", tokens: 900 });
    expect(body).toMatchObject({ model: "planted-model", temperature: 0, max_tokens: 500, response_format: { type: "json_object" }, messages: [{ role: "system", content: HOME_PROMPT }, { role: "user", content: "Event: Planted" }] });
    await expect(askHome(LLM, "x", answering('{"showings": [], "quote": "", "about": "maybe"}'))).rejects.toThrow("no verdict");
    await expect(askHome(LLM, "x", answering('{"quote": "", "about": "none"}'))).rejects.toThrow("no verdict");
    await expect(askHome(LLM, "x", answering('{"showings": [20], "quote": "", "about": "none"}'))).rejects.toThrow("no verdict");
    await expect(askHome(LLM, "x", answering('{"cancelled": "yes", "quote": "Eventet er aflyst"}'))).rejects.toThrow("no verdict");
    await expect(askHome(LLM, "x", answering("", 503))).rejects.toThrow("503");
    expect(parseHomeAnswer('{"showings": [], "quote": "", "about": "none"}')).toEqual({ showings: [], quote: "", about: "none" });
    expect(parseHomeAnswer("null")).toBeNull();
  });
});

describe("which pages are read", () => {
  const NOW = Date.parse("2026-12-05T12:00:00+01:00");
  const at = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
  const r = (over: Partial<Row>, homeReadAt: string | null = null) => ({ ...row({ page: { home: "https://planted.test/event" }, ...over }), homeReadAt });
  test("the organiser's page or the source's link to it; never Facebook's or one on the server's own network", () => {
    expect(homeOf(row({ page: { home: "https://planted.test/a" } }))).toBe("https://planted.test/a");
    expect(homeOf(row({ extra: { home: "https://planted.test/b" } }))).toBe("https://planted.test/b");
    for (const home of ["https://www.facebook.com/events/1", "http://localhost:3000/", "http://169.254.169.254/latest", "http://[::1]/", "javascript:alert(1)", "https://intranet/"]) {
      expect(homeOf(row({ page: { home } }))).toBeNull();
    }
  });
  test("today's and tomorrow's after 3 hours, the later days' after a day; only events in scope", () => {
    const rows = [
      r({ id: "today", date: "2026-12-05" }, at(3)),
      r({ id: "today-fresh", date: "2026-12-05" }, at(2)),
      r({ id: "tomorrow", date: "2026-12-06" }),
      r({ id: "later", date: "2026-12-07" }, at(23)),
      r({ id: "later-old", date: "2026-12-07" }, at(24)),
      r({ id: "training", date: "2026-12-05", title: "Prøvetræning" }),
      r({ id: "no-home", date: "2026-12-05", page: {} }),
    ];
    expect(homesDue(rows, NOW).map((x) => x.id)).toEqual(["today", "tomorrow", "later-old"]);
  });
  test("a page is read with the server's own name, in its charset; what is no web page is null", async () => {
    let asked: Headers | undefined;
    const latin1 = new Uint8Array([...new TextEncoder().encode("<h1>K"), 0xf8, ...new TextEncoder().encode("b</h1>")]);
    const page = await readHome("https://planted.test/", (async (_: string, init: RequestInit) => {
      asked = new Headers(init.headers);
      return new Response(latin1, { headers: { "content-type": "text/html; charset=ISO-8859-1" } });
    }) as unknown as typeof fetch);
    expect(page).toBe("<h1>Køb</h1>");
    expect(asked?.get("user-agent")).toContain("cph-activities");
    expect(await readHome("https://planted.test/x.pdf", (async () => new Response("%PDF", { headers: { "content-type": "application/pdf" } })) as unknown as typeof fetch)).toBeNull();
    await expect(readHome("https://planted.test/gone", (async () => new Response("", { status: 404 })) as unknown as typeof fetch)).rejects.toThrow("planted.test answered 404");
  });
  test("each redirect is followed by hand and checked as the first address is; a page is read to 2 MB", async () => {
    const asked: string[] = [];
    const site = (to: Record<string, string>) =>
      (async (url: string, init: RequestInit) => {
        asked.push(url);
        expect(init.redirect).toBe("manual");
        return to[url] ? new Response(null, { status: 302, headers: { location: to[url]! } }) : new Response("<h1>Planted</h1>", { headers: { "content-type": "text/html" } });
      }) as unknown as typeof fetch;
    expect(await readHome("https://planted.test/a", site({ "https://planted.test/a": "/b" }))).toBe("<h1>Planted</h1>");
    expect(asked).toEqual(["https://planted.test/a", "https://planted.test/b"]);
    for (const to of ["http://169.254.169.254/latest", "http://localhost/", "https://www.facebook.com/events/1"]) {
      asked.length = 0;
      expect(await readHome("https://planted.test/a", site({ "https://planted.test/a": to }))).toBeNull();
      expect(asked).toEqual(["https://planted.test/a"]);
    }
    const loop = site({ "https://planted.test/a": "/b", "https://planted.test/b": "/a" });
    expect(await readHome("https://planted.test/a", loop)).toBeNull();
    const big = (async () => new Response("<p>" + "x".repeat(3_000_000), { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    expect((await readHome("https://planted.test/big", big))!.length).toBe(2_000_000);
  });
});
