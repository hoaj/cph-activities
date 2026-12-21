/** Ungdomshuset on Dortheavej 61, from the calendar in its front page's data, ungdomshuset.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-ungdomshuset-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "1001", title: "PLANTED RELEASE", category: "Koncerter", date: DATE, time: "20:00", endTime: null, venue: "Ungdomshuset", room: "Salen", address: "Dortheavej 61, 2400 København NV",
  area: "cph", priceDKK: 60, free: false, priceText: "60 DKK", soldOut: null, cancelled: false, url: "https://www.ungdomshuset.dk/kalender/1001", ticketUrl: null,
  description: "PLANTED BAND\nFast and loud", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("ungdomshuset", { events: [row(over)] }, DATE)[0]!;

describe("ungdomshuset", () => {
  test("is a source", () => expect(SOURCES).toContain("ungdomshuset"));

  test("a concert in the house; only the asked day", () => {
    expect(itemsOf("ungdomshuset", { events: [row(), row({ id: "1002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "ungdomshuset:1001", source: "ungdomshuset", kind: "event", title: "PLANTED RELEASE", date: DATE, time: "20:00", endTime: null, venue: "Ungdomshuset",
        address: "Dortheavej 61, 2400 København NV", priceText: "60 DKK", priceMin: 60, priceMax: 60, free: false, audience: [], categories: ["Koncert"], indoor: true,
        url: "https://www.ungdomshuset.dk/kalender/1001", extra: { description: "PLANTED BAND Fast and loud", onSale: null },
      }),
    ]);
  });

  test("the house's own event types, two prices, a demonstration elsewhere, sold out and cancelled", () => {
    expect(one({ category: "Folkekøkken", priceDKK: null, free: null, priceText: null })).toMatchObject({ categories: ["Folkekøkken"], priceMin: null, free: null });
    expect(one({ category: "Oplæg" })).toMatchObject({ categories: ["Oplæg"] });
    expect(one({ category: null, time: null })).toMatchObject({ categories: [], time: null });
    expect(one({ category: "For børn og voksne" })).toMatchObject({ audience: ["børn"] });
    expect(one({ priceDKK: null, free: null, priceText: "70 / 200 kr (valgfri)" })).toMatchObject({ priceMin: 70, priceMax: 200, free: null });
    expect(one({ priceDKK: 0, free: true, priceText: "Gratis" })).toMatchObject({ priceMin: 0, free: true });
    expect(one({ category: "Demonstration", venue: "A PLACE ON NØRREBRO, TBA", room: null, address: null })).toMatchObject({ venue: "A PLACE ON NØRREBRO, TBA", address: null, indoor: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the front page and maps its rows", async () => {
    const urls: string[] = [];
    const item = (id: string, date: string, title: string) => ({
      _id: `doc-${id}`, title, date, place: "Salen ", price: "60 DKK", slug: { _type: "slug", current: `kalender/${id}` }, event_type: { _ref: "type-concerts", _type: "reference" },
      introduction: [{ _key: "b", _type: "block", children: [{ _key: "s", _type: "span", marks: [], text: "Planted." }], markDefs: [], style: "normal" }], content: null, outro: null,
    });
    const props = JSON.stringify({
      events: [item("1001", "fredag 20. dec. 2030 kl. 20:00", "PLANTED RELEASE - UDSOLGT"), item("1002", "lørdag 21. dec. 2030 kl. 20:00", "OTHER")],
      eventTypes: [{ _id: "type-concerts", name: "Koncerter", sortOrder: 1 }],
    });
    const flight = `7:["$","div",null,{"children":[["$","$L17",null,${props}]]}]\n`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!DOCTYPE html><html><body><script>self.__next_f.push(${JSON.stringify([1, flight])})</script></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("ungdomshuset", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.ungdomshuset.dk/"]);
    expect(r.items).toMatchObject([
      { id: "ungdomshuset:1001", title: "PLANTED RELEASE", time: "20:00", venue: "Ungdomshuset", priceMin: 60, categories: ["Koncert"], extra: { description: "Planted.", onSale: false } },
    ]);
  });
});
