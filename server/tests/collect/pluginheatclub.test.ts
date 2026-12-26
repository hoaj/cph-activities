/** Sessions at Plugin Heat Club, from its Mariana Tek booking system. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-pluginheatclub-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const one = (over: Record<string, unknown>) =>
  itemsOf("pluginheatclub", { events: [{ id: "1", title: "Deep Session", date: DATE, time: "07:00", endTime: "08:15", venue: "Plugin Heat Club Amager", priceDKK: 250, priceText: "250 kr.", description: "Planted.", ...over }] }, DATE)[0];

describe("pluginheatclub", () => {
  test("a gus named by the mood says that it is a saunagus", () => {
    expect(one({})).toMatchObject({ title: "Saunagus: Deep Session", categories: ["Saunagus"], audience: [], indoor: true, priceMin: 250 });
    expect(one({ title: "New Year Special Peak" })).toMatchObject({ title: "Saunagus: New Year Special Peak" });
    expect(one({ title: "Club in Danish - Techno" })).toMatchObject({ title: "Saunagus: Club in Danish - Techno" });
  });

  test("the other sessions keep their title: a kids' sauna, an event with a gus, breathwork", () => {
    expect(one({ title: "Kids Sauna" })).toMatchObject({ title: "Kids Sauna", categories: ["Sauna"], audience: ["børn", "familie"] });
    expect(one({ title: "New Year run", description: "A run and a party sauna gus." })).toMatchObject({ title: "New Year run", categories: ["Saunagus"] });
    expect(one({ title: "BREATHWORK" })).toMatchObject({ title: "BREATHWORK", categories: [] });
  });

  test("fetchDay runs the real command and maps its rows", async () => {
    const fake = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      if (url.pathname.endsWith("/buy-page"))
        return Response.json({ buy_page_sections: [{ product_listings: [{ product_type: "credits", price_incl_tax: 250, tags: [1], product_display_attributes: [{ name: "Credit Quantity", value: "1" }] }] }] });
      const location = { id: "9", name: "Amager", address_line_one: "Plantedvej 1", postal_code: "2300", latitude: "55.67", longitude: "12.61" };
      return Response.json({ next: null, results: [{ id: "77", name: "🌋Peak session - Amager", start_date: DATE, start_time: "18:00:00", available_spot_count: 0, class_tags: [{ id: "1" }], class_type: { duration: 75 }, location }] });
    }) as unknown as typeof fetch;
    const r = await fetchDay("pluginheatclub", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], complete: true });
    expect(r.items).toMatchObject([{ id: "pluginheatclub:77", title: "Saunagus: Peak session", time: "18:00", endTime: "19:15", venue: "Plugin Heat Club Amager", point: { lat: 55.67, lng: 12.61 }, priceMin: 250, extra: { onSale: false } }]);
  });
});
