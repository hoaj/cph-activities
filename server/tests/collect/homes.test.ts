import { describe, expect, test } from "bun:test";
import { homeOf, homesDue, homeSaysCancelled, readHome } from "../../src/collect/homes";
import type { Row } from "../../src/events";
import { row } from "../events/helpers";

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

describe("an organiser's page says the event is cancelled", () => {
  test("#154: DR Koncerthuset's page of «Trine Therkelsen: Juleminder» on 6 December, which KultuNaut lists as going ahead", () => {
    // with one showing that day, «denne koncert» is that one
    const one = DR.replace(/<h3>flere datoer[\s\S]*?<\/a>/, "");
    expect(homeSaysCancelled(one, "Trine Therkelsen: Juleminder", "2026-12-06")).toBe(true);
    // the page itself names two, 14.00 («Event er afholdt») and 19.00 («Aflyst»), and its text is both's: either may be
    // meant, and the row holds both times
    expect(homeSaysCancelled(DR, "Trine Therkelsen: Juleminder", "2026-12-06")).toBe(false);
    // a page of another date is not about this one
    expect(homeSaysCancelled(one, "Trine Therkelsen: Juleminder", "2026-12-07")).toBe(false);
    // nor a page of another event
    expect(homeSaysCancelled(one, "Juleminder med DR Pigekoret", "2026-12-06")).toBe(false);
  });
  test("a status line, a heading with a mark, or a statement in the text", () => {
    expect(homeSaysCancelled(kk("Eventet er aflyst"), "Planted Milonga", "2026-12-18")).toBe(true);
    const church = `<html><head><title>AFLYST!!! Bach XV  | Vigerslev Kirke</title></head><body><h1>AFLYST!!! Bach XV</h1><p>16. december 2026</p><p>kl. 19.30 – 20.30</p></body></html>`;
    expect(homeSaysCancelled(church, "Bach XV: Advents- og julemusik med Jakob Balling", "2026-12-16")).toBe(true);
    expect(homeSaysCancelled(kk("", "<p>OBS: Arrangementet er desværre aflyst året ud.</p>"), "Planted Milonga", "2026-12-18")).toBe(true);
    expect(homeSaysCancelled(kk("", "<p>Unfortunately, this event has been cancelled.</p>"), "Planted Milonga", "2026-12-18")).toBe(true);
  });
  test.each([
    ["a badge of a related event", kk("", "<h2>Relaterede events</h2><div>Aflyst</div><div>Planted Runway</div>")],
    ["a related event's sentence", kk("", "<h2>Relaterede events</h2><h3>Planted Runway</h3><p>Arrangementet er desværre aflyst.</p>")],
    ["another event's card", kk("", `<a href="/det-sker/planted-runway"><h3>Planted Runway</h3><p>Arrangementet er desværre aflyst.</p></a>`)],
    ["terms", kk("", "<p>Fuld returret, hvis showet aflyses.</p><p>Hvis arrangementet er aflyst, får du pengene retur.</p><p>Tickets are non-refundable unless the event is cancelled.</p>")],
    ["another date of a series", kk("", "<p>Koncerten d. 12. dec er aflyst.</p><p>Fredagens koncert er aflyst.</p><p>Koncerten kl. 22 er aflyst.</p>")],
    ["one evening of a series", kk("", "<p>Lør. 19. dec. 2026</p><p>Forestillingen i aften er desværre aflyst grundet sygdom.</p><p>Aftenens koncert er aflyst.</p><p>Tonight's show has been cancelled.</p>")],
    ["a denial or a question", kk("", "<p>Koncerten er ikke aflyst.</p><p>Er koncerten aflyst?</p><p>Er koncerten aflyst, får du besked.</p>")],
    ["another word", kk("", "<p>For dig, der er udsat for vold.</p><p>Koncerten er udsolgt.</p>")],
  ])("not %s", (_, html) => {
    expect(homeSaysCancelled(html, "Planted Milonga", "2026-12-18")).toBe(false);
  });
  test("not a page about something else: a front page whose calendar has a cancelled event", () => {
    const front = `<html><head><title>Planted Spillefolk</title></head><body><h1>Velkommen</h1><p>Fre. 18/12 Planted Milonga</p><p>Tir. 12/1</p><p>AFLYST</p><p>Koncerten er aflyst.</p></body></html>`;
    expect(homeSaysCancelled(front, "Planted Milonga", "2026-12-18")).toBe(false);
    // nor when the event's title names the venue: the title must begin with the page's
    const venue = `<html><head><title>Kulturhuset Islands Brygge</title></head><body><h1>Kulturhuset Islands Brygge</h1><p>Lør. 12. dec.</p><p>Loppemarked</p><p>Koncerten er desværre aflyst.</p></body></html>`;
    expect(homeSaysCancelled(venue, "Loppemarked i Kulturhuset Islands Brygge", "2026-12-12")).toBe(false);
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
});
