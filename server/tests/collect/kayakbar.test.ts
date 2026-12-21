/** Kayak Bar, the harbour bar under Knippelsbro, from its own events list on kayakbar.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kayakbar-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `70001-${DATE}-2000`, title: "Koncert – Planted – Jazzfestival", date: DATE, time: "20:00", endTime: null, venue: "Kayak Bar", address: "Børskaj 12, 1221 København K", area: "cph",
  priceDKK: 100, free: false, priceText: "100,- (80,- for studerende)", soldOut: null, cancelled: false, url: "https://kayakbar.dk/event/planted/", ticketUrl: "https://billetto.example/e/1",
  description: "Dørene åbner kl. 19.00 Pris: 100,-", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("kayakbar", { events: [row(over)] }, DATE)[0]!;

describe("kayakbar", () => {
  test("is a source", () => expect(SOURCES).toContain("kayakbar"));

  test("a concert with its price; only the asked day", () => {
    expect(itemsOf("kayakbar", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `kayakbar:70001-${DATE}-2000`, source: "kayakbar", kind: "event", title: "Koncert – Planted – Jazzfestival", date: DATE, time: "20:00", endTime: null, venue: "Kayak Bar",
        address: "Børskaj 12, 1221 København K", priceText: "100,- (80,- for studerende)", priceMin: 100, priceMax: 100, free: false, audience: [], categories: ["Koncert"], indoor: true,
        url: "https://kayakbar.dk/event/planted/", extra: { description: "Dørene åbner kl. 19.00 Pris: 100,-", onSale: null },
      }),
    ]);
  });

  test("a DJ night with no price, the board games, music bingo, Lucia on the water, a sold-out one, a cancelled one", () => {
    expect(one({ title: "DJ NIGHT – PLANTED", priceDKK: null, free: null, priceText: null, description: null })).toMatchObject({ categories: ["DJ"], free: null, priceMin: null, indoor: null, extra: { onSale: null } });
    expect(one({ title: "TINY DISCO – Pop-up bar hver torsdag" })).toMatchObject({ categories: ["DJ"], indoor: null });
    expect(one({ title: "BURGER & BRÆTSPIL" })).toMatchObject({ categories: ["Brætspil"], indoor: true });
    expect(one({ title: "Musik Bingo – Kayak Bar x Planted" })).toMatchObject({ categories: ["Bingo"], indoor: true });
    expect(one({ title: "Lucia i Kayak 2030" })).toMatchObject({ categories: ["Lucia"], indoor: false });
    expect(one({ soldOut: true })).toMatchObject({ extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the list and maps its rows", async () => {
    const urls: string[] = [];
    const post = (id: number, start: string) => ({
      id, link: "https://kayakbar.dk/event/planted/", title: { rendered: "Koncert &#8211; Planted" },
      content: { rendered: '<p><em>Pris: 100,-</em></p><p>A &amp; B</p><p>Køb billet <a href="https://billetto.example/e/1">her</a></p>' }, acf: { dato_og_tid: start, price: "100" },
    });
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return Response.json([post(70001, `${DATE} 20:00:00`), post(70002, "2030-12-21 20:00:00")]);
    }) as unknown as typeof fetch;
    const r = await fetchDay("kayakbar", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://kayakbar.dk/wp-json/wp/v2/events?per_page=100&_fields=id%2Clink%2Ctitle%2Ccontent%2Cacf"]);
    expect(r.items).toMatchObject([
      { id: `kayakbar:70001-${DATE}-2000`, title: "Koncert – Planted", time: "20:00", venue: "Kayak Bar", priceMin: 100, priceText: "100,-", categories: ["Koncert"], extra: { description: "Pris: 100,- A & B Køb billet her" } },
    ]);
  });
});
