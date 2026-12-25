/** Forelsket i en fart: singles events, from its shop's Copenhagen events collection. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay, type Visit } from "../../src/collect/fetch-day";
import { itemsOf, SOURCE_DEFS } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2031-01-11";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-forelsketienfart-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-speeddating", title: "Speeddating 30-40 år", date: DATE, time: "12:50", venue: null, address: null, area: "cph",
  priceDKK: 265, soldOut: false, cancelled: false, description: "Er du klar\ntil noget nyt?",
  url: "https://forelsketienfart.dk/products/planted-speeddating", ticketUrl: "https://forelsketienfart.dk/products/planted-speeddating", ...over,
});

describe("forelsketienfart", () => {
  test("is a source, read with plain fetch", () => {
    expect(SOURCES).toContain("forelsketienfart");
    expect(SOURCE_DEFS.forelsketienfart.fromChrome).toBeUndefined();
  });

  test("a speed dating at 265 kr., for adults, indoors, without a place, linking the page that sells it", () => {
    expect(itemsOf("forelsketienfart", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "forelsketienfart:planted-speeddating", source: "forelsketienfart", kind: "event", title: "Speeddating 30-40 år", date: DATE, time: "12:50",
        venue: null, address: null, area: "cph", priceMin: 265, free: false, audience: ["voksne"], categories: ["Dating"], indoor: true,
        url: "https://forelsketienfart.dk/products/planted-speeddating", extra: { description: "Er du klar til noget nyt?", onSale: null },
      }),
    ]);
  });

  test("a sold-out one is not on sale; a cancelled one says so; only the asked day", () => {
    expect(itemsOf("forelsketienfart", { events: [row({ soldOut: true })] }, DATE)[0]).toMatchObject({ extra: { onSale: false } });
    expect(itemsOf("forelsketienfart", { events: [row({ cancelled: true })] }, DATE)[0]).toMatchObject({ extra: { cancelled: true } });
    expect(itemsOf("forelsketienfart", { events: [row()] }, "2031-01-12")).toEqual([]);
  });

  test("fetchDay runs the real command on the shop's Copenhagen collection and maps its rows", async () => {
    const paths: string[] = [];
    const product = (handle: string, title: string, inStock: boolean[]) => ({
      product_id: handle, title, description: "<p>Er du klar til at prøve noget nyt?</p>\n<p><strong>12:50.</strong> Dørene åbner.</p>",
      offers: inStock.map((s, i) => ({ title: i ? "Kvinde" : "Mand", offer_id: 10 + i, price: 265, in_stock: s })),
    });
    const fake = (async (input: RequestInfo | URL) => {
      paths.push(new URL(String(input instanceof Request ? input.url : input)).pathname);
      const products = [product("a", "11. januar 2031: Speeddating 30-40 år", [false, false]), product("b", "12. januar 2031: Speeddating 40-50 år", [true, true])];
      return new Response(JSON.stringify({ products }), { headers: { "content-type": "application/json+oembed; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("forelsketienfart", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(paths).toEqual(["/collections/events-kobenhavn.oembed"]);
    expect(r.items).toMatchObject([{ id: "forelsketienfart:a", title: "Speeddating 30-40 år", time: "12:50", venue: null, priceMin: 265, extra: { onSale: false } }]);
  });
});

test("a shop that keeps answering 429 is waited for once a visit, not once a date", async () => {
  let requests = 0;
  const fake = (async () => (requests++, new Response("slow down", { status: 429 }))) as unknown as typeof fetch;
  // one short pause stands for the minute (one retry); the skill's own two pauses give two retries
  const deps = { fetch: fake, stateRoot, retryDelays: [1] };
  const visit: Visit = { dates: ["2030-12-17", "2030-12-18"] };
  await fetchDay("forelsketienfart", "2030-12-17", { deps, visit });
  expect(requests).toBe(2 + 3); // the visit's one call with the long pause, then that date alone without it
  await fetchDay("forelsketienfart", "2030-12-18", { deps, visit });
  expect(requests).toBe(2 + 3 + 3);
}, 20_000);
