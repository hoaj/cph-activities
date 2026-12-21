/** Citizen: the cocktail bar on Valkendorfsgade, from its upcoming-events page on citizencph.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf, SOURCE_DEFS } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-citizen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const BOOK = `https://citizencph.dk/upcoming-events/book?experienceId=exp1&eventId=ev1&from=${DATE}`;
const row = (over: Record<string, unknown> = {}) => ({
  id: "ev1", title: "Cocktails & Comedy - Dansk", date: DATE, time: "18:00", venue: "Citizen", address: "Valkendorfsgade 22, 1151 København K", area: "cph",
  priceDKK: 75, priceText: "Fra 75 kr.", soldOut: false, cancelled: false, description: null,
  url: "https://citizencph.dk/experience/exp1", ticketUrl: BOOK, ...over,
});

describe("citizen", () => {
  test("is a source, read with plain fetch", () => {
    expect(SOURCES).toContain("citizen");
    expect(SOURCE_DEFS.citizen.fromChrome).toBeUndefined();
  });

  test("a comedy night at Citizen, from 75 kr., comedy, indoors", () => {
    expect(itemsOf("citizen", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "citizen:ev1", source: "citizen", kind: "event", title: "Cocktails & Comedy - Dansk", date: DATE, time: "18:00",
        venue: "Citizen", address: "Valkendorfsgade 22, 1151 København K", area: "cph", priceText: "Fra 75 kr.", priceMin: 75, priceMax: null, free: false,
        categories: ["Comedy"], indoor: true, url: "https://citizencph.dk/experience/exp1",
        extra: { onSale: null },
      }),
    ]);
  });

  test("a sold-out live podcast is a podcast not on sale; a party has no category; only the asked day", () => {
    const [podcast] = itemsOf("citizen", { events: [row({ title: "Live Podcast - Hr & Fru Fuhlendorff", soldOut: true })] }, DATE);
    expect(podcast).toMatchObject({ categories: ["Podcast"], extra: { onSale: false } });
    expect(itemsOf("citizen", { events: [row({ title: "NYTÅRSAFTEN x Citizen" })] }, DATE)[0]).toMatchObject({ categories: [] });
    expect(itemsOf("citizen", { events: [row()] }, "2030-12-19")).toEqual([]);
  });

  test("fetchDay runs the real command on the upcoming-events page and maps its rows", async () => {
    const urls: string[] = [];
    const card = (id: string, date: string, title: string) =>
      `<li><article><a href="/experience/exp1"><span>Se ${title}</span></a><div><div><h3>${title}</h3><div><span>ons. den 18. december 2030 · 18.00 – 21.00</span></div></div>` +
      `<div><span><span>København</span></span><p>Fra <span><span>75 kr.</span></span></p></div>` +
      `<div><a aria-disabled="false" href="/upcoming-events/book?experienceId=exp1&amp;eventId=${id}&amp;from=${date}"><span>Book</span></a></div></div></article></li>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!doctype html><html><body><ol>${card("ev1", DATE, "Cocktails &amp; Comedy - Dansk")}${card("ev2", "2030-12-19", "Other")}</ol></body></html>`, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }) as unknown as typeof fetch;
    const r = await fetchDay("citizen", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/upcoming-events"]);
    expect(r.items).toMatchObject([{ id: "citizen:ev1", source: "citizen", title: "Cocktails & Comedy - Dansk", time: "18:00", venue: "Citizen", priceMin: 75, categories: ["Comedy"] }]);
  });
});
