/** Rört: events from the sauna and studio's own "What's on" page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2026-12-12";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-rort-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "17", title: "Planted Shake", date: DATE, time: "14:00", endDate: DATE, endTime: "16:00", venue: "Rört", address: "Thoravej 35, 2400 København NV",
  area: "cph", category: "Community", summary: "Sat 12 Dec · 14:00–16:00 · with Planted Host", priceDKK: 250, priceText: "Members incl. / 250 DKK", free: false,
  soldOut: false, cancelled: false, url: "https://rort.dk/events/#rwo-e-17", ticketUrl: "https://booking.example.test/17", description: "A planted dance.", ...over,
});

describe("rort", () => {
  test("is a source, asked for what is cancelled too", async () => {
    expect(SOURCES).toContain("rort");
    const source = await Bun.file(new URL("../../src/collect/fetch-day.ts", import.meta.url)).text();
    expect(source.split("\n").find((l) => /N\.rort/.test(l))).toContain("--include-cancelled");
  });

  test("an event with its start, end, price, category and place on the page", () => {
    const [it] = N.rort({ events: [row()] }, DATE);
    expect(it).toMatchObject({
      id: "rort:17", source: "rort", kind: "event", title: "Planted Shake", date: DATE, time: "14:00", endTime: "16:00", venue: "Rört",
      address: "Thoravej 35, 2400 København NV", priceText: "Members incl. / 250 DKK", priceMin: 250, priceMax: 250, free: false, audience: [],
      categories: ["Community"], indoor: null, url: "https://rort.dk/events/#rwo-e-17", extra: { description: "A planted dance.", onSale: null },
    });
  });

  test("sold out is not on sale; cancelled says so; free is 0 kr.; no price is unknown", () => {
    expect(N.rort({ events: [row({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(N.rort({ events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(N.rort({ events: [row()] }, DATE)[0]!.extra.cancelled).toBeUndefined();
    expect(N.rort({ events: [row({ free: true, priceDKK: null, priceText: "Free" })] }, DATE)[0]).toMatchObject({ free: true, priceMin: 0, priceMax: 0 });
    expect(N.rort({ events: [row({ free: null, priceDKK: null, priceText: "Sign up" })] }, DATE)[0]).toMatchObject({ free: null, priceMin: null, priceMax: null });
  });

  test("a family class is for children", () => {
    expect(N.rort({ events: [row({ category: "Family" })] }, DATE)[0]!.audience).toEqual(["børn", "familie"]);
  });

  test("a retreat held away from Rört is left out", () => {
    expect(N.rort({ events: [row({ category: "Retreat & Festival" })] }, DATE)).toEqual([]);
  });

  test("an event that ends on another day has no end time", () => {
    expect(N.rort({ events: [row({ endDate: "2026-12-13", endTime: "17:00" })] }, DATE)[0]!.endTime).toBeNull();
  });

  test("only the asked day", () => {
    expect(N.rort({ events: [row()] }, "2026-12-13")).toEqual([]);
  });

  test("fetchDay runs the real command on Rört's page and maps its rows", async () => {
    const urls: string[] = [];
    const ld = {
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "Event", name: "Planted Shake", startDate: `${DATE}T14:00:00+01:00`, endDate: `${DATE}T16:00:00+01:00`, eventStatus: "https://schema.org/EventScheduled", description: "Planted." },
        { "@type": "Event", name: "Planted Retreat", startDate: `${DATE}T13:00:00+01:00`, endDate: "2026-12-15", offers: [{ price: 4000, url: "https://booking.example.test/5", availability: "https://schema.org/InStock" }] },
      ],
    };
    const card = (ev: string, title: string, tag: string) =>
      `<article class="rwo-row" id="rwo-e-${ev}" data-ev="${ev}"><div class="rwo-day"><span class="rwo-d">12</span></div><div class="rwo-main"><p class="rwo-tags"><span class="rwo-tag">${tag}</span></p><h3 class="rwo-title">${title}</h3><p class="rwo-meta">Sat 12 Dec</p></div><div class="rwo-buy"><p class="rwo-price">Members incl. / 250 DKK</p><div class="rwo-books"><a class="rwo-book" href="https://booking.example.test/${ev}">Book</a></div></div></article>`;
    const page = `<!doctype html><html><body><div id="rort-whats-on">${card("17", "Planted Shake", "Community")}${card("5", "Planted Retreat", "Retreat &amp; Festival")}<script type="application/ld+json">${JSON.stringify(ld)}</script></div></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("rort", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(new URL(urls[0]!).pathname).toBe("/events/");
    expect(r.items).toMatchObject([{ id: "rort:17", source: "rort", title: "Planted Shake", time: "14:00", venue: "Rört", priceMin: 250 }]);
  });
});
