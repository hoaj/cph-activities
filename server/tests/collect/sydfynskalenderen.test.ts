/** Sydfynskalenderen, South Funen's shared calendar, from its front page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import KBH from "../../cities/kbh";
import SVENDBORG from "../../cities/svendborg";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { sourcesOf } from "../../src/collect/types";

const DATE = "2030-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-sydfynskalenderen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "901", title: "Planted koncert", category: "Musik", date: DATE, time: "19:30", endTime: "21:00", venue: "Planted Hus", address: "Plantevej 4, 5700 Svendborg", area: "svendborg",
  priceMinDKK: 75, priceMaxDKK: 120, free: false, priceText: "120 kr. / 75 kr.", soldOut: null, cancelled: false, url: "https://sydfynskalenderen.dk/arrangement/planted-koncert", link: null, description: "A planted line.", ...over,
});
const items = (...over: Record<string, unknown>[]) => itemsOf("sydfynskalenderen", { events: over.map(row) }, DATE);

describe("sydfynskalenderen", () => {
  test("leads none of Svendborg's calendars, and is not Copenhagen's", () => {
    const order = sourcesOf(SVENDBORG);
    expect(order.indexOf("sydfynskalenderen")).toBeGreaterThan(Math.max(order.indexOf("kultunaut"), order.indexOf("aof")));
    expect(sourcesOf(KBH)).not.toContain("sydfynskalenderen");
  });

  test("an event with its prices, linked to the calendar; only the asked day", () => {
    expect(items({}, { id: "902", date: "2030-12-19" })).toEqual([
      expect.objectContaining({
        id: "sydfynskalenderen:901", source: "sydfynskalenderen", title: "Planted koncert", date: DATE, time: "19:30", endTime: "21:00", venue: "Planted Hus", address: "Plantevej 4, 5700 Svendborg",
        area: "svendborg", categories: ["Musik"], audience: [], indoor: null, priceMin: 75, priceMax: 120, free: false, url: "https://sydfynskalenderen.dk/arrangement/planted-koncert",
      }),
    ]);
  });

  test("no church service and no cinema; its categories", () => {
    expect(items({ title: "Nytårsgudstjeneste" }, { title: "Planted film", category: "Film" })).toEqual([]);
    expect(items({ category: "Diverse/Andet" })[0]).toMatchObject({ categories: [] });
    expect(items({ category: "For Børn/familie" })[0]).toMatchObject({ audience: ["børn"] });
    expect(items({ category: "Teater" })[0]).toMatchObject({ indoor: true });
  });

  test("fetchDay runs the real command on the front page", async () => {
    const urls: string[] = [];
    const event = (id: number, startDate: string) => ({
      id, slug: `planted-${id}`, name: "PLANTED KONCERT", description: null, place: { name: "Planted Hus", address: "Plantevej 4", zipCode: "5700", city: "Svendborg" }, category: { name: "Musik" }, link: null,
      startDate, endDate: null, time: null, priceType: 2, ticketPrice: null, ticketSale: null,
    });
    const page = JSON.stringify({ props: { events: { daily: [event(901, `${DATE}T18:30:00.000000Z`), event(902, "2030-12-20T18:30:00.000000Z")] } } }).replaceAll('"', "&quot;");
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!DOCTYPE html><html><body><div id="app" data-page="${page}"></div></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("sydfynskalenderen", DATE, { city: SVENDBORG, deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://sydfynskalenderen.dk/"]);
    expect(r.items).toMatchObject([{ id: "sydfynskalenderen:901", title: "Planted koncert", time: "19:30", venue: "Planted Hus", area: "svendborg", free: true }]);

    // a visit asks for all its dates at once, further than the page goes: no date is incomplete for that, or the map would call its events old
    urls.length = 0;
    const visit = { dates: [DATE, "2030-12-20", "2030-12-31"] };
    for (const [date, n] of [[DATE, 1], ["2030-12-20", 1], ["2030-12-31", 0]] as const) {
      const d = await fetchDay("sydfynskalenderen", date, { city: SVENDBORG, visit, deps: { fetch: fake, stateRoot, retryDelays: [] } });
      expect(d).toMatchObject({ ok: true, complete: true });
      expect(d.items).toHaveLength(n);
    }
    expect(urls).toHaveLength(1);
  });
});
