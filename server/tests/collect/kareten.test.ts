/** Restaurant Kareten and its cellar bar Kellervenner on Amager, from the restaurant's own calendar on kareten.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kareten-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "7001", title: "Planted Comedy", category: "Stand-Up", date: DATE, time: "20:00", endTime: null, venue: "Kellervenner (Restaurant Kareten)", address: "Hollænderdybet 1, 2300 København S",
  area: "cph", priceDKK: 125, free: false, priceText: "Det koster 125 kr. at deltage.", soldOut: null, cancelled: false, url: "https://kareten.dk/tickets/planted-comedy/",
  ticketUrl: "https://shop.kareten.dk/tickets-details/1", description: "Stand up i Kellervenner", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("kareten", { events: [row(over)] }, DATE)[0]!;

describe("kareten", () => {
  test("is a source", () => expect(SOURCES).toContain("kareten"));

  test("a stand-up night in the cellar bar, linked to its page; only the asked day", () => {
    expect(itemsOf("kareten", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "kareten:7001", source: "kareten", kind: "event", title: "Planted Comedy", date: DATE, time: "20:00", endTime: null, venue: "Kellervenner (Restaurant Kareten)",
        address: "Hollænderdybet 1, 2300 København S", priceText: "Det koster 125 kr. at deltage.", priceMin: 125, priceMax: 125, free: false, audience: [], categories: ["Stand-Up"],
        indoor: true, url: "https://kareten.dk/tickets/planted-comedy/", extra: { description: "Stand up i Kellervenner", onSale: null },
      }),
    ]);
  });

  test("a bingo night for adults, a dinner of no category, a sold-out one, a cancelled one", () => {
    expect(one({ title: "Dildo-Bingo", category: "Banko", endTime: "22:00" })).toMatchObject({ categories: ["Banko"], audience: ["voksne"], endTime: "22:00" });
    expect(one({ title: "Burns Night", category: "Andet", priceDKK: null, free: null, priceText: null, venue: "Restaurant Kareten" })).toMatchObject({
      categories: [], venue: "Restaurant Kareten", priceMin: null, priceText: null, free: null,
    });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and the event's page, and maps its rows", async () => {
    const urls: string[] = [];
    const card = (post: number, day: string, slug: string) =>
      `<article class="elementor-post post-${post} type-tickets" data-category="Stand-Up"><h3 class="elementor-post__title"><a href="https://kareten.dk/tickets/${slug}/">${day} &#8211; Planted Comedy</a></h3>` +
      `<a class="elementor-post__read-more" href="https://shop.kareten.dk/tickets-details/${post}">KØB BILLETTER »</a></article>`;
    const calendar = `<section id="tikets-archive">${card(7001, "20.12.2030", "planted-comedy")}${card(7002, "21.12.2030", "planted-later")}</section>`;
    const event = `<div class="ticket_title">20.12.2030 &#8211; Planted Comedy</div><div class="ticket_date_wrap"><div class="category ticket_date_info">Stand-Up</div><div class="time ticket_date_info">20:00</div>` +
      `<div class="ticket ticket_date_info"><a href="https://shop.kareten.dk/tickets-details/7001">BILLET</a></div></div><div class="ticket_description"><p>Stand up i Kellervenner kl. 20-22</p><p>Det koster 125 kr. at deltage.</p></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return new Response(`<!doctype html><html><body>${url.includes("/tickets/") ? event : calendar}</body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("kareten", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://kareten.dk/da/kalender/", "https://kareten.dk/tickets/planted-comedy/"]);
    expect(r.items).toMatchObject([
      { id: "kareten:7001", title: "Planted Comedy", time: "20:00", endTime: "22:00", venue: "Kellervenner (Restaurant Kareten)", priceMin: 125, categories: ["Stand-Up"], extra: { description: "Stand up i Kellervenner kl. 20-22 Det koster 125 kr. at deltage." } },
    ]);
  });
});
