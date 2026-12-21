/** Vartov, Grundtvigsk Forum's house, from its own calendar on grundtvigskforum.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
// The site names no year, so the planted days follow today.
const iso = (days: number) => new Date(Date.now() + days * 24 * 3600_000).toISOString().slice(0, 10);
const [DATE, NEXT] = [iso(100), iso(101)] as [string, string];
const stateRoot = mkdtempSync(join(tmpdir(), "collect-vartov-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-foredrag", title: "Planted om frihed", date: DATE, time: "17:00", endTime: "19:00", venue: "Store Sal – Vartov", address: "Farvergade 27, opgang H, 1. sal, 1463 København K", area: "cph",
  priceDKK: 60, free: false, priceText: "ENTRÉ: 60 kr. / 40 kr. for studerende", soldOut: null, cancelled: false, url: "https://grundtvigskforum.dk/kalender/planted-foredrag",
  ticketUrl: "https://grundtvigskforum.dk/shop/events/planted", description: "Et foredrag om frihed.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("vartov", { events: [row(over)] }, DATE)[0]!;

describe("vartov", () => {
  test("is a source", () => expect(SOURCES).toContain("vartov"));

  test("a talk, with its price and its own page; only the asked day", () => {
    expect(itemsOf("vartov", { events: [row(), row({ date: NEXT })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "vartov:planted-foredrag", source: "vartov", kind: "event", title: "Planted om frihed", date: DATE, time: "17:00", endTime: "19:00", venue: "Store Sal – Vartov",
        address: "Farvergade 27, opgang H, 1. sal, 1463 København K", priceText: "ENTRÉ: 60 kr. / 40 kr. for studerende", priceMin: 60, priceMax: 60, free: false, audience: [], categories: ["Foredrag"], indoor: true,
        url: "https://grundtvigskforum.dk/kalender/planted-foredrag", extra: { description: "Et foredrag om frihed.", onSale: null },
      }),
    ]);
  });

  test("singing, folk dance, a salon, a concert, an open-air day, one sold out, a cancelled one", () => {
    expect(one({ title: "Fyraftenssang: Planted", description: "Et kort oplæg og fællessang" })).toMatchObject({ categories: ["Fællessang"] });
    expect(one({ title: "Plantede hits", description: "Vi synger fællessang fra Højskolesangbogen" })).toMatchObject({ categories: ["Fællessang"] });
    expect(one({ title: "Folkedans – Planted", description: null, priceDKK: 0, free: true })).toMatchObject({ categories: ["Folkedans"], free: true, priceMin: 0 });
    expect(one({ title: "Årets samtalesalon" })).toMatchObject({ categories: ["Debat"] });
    expect(one({ title: "Koncert med Planted: Sange" })).toMatchObject({ categories: ["Koncert"] });
    expect(one({ title: "Planted dag", description: "Fællessang under åben himmel" })).toMatchObject({ categories: ["Fællessang"], indoor: null });
    expect(one({ title: "Planted", description: null })).toMatchObject({ categories: [] });
    // free for some only
    expect(one({ priceDKK: 40, free: null })).toMatchObject({ priceMin: 40, free: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and the day's event page, and maps its row", async () => {
    const urls: string[] = [];
    const day = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
    const item = (slug: string, d: string) => `<li><article class="item item--vartov"><a href="https://grundtvigskforum.dk/kalender/${slug}" class="item__media"><div class="item__media__date">${day(d)}</div></a>
      <a href="https://grundtvigskforum.dk/kalender/${slug}" class="item__content"><h4 class="item__title">Planted</h4></a></article></li>`;
    const calendar = `<!doctype html><html><body><section class="list" data-component="list"><ul class="list__items">${item("planted-sang", DATE)}${item("later", NEXT)}</ul></section></body></html>`;
    const page = `<!doctype html><html><body><section class="event-top"><h1 class="event-top__heading">Planted &amp; sang</h1><dl class="event-top__details"><dt>Dato</dt><dd>${day(DATE)}</dd><dt>Tid</dt><dd>17:00 – 18:30</dd>
      <dt>Sted</dt><dd>Store Sal – Vartov<br />Farvergade 27H 1. sal, 1463 København K</dd></dl></section>
      <section class="event-content"><div class="block block--text"><div class="text__content"><p>Vi synger fællessang.</p><h4>FRI ENTRÉ</h4></div></div></section></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return new Response(url.endsWith("?type=vartov") ? calendar : page, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("vartov", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://grundtvigskforum.dk/kalender?type=vartov", "https://grundtvigskforum.dk/kalender/planted-sang"]);
    expect(r.items).toMatchObject([
      {
        id: "vartov:planted-sang", title: "Planted & sang", date: DATE, time: "17:00", endTime: "18:30", venue: "Store Sal – Vartov", address: "Farvergade 27, opgang H, 1. sal, 1463 København K",
        free: true, priceMin: 0, categories: ["Fællessang"], extra: { description: "Vi synger fællessang. FRI ENTRÉ" },
      },
    ]);
  });
});
