/** Kammerateriet and Bogholderiet, two bars in Svendborg with one calendar, from kammerateriet.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import KBH from "../../cities/kbh";
import SVENDBORG from "../../cities/svendborg";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { sourcesOf } from "../../src/collect/types";
import { placed } from "../../src/places";
import { areaOf } from "../../src/places/areas";
const DATE = "2030-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kammerateriet-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "9000001", title: "Planted Quiz Show", date: DATE, time: "18:30", endTime: null, venue: "Kammerateriet", address: "Frederiksø 16, 5700 Svendborg", area: "svendborg",
  priceDKK: 0, free: true, priceText: "Gratis at deltage", ageFrom: null, soldOut: null, cancelled: false, url: "https://kammerateriet.dk/kalender/#:~:text=Planted", ticketUrl: null,
  description: "A planted line.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("kammerateriet", { events: [row(over)] }, DATE)[0]!;

describe("kammerateriet", () => {
  test("is Svendborg's first source, and not Copenhagen's", () => {
    expect(sourcesOf(SVENDBORG)[0]).toBe("kammerateriet");
    expect(sourcesOf(KBH)).not.toContain("kammerateriet");
  });

  test("a quiz, free to take part in, in Svendborg; only the asked day", () => {
    expect(itemsOf("kammerateriet", { events: [row(), row({ id: "9000002", date: "2030-12-25" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "kammerateriet:9000001", source: "kammerateriet", kind: "event", title: "Planted Quiz Show", date: DATE, time: "18:30", endTime: null, venue: "Kammerateriet",
        address: "Frederiksø 16, 5700 Svendborg", area: "svendborg", priceText: "Gratis at deltage", priceMin: 0, priceMax: 0, free: true, ageFrom: null, categories: ["Quiz"], indoor: true,
        url: "https://kammerateriet.dk/kalender/#:~:text=Planted", extra: { description: "A planted line.", onSale: null },
      }),
    ]);
  });

  test("categories from the title's own words; an unknown price and place stay unknown; sold out; cancelled", () => {
    const categories = (title: string) => one({ title }).categories;
    expect(categories("Finn Teddys Musikbanko på Kammerateriet.")).toEqual(["Bingo"]);
    expect(categories("DiscoBrunch på Kammerateriet")).toEqual(["Brunch"]);
    expect(categories("BearnaiseKlubben på Kammerateriet")).toEqual(["Middag"]);
    expect(categories("Ølsmagning på Bogholderiet")).toEqual(["Ølsmagning"]);
    expect(categories("Tap Takeover med Planted")).toEqual(["Tap takeover"]);
    expect(categories("PLANTED Live på Kammerateriet")).toEqual(["Koncert"]);
    expect(categories("Baltic Porter Day")).toEqual([]);
    expect(one({ title: "Planted Havnefest", venue: null, address: null, priceDKK: null, free: null, priceText: null })).toMatchObject({ categories: ["Festival"], indoor: null, venue: null, address: null, free: null, priceMin: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar, and both bars are on Svendborg's map", async () => {
    const urls: string[] = [];
    const article = (id: string, meta: string, title: string, location = "") =>
      `<article class="kam-event"><p class="kam-event__meta">${meta}</p><h3 class="kam-event__title">${title}</h3><p class="kam-event__description" id="kam-event-description-${id}-short">Det</p>
      <p class="kam-event__description" id="kam-event-description-${id}-full" hidden>Det er gratis at deltage.</p>${location && `<p class="kam-event__location">${location}</p>`}</article>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!doctype html><html><body><section class="kam-events"><div class="kam-events__list">${[
        article("9000001", "Onsdag d. 18. december 2030 · kl. 18.30", "Kammerateriets Quiz Show"),
        article("9000002", "Onsdag d. 18. december 2030 · kl. 19.30 · På Bogholderiet", "Planted Ølsmagning", "Bogholderiet · Frederiksø 2 5700 Svendborg"),
        article("9000003", "Torsdag d. 19. december 2030 · kl. 18.00", "BearnaiseKlubben på Kammerateriet"),
      ].join("")}</div></section></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("kammerateriet", DATE, { city: SVENDBORG, deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://kammerateriet.dk/kalender/"]);
    expect(r.items).toMatchObject([
      { id: "kammerateriet:9000001", title: "Kammerateriets Quiz Show", time: "18:30", venue: "Kammerateriet", area: "svendborg", free: true },
      { id: "kammerateriet:9000002", title: "Planted Ølsmagning", time: "19:30", venue: "Bogholderiet", area: "svendborg", free: true },
    ]);
    // each bar has its own point, by its address
    const points = placed(SVENDBORG, r.items as any, new Map()).map((i) => i.point!);
    expect(points.map((p) => areaOf(SVENDBORG, p))).toEqual(["svendborg", "svendborg"]);
    expect(points[0]).not.toEqual(points[1]);
  });
});
