import { describe, expect, test } from "bun:test";
import { askHome, HOME_PROMPT, homeKey, homeOf, homePage, homeQuestion, homesDue, parseHomeAnswer, quotedYes, readHome } from "../../src/collect/homes";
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
    expect(q.text).toContain("Aflyst\nKoncertsalen 06. december 2026 KL. 19.00");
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
  ])("not a page with %s", (_, html) => {
    expect(homePage(html)).toBeNull();
  });
  test("another date's card stays, though it is a link: the model is to see that the page has several dates", () => {
    const sibling = kk("Eventet er aflyst", `<a href="/det-sker/planted-milonga-19"><h3>Planted Milonga</h3><p>Lør. 19. dec. 2026</p></a>`);
    expect(question(sibling, asRow("Planted Milonga", "2026-12-18"))!.text).toContain("Planted Milonga\nLør. 19. dec. 2026");
    const link = CASES.find((c) => c.name.endsWith("the 19:00 a link"))!;
    expect(question(link.html, row(link.row))!.text).toContain("Aflyst\nKoncertsalen\n06. december 2026 KL. 19.00");
    const english = kk("Eventet er aflyst", `<a href="/det-sker/planted-milonga-19"><h3>Planted Milonga</h3><p>19th December, 7pm</p></a>`);
    expect(question(english, asRow("Planted Milonga", "2026-12-18"))!.text).toContain("Planted Milonga\n19th December, 7pm");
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
  test("the fixed cases: each reaches the model with its own page's words, but a postponement, which has no cancel word", () => {
    for (const c of CASES) {
      const q = question(c.html, row(c.row));
      if (c.name === "postponed") expect(q).toBeNull();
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

describe("the model's verdict", () => {
  const LLM = { baseUrl: "https://llm.test/v1", apiKey: "planted-key", model: "planted-model" };
  const text = "18. dec. 2026\nEventet er   aflyst\nKom med.";
  const r = asRow("Planted Milonga", "2026-12-18");
  test("cancelled only on a yes whose quote is the page's own words, with a cancel word", () => {
    expect(quotedYes({ cancelled: "yes", quote: "Eventet er aflyst" }, text, r)).toBe(true);
    expect(quotedYes({ cancelled: "yes", quote: "Eventet  er\naflyst" }, text, r)).toBe(true);
    expect(quotedYes({ cancelled: "yes", quote: "Eventet er desværre aflyst" }, text, r)).toBe(false);
    expect(quotedYes({ cancelled: "yes", quote: "Kom med." }, text, r)).toBe(false);
    expect(quotedYes({ cancelled: "yes", quote: "" }, text, r)).toBe(false);
    expect(quotedYes({ cancelled: "unsure", quote: "Eventet er aflyst" }, text, r)).toBe(false);
    expect(quotedYes({ cancelled: "no", quote: "Eventet er aflyst" }, text, r)).toBe(false);
  });
  test("not on a quote that names another date or time than the showing's", () => {
    const yes = (quote: string, over: Partial<Row> = {}) => quotedYes({ cancelled: "yes", quote }, `18. dec. 2026\n${quote}`, { ...r, endTime: "23:59", ...over });
    const own = ["Koncerten den 18. december er aflyst.", "Fre. 18. dec. 2026 kl. 20 - 23.59: AFLYST", "Dec 18: cancelled", "Aflyst 18/12 kl. 20:00", "2026-12-18 aflyst"];
    const english = ["18th December: cancelled", "December 18th: cancelled", "Dec. 18: cancelled", "the 18th of December, 8pm: cancelled", "8 pm cancelled", "8:00 p.m. cancelled"];
    for (const quote of [...own, ...english, "18-12-2026 aflyst", "18.12.2026 aflyst", "klokken 20 er aflyst", "kl 20 aflyst"]) expect(yes(quote), quote).toBe(true);
    const other = ["Koncerten den 13. december er aflyst.", "Dec 13: cancelled", "Aflyst 13/12", "2026-12-13 aflyst", "Koncerten kl. 19.00 er aflyst.", "Kl. 19 er aflyst"];
    const otherEnglish = ["13th December: cancelled", "December 13th: cancelled", "Dec. 13: cancelled", "the 13th of December: cancelled", "2pm: cancelled", "7:30 p.m. cancelled", "8.30pm cancelled"];
    for (const quote of [...other, ...otherEnglish, "13-12-2026 aflyst", "13.12.2026 aflyst", "Klokken 14 er aflyst", "kl 19 er aflyst", "Kl. 20.30 er aflyst"]) expect(yes(quote), quote).toBe(false);
    // a row of several starts: one line names the date and each start
    expect(yes("Koncerten kl. 22.00 er aflyst.", { times: ["20:00", "22:00"] })).toBe(false);
    expect(yes("Koncerterne kl. 20.00 og 22.00 er aflyst.", { times: ["20:00", "22:00"] })).toBe(false);
    expect(yes("Koncerterne 18. december kl. 20.00 og 22.00 er aflyst.", { times: ["20:00", "22:00"] })).toBe(true);
  });
  test("a row with no start: the day's start, when the page names one; no yes, when it names several or no date", () => {
    const yes = (text: string, quote: string) => quotedYes({ cancelled: "yes", quote }, text, { ...r, time: null, endTime: null });
    expect(yes("Fre. 18. dec. 2026 kl. 20.00\nEventet er aflyst", "Eventet er aflyst")).toBe(true);
    expect(yes("Fre. 18. dec. 2026 kl. 20.00\nKoncerten kl. 20.00 er aflyst.", "Koncerten kl. 20.00 er aflyst.")).toBe(true);
    expect(yes("Fre. 18. dec. 2026 kl. 20.00\nKoncerten kl. 19.00 er aflyst.", "Koncerten kl. 19.00 er aflyst.")).toBe(false);
    expect(yes("Koncerten kl. 19.00 er aflyst.", "Koncerten kl. 19.00 er aflyst.")).toBe(false);
    expect(yes("Fre. 18. dec. 2026 kl. 14.00 og kl. 19.00\nEventet er aflyst", "Eventet er aflyst")).toBe(false);
    expect(yes("Fre. 18. dec. 2026\nKl. 14.00 og kl. 19.00\nEventet er aflyst", "Eventet er aflyst")).toBe(false);
  });
  test("on a page of several showings, only one line with a cancel word, the showing's date and each start, and no «i aften»", () => {
    const page = (body: string) => `<html><head><title>Juleoratoriet</title></head><body><h1>Juleoratoriet</h1>${body}</body></html>`;
    const yes = (body: string, quote: string, date: string, time: string | null) => {
      const r = asRow("Juleoratoriet", date, { time, endTime: null, venue: "Planted Kirke" });
      return quotedYes({ cancelled: "yes", quote }, question(page(body), r)!.text, r);
    };
    // a card's status above the next card's date
    const cards = (status: string) => `<p>6. december 2026 kl. 14.00</p><p>Planted Kirke</p><p>${status}</p><p>6. december 2026 kl. 19.00</p><p>Planted Kirke</p><p>Køb billet</p>`;
    for (const quote of ["Aflyst\n6. december 2026 kl. 19.00", "Aflyst 6. december 2026 kl. 19.00", "Aflyst"]) expect(yes(cards("Aflyst"), quote, "2026-12-06", "19:00"), quote).toBe(false);
    expect(yes(cards("Aflyst"), "6. december 2026 kl. 14.00\nPlanted Kirke\nAflyst", "2026-12-06", "14:00")).toBe(false);
    const oneLine = "<p>6. december 2026 kl. 14.00: Aflyst</p><p>6. december 2026 kl. 19.00: Køb billet</p>";
    expect(yes(oneLine, "6. december 2026 kl. 14.00: Aflyst", "2026-12-06", "14:00")).toBe(true);
    expect(yes(oneLine, "6. december 2026 kl. 14.00: Aflyst", "2026-12-06", "19:00")).toBe(false);
    // dates and times in English, dd-mm-yyyy and «klokken»
    const english = "<p>Concerts on 6th December and 13th December at 7pm.</p><p>The concert on 13th December is cancelled.</p>";
    expect(yes(english, "The concert on 13th December is cancelled.", "2026-12-06", "19:00")).toBe(false);
    expect(yes(english, "The concert on 13th December is cancelled.", "2026-12-13", "19:00")).toBe(true);
    const twoPm = "<p>Sunday 6 December, 2pm: CANCELLED due to illness</p><p>Sunday 6 December, 7pm: tickets available</p>";
    expect(yes(twoPm, "Sunday 6 December, 2pm: CANCELLED due to illness", "2026-12-06", "19:00")).toBe(false);
    expect(yes(twoPm, "Sunday 6 December, 2pm: CANCELLED due to illness", "2026-12-06", "14:00")).toBe(true);
    const dashed = "<p>Datoer: 06-12-2026 og 13-12-2026</p><p>Koncerten 13-12-2026 er aflyst.</p>";
    expect(yes(dashed, "Koncerten 13-12-2026 er aflyst.", "2026-12-06", "19:00")).toBe(false);
    expect(yes(dashed, "Koncerten 13-12-2026 er aflyst.", "2026-12-13", "19:00")).toBe(true);
    // a page with no date: its times are the day's
    expect(yes("<p>klokken 14 og klokken 19</p><p>Forestillingen klokken 14 er aflyst.</p>", "Forestillingen klokken 14 er aflyst.", "2026-12-06", "19:00")).toBe(false);
    expect(yes("<p>klokken 14 og klokken 19</p><p>Forestillingen er aflyst.</p>", "Forestillingen er aflyst.", "2026-12-06", "19:00")).toBe(false);
    // a day only the reader knows, or a weekday with no date after it; a weekday with its date is the date
    const three = (line: string) => `<p>12. december kl. 19.30</p><p>13. december kl. 19.30</p><p>${line}</p>`;
    for (const line of ["Forestillingen i aften, 13. december, er aflyst.", "Tonight's show, 13th December, is cancelled.", "Søndagens forestilling 13. december er aflyst.", "On Sunday, the show of 13 December is cancelled."]) {
      expect(yes(three(line), line, "2026-12-13", "19:30"), line).toBe(false);
    }
    for (const line of ["Søndag 13. december: forestillingen er aflyst.", "Sunday, December 13th: cancelled", "Søndag den 13. december er aflyst."]) expect(yes(three(line), line, "2026-12-13", "19:30"), line).toBe(true);
    // one showing: «i aften» is its own
    expect(yes("<p>13. december kl. 19.30</p><p>Forestillingen i aften er aflyst.</p>", "Forestillingen i aften er aflyst.", "2026-12-13", "19:30")).toBe(true);
  });
  test("the review's pages: a card's start lines from its date, a page of no date, a day with no month, a weekday, a row of pills", () => {
    const yes = (body: string, quote: string, date: string, time: string) => {
      const r = asRow("Planted Koncert", date, { time, endTime: null, venue: "Planted Kirke" });
      const q = question(`<html><head><title>Planted Koncert</title></head><body><h1>Planted Koncert</h1>${body}</body></html>`, r)!;
      expect(q.text, body).toContain(quote.split("\n")[0]!);
      return quotedYes({ cancelled: "yes", quote }, q.text, r);
    };
    // a card's start two lines from its date, or above it: the other card's start is seen
    const card = (time: string, status: string) => `<div>Søndag 13. december</div><div>Koncertsalen</div><div>Kl. ${time}</div><div>${status}</div>`;
    expect(yes(card("14.00", "Aflyst") + card("19.00", "Billetter"), "Aflyst", "2026-12-13", "19:00")).toBe(false);
    const above = (time: string, status: string) => `<div>Kl. ${time}</div><div>13. december</div><div>${status}</div>`;
    expect(yes(above("14.00", "Aflyst") + above("19.00", "Køb billet"), "Aflyst", "2026-12-13", "19:00")).toBe(false);
    // a page that names no date: a series' «i dag», or another day with no month
    expect(yes("<p>Babysalmesang hver tirsdag kl. 10.00.</p><p>Aflyst i dag pga. sygdom.</p>", "Aflyst i dag pga. sygdom.", "2026-12-22", "10:00")).toBe(false);
    expect(yes("<p>Hver søndag kl. 14.</p><p>Søndag d. 20. er aflyst.</p>", "Søndag d. 20. er aflyst.", "2026-12-13", "14:00")).toBe(false);
    // a series with the showing's date: «i dag» is not told to be it
    expect(yes("<p>Babysalmesang hver tirsdag kl. 10.00, næste gang 22. december.</p><p>Aflyst i dag pga. sygdom.</p>", "Aflyst i dag pga. sygdom.", "2026-12-22", "10:00")).toBe(false);
    // a day with no month, an English ordinal, a day-month with a dash: another date
    const dk = "<p>Koncerter d. 13. og 20. december kl. 19.00.</p><p>Koncerten d. 13. er desværre aflyst.</p>";
    expect(yes(dk, "Koncerten d. 13. er desværre aflyst.", "2026-12-20", "19:00")).toBe(false);
    expect(yes(dk, "er desværre aflyst.", "2026-12-20", "19:00")).toBe(false);
    const en = "<p>Concerts on the 13th and 20th of December at 7 pm.</p><p>The concert on the 13th is cancelled.</p>";
    expect(yes(en, "The concert on the 13th is cancelled.", "2026-12-20", "19:00")).toBe(false);
    expect(yes(en, "is cancelled.", "2026-12-20", "19:00")).toBe(false);
    const dash = "<p>Spilles 13. december og 20-12 kl. 19.</p><p>Forestillingen 20-12 er aflyst.</p>";
    expect(yes(dash, "Forestillingen 20-12 er aflyst.", "2026-12-13", "19:00")).toBe(false);
    expect(yes(dash, "er aflyst.", "2026-12-13", "19:00")).toBe(false);
    // the days of the week, with the showing's date or none; a weekday that is not the date's
    expect(yes("<p>Fredag kl. 19</p><p>Lørdag kl. 19: Aflyst</p>", "Aflyst", "2026-12-18", "19:00")).toBe(false);
    expect(yes("<p>Fredag 18. december kl. 19</p><p>Lørdag kl. 19: Aflyst</p>", "Aflyst", "2026-12-18", "19:00")).toBe(false);
    expect(yes("<p>12. december kl. 19.30</p><p>13. december kl. 19.30</p><p>Lørdag den 13. december er aflyst.</p>", "Lørdag den 13. december er aflyst.", "2026-12-13", "19:30")).toBe(false);
    // a row of pills is one line: the quote's line names no other start or date
    const pills = '<div class=dates><a href="?d=1"><span>13. dec 14:00</span> <em>Aflyst</em></a> <a href="?d=2"><span>13. dec 19:00</span></a></div>';
    expect(yes(pills, "Aflyst 13. dec 19:00", "2026-12-13", "19:00")).toBe(false);
    const days = '<div class=dates><a href="?d=1"><span>13. dec</span> <em>Aflyst</em></a> <a href="?d=2"><span>20. dec</span></a></div>';
    expect(yes(days, "Aflyst 20. dec", "2026-12-20", "19:00")).toBe(false);
    // the showing's own line still counts
    expect(yes("<p>13. december kl. 14.00</p><p>13. december kl. 19.00: Aflyst</p>", "13. december kl. 19.00: Aflyst", "2026-12-13", "19:00")).toBe(true);
    expect(yes("<p>Søndag 13. december kl. 19.00</p><p>Koncerten er aflyst.</p>", "Koncerten er aflyst.", "2026-12-13", "19:00")).toBe(true);
  });
  test("when the text sent names another date or start, not on a quote that does not name the showing's", () => {
    const yes = (name: string, quote: string, over: Partial<Row> = {}) => {
      const c = CASES.find((x) => x.name === name)!;
      const r = row({ ...c.row, ...over });
      return quotedYes({ cancelled: "yes", quote }, question(c.html, r)!.text, r);
    };
    // #154 before the day: the 14:00 went ahead, the 19:00 is marked «Aflyst»
    const before = "#154 DR Trine Therkelsen, 14:00, before the day";
    for (const quote of ["Bemærk: Grundet sygdom er denne koncert desværre aflyst.", "Aflyst", "Trine Therkelsen Aflyst", "Aflyst Koncertsalen 06. december 2026 KL. 19.00"]) expect(yes(before, quote), quote).toBe(false);
    // its own start, but five lines from the «Aflyst» of the other
    expect(yes(before, "06. december 2026 KL. 14.00 flere datoer Trine Therkelsen Aflyst")).toBe(false);
    // nor its own: «Aflyst» is on one line, the 19:00 on another (the accepted loss of the one-line rule)
    expect(yes(before, "Aflyst Koncertsalen 06. december 2026 KL. 19.00", { time: "19:00" })).toBe(false);
    expect(yes(before, "Aflyst", { time: "19:00" })).toBe(false);
    expect(yes(before, "Aflyst Koncertsalen 06. december 2026 KL. 19.00", { times: ["14:00", "19:00"] })).toBe(false);
    expect(yes("DR Vokalensemblet: a sibling date's page says «denne koncert» is cancelled", "Bemærk: Grundet sygdom er denne koncert desværre aflyst.")).toBe(false);
    // Bach XV's page names the date it is moved to
    expect(yes("Bach XV, Vigerslev Kirke", "AFLYST!!!")).toBe(false);
    expect(yes("Bach XV, Vigerslev Kirke", "Desværre er der tekniske problemer med kirkens orgel, så vi er nødt til at aflyse den annoncerede Bach-koncert 16. december.")).toBe(true);
    // one showing, whose page names its date and start and no other
    expect(yes("Runway sessions på Støberiet", "Eventet er aflyst")).toBe(true);
    // a workshop's time is not told from another start, nor a weekly class («Hver tirsdag») from a series: the accepted loss
    for (const name of ["Tangospirer: Milonga Firefly", "Rytmik i Rytterskolen"]) expect(yes(name, "Eventet er aflyst"), name).toBe(false);
  });
  test("asked once at temperature 0 for JSON; an answer of another shape, or none, throws", async () => {
    let body: Record<string, unknown> = {};
    const answering = (content: string, status = 200) =>
      (async (_: string, init: RequestInit) => ((body = JSON.parse(String(init.body))), new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { total_tokens: 900 } }), { status }))) as unknown as typeof fetch;
    expect(await askHome(LLM, "Event: Planted", answering('```json\n{"cancelled": "yes", "quote": "Eventet er aflyst"}\n```'))).toEqual({ cancelled: "yes", quote: "Eventet er aflyst", tokens: 900 });
    expect(body).toMatchObject({ model: "planted-model", temperature: 0, response_format: { type: "json_object" }, messages: [{ role: "system", content: HOME_PROMPT }, { role: "user", content: "Event: Planted" }] });
    await expect(askHome(LLM, "x", answering('{"cancelled": "maybe", "quote": ""}'))).rejects.toThrow("no verdict");
    await expect(askHome(LLM, "x", answering('{"cancelled": "yes"}'))).rejects.toThrow("no verdict");
    await expect(askHome(LLM, "x", answering("", 503))).rejects.toThrow("503");
    expect(parseHomeAnswer('{"cancelled": "unsure", "quote": ""}')).toEqual({ cancelled: "unsure", quote: "" });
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
