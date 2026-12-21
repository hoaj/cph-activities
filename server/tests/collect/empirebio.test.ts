/** Empire Bio, the cinema on Nørrebro, from its page of special events on empirebio.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-empirebio-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const TICKET = "https://billet.empirebio.dk/billetter/10001/20001?org=141";
const row = (over: Record<string, unknown> = {}) => ({
  id: `${DATE}-1930-planted-film`, title: "PLANTED FILM", category: "FORPREMIERE", date: DATE, time: "19:30", endTime: null, venue: "Empire Bio", address: "Guldbergsgade 29F, 2200 København N", area: "cph",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, url: "https://www.empirebio.dk/events/", ticketUrl: TICKET, description: "Med en gæst.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("empirebio", { events: [row(over)] }, DATE)[0]!;

describe("empirebio", () => {
  test("is a source", () => expect(SOURCES).toContain("empirebio"));

  test("a preview, linked to its tickets, its price unknown; only the asked day", () => {
    expect(itemsOf("empirebio", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `empirebio:${DATE}-1930-planted-film`, source: "empirebio", kind: "event", title: "PLANTED FILM", date: DATE, time: "19:30", endTime: null, venue: "Empire Bio",
        address: "Guldbergsgade 29F, 2200 København N", priceText: null, priceMin: null, priceMax: null, free: null, audience: [], categories: ["Film"], indoor: true, url: TICKET,
        extra: { description: "FORPREMIERE: Med en gæst.", onSale: null },
      }),
    ]);
  });

  test("a talk, a concert, an album in the dark, a film with a baby along", () => {
    expect(one({ category: "TALK" })).toMatchObject({ categories: ["Foredrag"] });
    expect(one({ category: "LIND & LAHME BOGKLUB" })).toMatchObject({ categories: ["Foredrag"] });
    expect(one({ category: "FORPREMIERE & TALK" })).toMatchObject({ categories: ["Film"] });
    expect(one({ category: "KONCERT" })).toMatchObject({ categories: ["Koncert"] });
    expect(one({ category: "KONCERTFILM" })).toMatchObject({ categories: ["Film"] });
    expect(one({ category: "PRIDE MOVIE WEEK", title: "PITCHBLACK PLAYBACK: PLANTED" })).toMatchObject({ categories: ["Albumlytning"] });
    expect(one({ category: "FAMILIEBIO" })).toMatchObject({ categories: ["Film"], audience: ["børn"] });
    // a film for the grown-up, who may bring a baby
    expect(one({ category: "PLANTED X BABYBIO" })).toMatchObject({ categories: ["Film"], audience: [] });
    // what a film is called does not make it one for children
    expect(one({ category: null, title: "BØRN" })).toMatchObject({ categories: ["Film"], audience: [], extra: { description: "Med en gæst." } });
  });

  test("a page of its own, sold out, cancelled", () => {
    expect(one({ ticketUrl: null, url: "https://www.empirebio.dk/planted/" })).toMatchObject({ url: "https://www.empirebio.dk/planted/" });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps its rows", async () => {
    const urls: string[] = [];
    const block = (kicker: string, title: string) =>
      `<div class="wpb_text_column"><div class="wpb_wrapper"><h6>${kicker}</h6><h2><em>${title}</em></h2><p>Planted.</p><a class="edgtf-btn" href="${TICKET}"><span class="edgtf-btn-text">Køb billetter her</span></a></div></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const blocks = [block("SÆRVISNING / 20. DECEMBER 2030 KL. 17:00 + 19:30", "PLANTED &#8211; UDSOLGT"), block("TALK / 21. DECEMBER 2030 KL. 19:00", "OTHER")];
      return new Response(`<!doctype html><html><body><div class="edgtf-page-content-holder">${blocks.join("")}</div></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("empirebio", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.empirebio.dk/events/"]);
    expect(r.items).toMatchObject([
      { id: `empirebio:${DATE}-1700-planted`, title: "PLANTED", time: "17:00", url: TICKET, extra: { description: "SÆRVISNING: Planted.", onSale: false } },
      { id: `empirebio:${DATE}-1930-planted`, title: "PLANTED", time: "19:30" },
    ]);
  });
});
