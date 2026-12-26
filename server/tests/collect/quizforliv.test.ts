/** Quiz For Liv's pub quizzes in Copenhagen bars, from the list on quizforliv.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-quizforliv-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const TICKET = "https://quizforliv.dk/billetter-til-planted-quiz/";
const row = (over: Record<string, unknown> = {}) => ({
  id: `${DATE}-1900-pub-sport`, title: "Fodboldquiz på Pub & Sport", category: "FODBOLD", date: DATE, time: "19:00", endTime: "21:15", venue: "Pub & Sport", address: "Vester Voldgade 9, 1552 København V", area: "kbh",
  priceDKK: null, free: false, priceText: "200 kr. pr. holdbillet", soldOut: null, cancelled: false, url: TICKET, ticketUrl: TICKET, description: "Maks. 4 pr. hold", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("quizforliv", { events: [row(over)] }, DATE)[0]!;

describe("quizforliv", () => {
  test("is a source", () => expect(SOURCES).toContain("quizforliv"));

  test("a quiz, whose price is a team's and so gives no amount; only the asked day", () => {
    expect(itemsOf("quizforliv", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `quizforliv:${DATE}-1900-pub-sport`, source: "quizforliv", kind: "event", title: "Fodboldquiz på Pub & Sport", date: DATE, time: "19:00", endTime: "21:15", venue: "Pub & Sport",
        address: "Vester Voldgade 9, 1552 København V", priceText: "200 kr. pr. holdbillet", priceMin: null, priceMax: null, free: false, audience: [], categories: ["Quiz"], indoor: true, url: TICKET,
        extra: { description: "Maks. 4 pr. hold", onSale: null },
      }),
    ]);
  });

  test("a price each, a bar with no known address, sold out and cancelled", () => {
    expect(one({ priceDKK: 50, priceText: "50 kr. pr. person" })).toMatchObject({ priceMin: 50, priceMax: 50, free: false });
    expect(one({ venue: "Planted Bar", address: null })).toMatchObject({ venue: "Planted Bar", address: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the list and maps its rows", async () => {
    const urls: string[] = [];
    const item = (text: string) => `<li class="qfl-quiz-card__meta-item"><span class="qfl-quiz-card__icon">*</span> <span>${text}</span></li>`;
    const card = (title: string, day: string, place: string) =>
      `<article class="qfl-quiz-card"><a class="qfl-quiz-card__hit" href="${TICKET}"></a><span class="qfl-quiz-card__badge">SPORT</span><h3 class="qfl-quiz-card__title">${title}</h3><ul class="qfl-quiz-card__meta">${item(day)}${item("19.00–21.00")}${item(place)}${item("Maks. 4 pr. hold")}${item("200 kr. pr. holdbillet")}</ul><span class="qfl-quiz-card__cta">Køb billet</span></article>`;
    const cards = card("Planted sportsquiz", "Fredag 20. december", "ØB-Ølbar &#8211; København") + card("In Odense", "Fredag 20. december", "Planted Pub &#8211; Odense") + card("Next day", "Lørdag 21. december", "Pub &#038; Sport &#8211; København");
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(
        `<!doctype html><html><body><section class="qfl-live-quizzes-page"><section class="qfl-live-quizzes-month"><h3 class="qfl-live-quizzes-month__heading">December 2030</h3><div class="qfl-live-quizzes">${cards}</div></section></section></body></html>`,
        { headers: { "content-type": "text/html; charset=UTF-8" } },
      );
    }) as unknown as typeof fetch;
    const r = await fetchDay("quizforliv", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://quizforliv.dk/pubquizzer/"]);
    expect(r.items).toMatchObject([
      { id: `quizforliv:${DATE}-1900-oeb-oelbar`, title: "Planted sportsquiz", time: "19:00", endTime: "21:00", venue: "ØB-Ølbar", address: "Østerbrogade 74, 2100 København Ø", priceMin: null, priceText: "200 kr. pr. holdbillet" },
    ]);
  });
});
