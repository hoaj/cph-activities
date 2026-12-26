/** RUST on Nørrebro, from the programme on its front page, rust.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-rust-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const urls: string[] = [];
const answer = (body: string) =>
  (async (input: RequestInfo | URL) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return new Response(`<!doctype html><html><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
  }) as unknown as typeof fetch;
const row = (over: Record<string, unknown> = {}) => ({
  id: "8001", title: "Planted Band (UK)", category: "Koncert", date: DATE, time: "20:00", doorsTime: "19:00", venue: "RUST", address: "Guldbergsgade 8, 2200 København N", area: "kbh",
  priceDKK: 160, free: false, priceText: "160 kr.", ageFrom: null, soldOut: null, cancelled: false, url: "https://rust.dk/#event-8001", ticketUrl: "https://tickets.example/1",
  description: "A planted text.", ...over,
});

describe("rust", () => {
  test("is a source", () => expect(SOURCES).toContain("rust"));

  test("a concert, linked to its tickets; only the asked day", () => {
    expect(itemsOf("rust", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "rust:8001", source: "rust", kind: "event", title: "Planted Band (UK)", date: DATE, time: "20:00", venue: "RUST", address: "Guldbergsgade 8, 2200 København N",
        priceText: "160 kr.", priceMin: 160, priceMax: 160, free: false, ageFrom: null, categories: ["Koncert"], indoor: true, url: "https://tickets.example/1",
        extra: { description: "A planted text.", onSale: null },
      }),
    ]);
  });

  test("the nightclub, a concert in another house, sold out and cancelled", () => {
    expect(itemsOf("rust", { events: [row({ category: "NATKLUB", ageFrom: 21, ticketUrl: null })] }, DATE)[0]).toMatchObject({ categories: ["Natklub"], ageFrom: 21, url: "https://rust.dk/#event-8001" });
    expect(itemsOf("rust", { events: [row({ venue: "Planted Kirke", address: null })] }, DATE)[0]).toMatchObject({ venue: "Planted Kirke", address: null });
    expect(itemsOf("rust", { events: [row({ soldOut: true })] }, DATE)[0]!.extra).toMatchObject({ onSale: false });
    expect(itemsOf("rust", { events: [row({ cancelled: true })] }, DATE)[0]!.extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the front page and maps its rows", async () => {
    const event = (id: number, day: string, title: string) =>
      `<article class="event post-${id}"><p class="event-meta">20.12.2030 Koncert</p><h2 class="event-title">${title}</h2><div class="event-content" id="event-${id}"><meta itemprop="startDate" content="${day} 20:00"><meta itemprop="doorTime" content="19:00 "><meta itemprop="price" content="95"><div class="event-description"><p>Planted.</p></div></div></article>`;
    const fake = answer(`<div id="events" class="events">${event(1, "20301220", "Planted &#8211; UDSOLGT")}${event(2, "20301221", "Other")}</div>`);
    const r = await fetchDay("rust", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://rust.dk/"]);
    expect(r.items).toMatchObject([{ id: "rust:1", title: "Planted", time: "20:00", priceMin: 95, extra: { onSale: false } }]);
  });
});
