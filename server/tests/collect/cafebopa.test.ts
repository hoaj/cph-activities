/** Café Bopa, the bistro bar on Bopa Plads, from the events page of its own site. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-cafebopa-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `dj-planted-${DATE}-2200`, title: "DJ Planted", date: DATE, time: "22:00", endTime: "03:00", venue: "Café Bopa", address: "Løgstørgade 8, 2100 København Ø", area: "kbh",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, url: "https://www.cafebopa.dk/events/planted", ticketUrl: null,
  description: "House / Disko", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("cafebopa", { events: [row(over)] }, DATE)[0]!;

describe("cafebopa", () => {
  test("is a source", () => expect(SOURCES).toContain("cafebopa"));

  test("a named DJ night, for grown-ups since it starts late, price not known; only the asked day", () => {
    expect(itemsOf("cafebopa", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `cafebopa:dj-planted-${DATE}-2200`, source: "cafebopa", kind: "event", title: "DJ Planted", date: DATE, time: "22:00", endTime: "03:00", venue: "Café Bopa",
        address: "Løgstørgade 8, 2100 København Ø", priceText: null, priceMin: null, priceMax: null, free: null, audience: ["voksne"], categories: ["DJ"], indoor: true,
        url: "https://www.cafebopa.dk/events/planted", extra: { description: "House / Disko", onSale: null },
      }),
    ]);
  });

  test("a band, New Year's Eve, a night with an entrance, a sold-out one and a cancelled one", () => {
    expect(one({ title: "Planted Trio", description: "Live jazz", time: "20:00" })).toMatchObject({ categories: ["Koncert"], audience: [] });
    expect(one({ title: "Nytår på Planted", description: "6 retters menu og DJ", time: "17:30", endTime: null })).toMatchObject({ categories: ["Nytår"], audience: [] });
    expect(one({ priceDKK: 50, free: false, priceText: "Entré 50 kr." })).toMatchObject({ priceMin: 50, priceMax: 50, free: false, priceText: "Entré 50 kr." });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps its rows", async () => {
    const urls: string[] = [];
    const text = (t: string) => `<div data-framer-component-type="RichTextContainer"><p class="framer-text">${t}</p></div>`;
    const html = `<!doctype html><html><body><section data-framer-name="Blog Section"><a data-framer-name="Blog Item" href="./events/planted">
      <div data-framer-name="Content">${text("DJ's resten af året")}<div><div data-framer-name="Meta">${text("1. december til 31. december, fredag og lørdag")}${text("Kl 22 - 03")}</div></div>
      ${text("Fredag 20. december 2030 – DJ Planted – House / Disko<br>Lørdag 21. december 2030 – DJ Seed – Funk")}</div></a></section></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("cafebopa", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.cafebopa.dk/events"]);
    expect(r.items).toMatchObject([
      { id: `cafebopa:dj-planted-${DATE}-2200`, title: "DJ Planted", time: "22:00", endTime: "03:00", venue: "Café Bopa", categories: ["DJ"], url: "https://www.cafebopa.dk/events/planted", extra: { description: "House / Disko" } },
    ]);
  });
});
