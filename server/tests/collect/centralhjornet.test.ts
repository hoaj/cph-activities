/** Centralhjørnet, the gay bar in Kattesundet, from its own calendar page on centralhjornet.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-centralhjornet-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `9001-${DATE}-2000`, title: "PLANTED – med det hele", date: DATE, time: "20:00", endTime: null, venue: "Centralhjørnet", address: "Kattesundet 18, 1458 København K", area: "cph",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, url: "https://www.centralhjornet.dk/kalender.aspx", ticketUrl: null,
  description: "Dansktop dragshow på Store Scene.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("centralhjornet", { events: [row(over)] }, DATE)[0]!;

describe("centralhjornet", () => {
  test("is a source", () => expect(SOURCES).toContain("centralhjornet"));

  test("a drag show, indoors, with no price the page names; only the asked day", () => {
    expect(itemsOf("centralhjornet", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `centralhjornet:9001-${DATE}-2000`, source: "centralhjornet", kind: "event", title: "PLANTED – med det hele", date: DATE, time: "20:00", endTime: null, venue: "Centralhjørnet",
        address: "Kattesundet 18, 1458 København K", priceText: null, priceMin: null, priceMax: null, free: null, ageFrom: null, audience: [], categories: ["Dragshow"], indoor: true,
        url: "https://www.centralhjornet.dk/kalender.aspx", extra: { description: "Dansktop dragshow på Store Scene.", onSale: null },
      }),
    ]);
  });

  test("revue songs, the Christmas draw for those over 18, a sold-out lunch with its price, a cancelled show", () => {
    expect(one({ title: "PLANTED VISEMAND", description: "En søndag med klassiske revyviser." })).toMatchObject({ categories: ["Revy"] });
    expect(one({ title: "PLANTEDS PAKKEKALENDER", time: "19:00", description: "Hver dag trækker vi en pakke. Deltagere i lodtrækningen skal være fyldt 18 år." })).toMatchObject({ categories: ["Lodtrækning"], ageFrom: 18 });
    expect(one({ title: "PLANTED FROKOST", description: "Bestilling i baren.", endTime: "16:00", priceDKK: 595, free: false, priceText: "kr. 595,- pr. person", soldOut: true })).toMatchObject({
      categories: ["Frokost"], endTime: "16:00", priceMin: 595, priceMax: 595, free: false, priceText: "kr. 595,- pr. person", extra: { onSale: false },
    });
    // a show the page says nothing more of is left to the analysis
    expect(one({ title: "PLANTED HJEM TIL JUL", description: "Planted synger julen ind." })).toMatchObject({ categories: [] });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar page and maps its rows", async () => {
    const urls: string[] = [];
    // the page writes no year, but may; a planted year keeps the test from depending on today
    const block = (id: number, weekday: string, day: string, title: string) =>
      `<div id="site-container-${id}" class="Container Placeholder con-39 "><div class="row"><div class="column"><div class="Module-1 Textarea"><p class="custom35">\u200b${weekday}</p><p class="custom33">${day}</p><p class="custom35">kl. 20:00</p></div></div>` +
      `<div class="column"><div class="Module-2 Textarea"><h2>${title}</h2><p>Dansktop dragshow &amp; sang.</p></div></div></div></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const blocks = block(1, "fredag", "20/12-30", "PLANTED – UDSOLGT") + block(2, "lørdag", "21/12-30", "OTHER");
      return new Response(`<!doctype html><html><body><div class="Container ModuleElement ContentField Main con-55">${blocks}</div></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("centralhjornet", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.centralhjornet.dk/kalender.aspx"]);
    expect(r.items).toMatchObject([{ id: `centralhjornet:1-${DATE}-2000`, title: "PLANTED", time: "20:00", categories: ["Dragshow"], extra: { description: "Dansktop dragshow & sang.", onSale: false } }]);
  });
});
