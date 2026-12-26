/** Svendborgsund Bryghus, a brewery in Svendborg, from sundbryg.dk. Values are planted. */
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
const stateRoot = mkdtempSync(join(tmpdir(), "collect-sundbryg-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "901", title: "Fyraftenskoncert - Planted", date: DATE, time: "17:00", endTime: null, venue: "Svendborgsund Bryghus", address: "Nyborgvej 4D, 5700 Svendborg", area: "svendborg",
  priceDKK: 40, free: false, priceText: "40 kr.", soldOut: null, cancelled: false, url: "https://sundbryg.dk/events/#901", ticketUrl: null, description: "A planted line.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("sundbryg", { events: [row(over)] }, DATE)[0]!;

describe("sundbryg", () => {
  test("is Svendborg's, and not Copenhagen's", () => {
    expect(sourcesOf(SVENDBORG)).toContain("sundbryg");
    expect(sourcesOf(KBH)).not.toContain("sundbryg");
  });

  test("a concert with a price, in Svendborg; only the asked day", () => {
    expect(itemsOf("sundbryg", { events: [row(), row({ id: "902", date: "2030-12-25" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "sundbryg:901", source: "sundbryg", kind: "event", title: "Fyraftenskoncert - Planted", date: DATE, time: "17:00", endTime: null, venue: "Svendborgsund Bryghus",
        address: "Nyborgvej 4D, 5700 Svendborg", area: "svendborg", priceText: "40 kr.", priceMin: 40, priceMax: 40, free: false, categories: ["Koncert"], indoor: true,
        url: "https://sundbryg.dk/events/#901", extra: { description: "A planted line.", onSale: null },
      }),
    ]);
  });

  test("categories from the title's own words; free; no time; sold out; cancelled", () => {
    const categories = (title: string) => one({ title }).categories;
    expect([categories("Fredagsrock – Planted"), categories("Musikbingo"), categories("Comedyaften - Vært Planted"), categories("Svendborgsund Ølfestival"), categories("Planted Live Show")]).toEqual([["Koncert"], ["Bingo"], ["Comedy"], ["Festival"], []]);
    expect(one({ priceDKK: 0, free: true, priceText: "Fri entré", time: null })).toMatchObject({ free: true, priceMin: 0, time: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page, and the brewery is on Svendborg's map", async () => {
    const urls: string[] = [];
    const block = (id: string, start: string, title: string, price: string) =>
      `<div class="jet-listing-grid__item" data-post-id="${id}"><div class="billede"><p class="elementor-heading-title">${price}</p></div><div class="jet-listing-dynamic-field__content">${start}</div>
      <h3 class="elementor-heading-title">${title}</h3><div class="elementor-widget-text-editor"><p>A planted line.</p></div></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!doctype html><html><body><div class="jet-listing-grid">${block("901", "18/12/2030 - 17:00", "Fredagsrock – Planted", "Fri entré")}${block("902", "19/12/2030 - 19:30", "Musikbingo", "40kr.")}</div></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("sundbryg", DATE, { city: SVENDBORG, deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://sundbryg.dk/events/"]);
    expect(r.items).toMatchObject([{ id: "sundbryg:901", title: "Fredagsrock – Planted", time: "17:00", venue: "Svendborgsund Bryghus", area: "svendborg", free: true }]);
    expect(placed(SVENDBORG, r.items as any, new Map()).map((i) => areaOf(SVENDBORG, i.point!))).toEqual(["svendborg"]);
  });
});
