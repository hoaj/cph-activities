/** Designmuseum Danmark, from its own calendar on designmuseum.dk and each event's page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
// a Sunday: the tours are on Sundays
const DATE = "2030-12-15";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-designmuseum-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `gratis-soendagsomvisning-${DATE}-1400`, title: "Gratis omvisninger: Planted", tags: ["omvisninger"], date: DATE, time: "14:00", endTime: "15:00", venue: "Designmuseum Danmark",
  room: "Omvisningen starter i museets forhal", address: "Bredgade 68, 1260 København K", area: "cph", priceDKK: null, free: null, priceText: "Omvisningen kræver en entrébillet til museet eller årskort.",
  soldOut: null, cancelled: false, url: "https://designmuseum.dk/event/gratis-soendagsomvisning/", ticketUrl: null, description: "Et planted tema", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("designmuseum", { events: [row(over)] }, DATE)[0]!;

describe("designmuseum", () => {
  test("is a source", () => expect(SOURCES).toContain("designmuseum"));

  test("a tour, not free since the entrance is paid; only the asked day", () => {
    expect(itemsOf("designmuseum", { events: [row(), row({ date: "2030-12-22" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `designmuseum:gratis-soendagsomvisning-${DATE}-1400`, source: "designmuseum", kind: "event", title: "Gratis omvisninger: Planted", date: DATE, time: "14:00", endTime: "15:00",
        venue: "Designmuseum Danmark", address: "Bredgade 68, 1260 København K", priceText: "Omvisningen kræver en entrébillet til museet eller årskort.", priceMin: null, priceMax: null, free: null,
        audience: [], categories: ["Omvisning"], indoor: true, url: "https://designmuseum.dk/event/gratis-soendagsomvisning/", extra: { description: "Et planted tema", onSale: null },
      }),
    ]);
  });

  test("the English tour, a talk, a workshop, one for families, the garden, a sold-out one, a cancelled one", () => {
    expect(one({ title: "Free guided tour: Planted", tags: ["guided-tours"] })).toMatchObject({ categories: ["Omvisning"] });
    expect(one({ title: "MORGENFORMAT: Planted", tags: ["talks"], priceDKK: 0, free: true })).toMatchObject({ categories: ["Foredrag"], free: true, priceMin: 0, priceMax: 0 });
    expect(one({ title: "Et talkshow om tøj", tags: ["social"], priceDKK: 120, free: false })).toMatchObject({ categories: ["Foredrag"], priceMin: 120, free: false });
    expect(one({ title: "VÆRKSTED: Planted", tags: ["social"] })).toMatchObject({ categories: ["Værksted"], audience: [] });
    expect(one({ title: "FAMILIEVÆRKSTED: Planted", tags: [] })).toMatchObject({ categories: ["Værksted"], audience: ["børn"] });
    expect(one({ title: "Fastelavn", tags: ["for-born"], room: "Museumshaven" })).toMatchObject({ categories: [], audience: ["børn"], indoor: false });
    expect(one({ title: "Fællesspisning", tags: [], room: "I museumshaven, ellers i caféen" })).toMatchObject({ indoor: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the pages and maps its rows", async () => {
    const urls: string[] = [];
    const entry = (slug: string, kind: string, days: string[], title: string, time: string, lang = "") =>
      `<div class="event" data-tags="" data-type="${kind}" data-day="${JSON.stringify(days).replace(/"/g, "&quot;")}"><a href="https://designmuseum.dk/${lang}event/${slug}/"><h3 class="event__header">${title}</h3>
        <span class="event__description"><p>A &amp; B.</p></span><div class="event__dates">${kind === "single" ? `<time datetime="${days[0]}T13:34:18+00:00">x</time>` : "<span>Hele året</span>"}</div>
        <div class="event__weekday__time"><span class="time">${time}</span></div></a></div>`;
    const calendar = (...entries: string[]) => `<div class="events"><div class="events__events">${entries.join("")}</div></div>`;
    const page = (when: string, price: string) =>
      `<main><div class="standard__intro__heading"><p class="subheading">Det sker</p><h1>Planted</h1></div><div class="standard__intro__meta"><p><strong>Dato og tid</strong><br />${when}</p><p><strong>Entré</strong><br />${price}</p></div>
        <div class="standard__intro__content"><p>Planted text.</p></div></main>`;
    const pages: Record<string, string> = {
      "/event/": calendar(
        entry("planted-tour", "permanent", ["sunday"], "Gratis omvisninger", "14:00"),
        entry("planted-talk", "single", [DATE], "Talk: Planted", "17:00"),
        entry("planted-pass", "single", [DATE], "KUN MED ÅRSKORT: Planted", "10:00"),
        entry("planted-later", "single", ["2030-12-28"], "Talk: Later", "17:00"),
      ),
      "/event/planted-tour/": page("Alle søndage fra kl. 14.00-15.00.", "Omvisningen kræver en entrébillet til museet."),
      "/event/planted-talk/": page("Søndag den 15. december kl. 17.00-18.30.", "Gratis, men tilmelding er nødvendig."),
      "/en/event/": calendar(entry("planted-tour-en", "permanent", ["sunday"], "Free guided tour", "4:00 pm", "en/"), entry("planted-talk-en", "single", [DATE], "Talk", "5:00 pm", "en/")),
      "/en/event/planted-tour-en/": page("Every Sunday, 16.00-17.00.", "The guided tour requires an entrance ticket to the museum."),
    };
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      const body = pages[new URL(url).pathname];
      return new Response(body ? `<!doctype html><html><body>${body}</body></html>` : "not found", { status: body ? 200 : 404, headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("designmuseum", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    // neither the page of what is only for holders of an annual pass, nor of another day
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/event/", "/event/planted-tour/", "/event/planted-talk/", "/en/event/", "/en/event/planted-tour-en/"]);
    expect(r.items).toMatchObject([
      { id: `designmuseum:planted-tour-${DATE}-1400`, title: "Gratis omvisninger", time: "14:00", endTime: "15:00", free: null, categories: ["Omvisning"] },
      { id: `designmuseum:planted-tour-en-${DATE}-1600`, title: "Free guided tour", time: "16:00", endTime: "17:00", free: null, url: "https://designmuseum.dk/en/event/planted-tour-en/" },
      { id: `designmuseum:planted-talk-${DATE}-1700`, title: "Talk: Planted", time: "17:00", endTime: "18:30", free: true, extra: { description: "A & B. Planted text." } },
    ]);
  });
});
