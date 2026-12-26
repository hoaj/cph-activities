/** DGI Byen, the saunagus in Saunahuset of Vandkulturhuset, from its booking list on Halbooking. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-dgibyen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "70001", title: "Saunagus 60 min.", date: DATE, time: "14:45", endTime: "15:45", venue: "DGI Byen", address: "Tietgensgade 65, 1704 København V", area: "kbh",
  priceDKK: 200, free: false, priceText: "200 kr. inkl. adgang til Vandkulturhuset", soldOut: null, cancelled: false,
  url: "https://dgi-byen.halbooking.dk/newlook/proc_vishold.asp?hold=70001", ticketUrl: "https://dgi-byen.halbooking.dk/newlook/proc_vishold.asp?hold=70001",
  description: "Vandkulturhuset: Saunahuset. Gusmester: Planted Gusmester", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("dgibyen", { events: [row(over)] }, DATE)[0]!;

describe("dgibyen", () => {
  test("is a source", () => expect(SOURCES).toContain("dgibyen"));

  test("a saunagus class with its drop-in price, indoors, from 16; only the asked day", () => {
    expect(itemsOf("dgibyen", { events: [row(), row({ id: "70002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "dgibyen:70001", source: "dgibyen", kind: "event", title: "Saunagus 60 min.", date: DATE, time: "14:45", endTime: "15:45", venue: "DGI Byen",
        address: "Tietgensgade 65, 1704 København V", priceText: "200 kr. inkl. adgang til Vandkulturhuset", priceMin: 200, priceMax: 200, free: false, ageFrom: 16, audience: [],
        categories: ["Saunagus"], indoor: true, url: "https://dgi-byen.halbooking.dk/newlook/proc_vishold.asp?hold=70001",
        extra: { description: "Vandkulturhuset: Saunahuset. Gusmester: Planted Gusmester", onSale: null },
      }),
    ]);
  });

  test("a New Year event, a full class, one with no price, a cancelled one", () => {
    expect(one({ title: "Nytårs Saunagus - Planted", priceDKK: 279, priceText: "279 kr. inkl. adgang til Vandkulturhuset" })).toMatchObject({ categories: ["Saunagus"], priceMin: 279 });
    expect(one({ soldOut: true })).toMatchObject({ extra: { onSale: false } });
    expect(one({ priceDKK: null, free: null, priceText: null })).toMatchObject({ priceMin: null, priceMax: null, free: null, priceText: null });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the list and maps its rows", async () => {
    const urls: string[] = [];
    const hold = (id: number, date: string, status: string, price: string | null) => `<tr class='infinite-item' id='item${id}'>
<td class='liste_narrow'><table><tr><td><div class='hold'><div class='holdinfo'><span class='strong'>Saunagus 60 min.</span><br>${date}<br>14:45 - 15:45<br>Vandkulturhuset: Saunahuset<br>Planted Gusmester<br>${status}${price ? `<br>DKK  ${price}` : ""}</div></div></td></tr></table></td></tr>`;
    const page = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><table><tbody class='infinite-container waypoint'>
${hold(70001, "Fre 20. dec 2030", "+9 ledige pladser", "200,00")}${hold(70002, "Fre 20. dec 2030", "Optaget, også på venteliste", null)}${hold(70003, "Lør 21. dec 2030", "+9 ledige pladser", "200,00")}
</tbody></table><a class='infinite-more-link' href='proc_liste.asp?liste=liste1&amp;dato=21-12-2030&amp;forrigetype=230&amp;seson=0&amp;scroll=0'></a></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("dgibyen", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    // the page ends after the day, so its next page is not asked for
    expect(urls).toEqual(["https://dgi-byen.halbooking.dk/newlook/proc_liste.asp?kategori=508"]);
    expect(r.items).toMatchObject([
      { id: "dgibyen:70001", title: "Saunagus 60 min.", time: "14:45", endTime: "15:45", priceMin: 200, extra: { description: "Vandkulturhuset: Saunahuset. Gusmester: Planted Gusmester", onSale: null } },
      { id: "dgibyen:70002", priceMin: 200, extra: { onSale: false } },
    ]);
  });
});
