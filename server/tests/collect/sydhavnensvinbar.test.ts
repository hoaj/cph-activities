/** Sydhavnens Vinbar: the wine bar in Sydhavnen, from its shop's events collection. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf, SOURCE_DEFS } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2031-01-22";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-sydhavnensvinbar-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "900", title: "Planted VinQuiz", date: DATE, time: "18:00", venue: "Sydhavnens Vinbar", address: "Borgbjergsvej 52, 2450 København SV", area: "kbh",
  priceDKK: 99, soldOut: false, cancelled: false, description: "En aften\nmed vin",
  url: "https://sydhavnensvinbar.dk/products/planted", ticketUrl: "https://sydhavnensvinbar.dk/products/planted?variant=900", ...over,
});

describe("sydhavnensvinbar", () => {
  test("is a source, read with plain fetch", () => {
    expect(SOURCES).toContain("sydhavnensvinbar");
    expect(SOURCE_DEFS.sydhavnensvinbar.fromChrome).toBeUndefined();
  });

  test("a wine quiz at 99 kr., indoors, linking the page with its date chosen", () => {
    expect(itemsOf("sydhavnensvinbar", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "sydhavnensvinbar:900", source: "sydhavnensvinbar", kind: "event", title: "Planted VinQuiz", date: DATE, time: "18:00",
        venue: "Sydhavnens Vinbar", address: "Borgbjergsvej 52, 2450 København SV", area: "kbh", priceMin: 99, free: false,
        categories: ["Quiz"], indoor: true, url: "https://sydhavnensvinbar.dk/products/planted?variant=900",
        extra: { description: "En aften med vin", onSale: null },
      }),
    ]);
  });

  test("a sold-out tasting is not on sale; a cancelled one says so; another event has no category; only the asked day", () => {
    expect(itemsOf("sydhavnensvinbar", { events: [row({ title: "Planted Champagnesmagning", soldOut: true })] }, DATE)[0]).toMatchObject({ categories: ["Wine tasting"], extra: { onSale: false } });
    expect(itemsOf("sydhavnensvinbar", { events: [row({ title: "Planted Strikkeklub", cancelled: true })] }, DATE)[0]).toMatchObject({ categories: [], extra: { cancelled: true } });
    expect(itemsOf("sydhavnensvinbar", { events: [row()] }, "2031-01-23")).toEqual([]);
  });

  test("fetchDay runs the real command on the shop's events collection and maps its rows", async () => {
    const paths: string[] = [];
    const product = (handle: string, title: string, offers: string[]) => ({
      product_id: handle, title, description: "<p>Kl. 18.00</p>\n<p>Sted: Minibaren, Borgbjergsvej 54, 2450 København SV.</p>",
      offers: offers.map((o, i) => ({ title: o, offer_id: 10 + i, price: 79, in_stock: i > 0 })),
    });
    const fake = (async (input: RequestInfo | URL) => {
      paths.push(new URL(String(input instanceof Request ? input.url : input)).pathname);
      const products = [product("strik", "Planted Strikkeklub", ["22. januar 2031", "23. januar 2031"]), product("gavekort", "Gavekort", ["200 kr"])];
      return new Response(JSON.stringify({ products }), { headers: { "content-type": "application/json+oembed; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("sydhavnensvinbar", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(paths).toEqual(["/collections/arrangementer.oembed"]);
    expect(r.items).toMatchObject([{ id: "sydhavnensvinbar:10", title: "Planted Strikkeklub", time: "18:00", venue: "Minibaren", address: "Borgbjergsvej 54, 2450 København SV", priceMin: 79, extra: { onSale: false } }]);
  });
});
