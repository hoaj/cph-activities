/** Jernbanecaféen: live music and pub quizzes from the pub's own calendar. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-06";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-jernbanecafeen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-aften", title: "Live Music - Planted Band", date: DATE, time: "19:00", endDate: DATE, endTime: "22:00", venue: "Jernbanecaféen",
  address: "Reventlowsgade 16, 1651 København V", area: "cph", priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null, soldOut: null, cancelled: false,
  url: "https://www.jernbanecafeen.dk/kalender/planted-aften", ticketUrl: null, description: "Planted Band spiller swing.", ...over,
});

describe("jernbanecafeen", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("jernbanecafeen");
  });

  test("an evening of live music with its start, end, place, text and page, indoors", () => {
    expect(itemsOf("jernbanecafeen", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "jernbanecafeen:planted-aften", source: "jernbanecafeen", kind: "event", title: "Live Music - Planted Band", date: DATE, time: "19:00", endTime: "22:00",
        venue: "Jernbanecaféen", address: "Reventlowsgade 16, 1651 København V", area: "cph", priceText: null, priceMin: null, priceMax: null, free: null,
        categories: ["Koncert"], indoor: true, url: "https://www.jernbanecafeen.dk/kalender/planted-aften",
        extra: { description: "Planted Band spiller swing.", onSale: null },
      }),
    ]);
  });

  test("a pub quiz with its fee", () => {
    const [it] = itemsOf("jernbanecafeen", { events: [row({ title: "Tirsdags Pub-Quiz", priceMinDKK: 30, priceMaxDKK: 30, free: false, priceText: "Det koster 30 kr. at være med." })] }, DATE);
    expect(it).toMatchObject({ categories: ["Quiz"], priceMin: 30, priceMax: 30, free: false, priceText: "Det koster 30 kr. at være med." });
  });

  test("cancelled says so; only the asked day", () => {
    expect(itemsOf("jernbanecafeen", { events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("jernbanecafeen", { events: [row()] }, "2030-12-07")).toEqual([]);
  });

  test("fetchDay runs the real command on the calendar page and maps its rows", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const card = (slug: string, title: string, day: string, stamps: string) =>
        `<article class="eventlist-event eventlist-event--upcoming"><h1 class="eventlist-title"><a href="/kalender/${slug}" class="eventlist-title-link">${title}</a></h1><ul class="eventlist-meta"><li class="eventlist-meta-item eventlist-meta-date"><time class="event-date" datetime="${day}">${day}</time></li><li class="eventlist-meta-item eventlist-meta-time"><span class="event-time-localized"><time class="event-time-localized-start" datetime="${day}">19.00</time><time class="event-time-localized-end" datetime="${day}">22.00</time></span></li><li class="eventlist-meta-item eventlist-meta-export"><a href="http://www.google.com/calendar/event?action=TEMPLATE&dates=${stamps}" class="eventlist-meta-export-google">Google Kalender</a></li></ul><div class="eventlist-excerpt"><p>Planted text.</p></div></article>`;
      const body = `<!doctype html><html><body><div class="sqs-events-collection-list"><div class="eventlist eventlist--upcoming">${card("planted-aften", "Live Music - Planted Band ", "2030-12-06", "20301206T180000Z/20301206T210000Z")}${card("other", "Tirsdags Pub-Quiz", "2030-12-07", "20301207T190000Z/20301207T210000Z")}</div></div></body></html>`;
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("jernbanecafeen", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(new URL(urls[0]!).pathname).toBe("/kalender");
    expect(new URL(urls[0]!).search).toBe("");
    expect(r.items).toMatchObject([
      { id: "jernbanecafeen:planted-aften", source: "jernbanecafeen", title: "Live Music - Planted Band", time: "19:00", endTime: "22:00", venue: "Jernbanecaféen", categories: ["Koncert"] },
    ]);
  });
});
