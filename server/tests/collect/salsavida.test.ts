/** Salsa and bachata socials in Copenhagen and Frederiksberg, from Salsa Vida's guide on salsavida.com. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-salsavida-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `24093-${DATE}-1830`, title: "Planted Salsa Sundays", date: DATE, time: "18:30", endTime: "23:00", venue: "Planted Hall", address: "Plantevej 75A, 2000 Frederiksberg",
  point: { lat: 55.68, lng: 12.52 }, area: "kbh", dances: ["Salsa"], format: "Class & Social", priceDKK: 80, free: false, priceText: "80 DKK", soldOut: null, cancelled: false,
  url: "https://www.salsavida.com/event/denmark/copenhagen/planted-sundays/", ticketUrl: "https://planted.example/sundays/", organiser: "Planted Club", organiserUrl: "https://planted.example/",
  description: "Planted hosts a social every Sunday.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("salsavida", { events: [row(over)] }, DATE)[0]!;

describe("salsavida", () => {
  test("a weekly social listed on Christmas Eve, Christmas Day, New Year's Eve or New Year's Day is left out", () => {
    for (const d of ["2030-12-24", "2030-12-25", "2030-12-31", "2031-01-01"]) expect(itemsOf("salsavida", { events: [row({ date: d })] }, d)).toEqual([]);
    expect(itemsOf("salsavida", { events: [row({ date: "2030-12-26" })] }, "2030-12-26")).toHaveLength(1);
  });

  test("is a source", () => expect(SOURCES).toContain("salsavida"));

  test("a social with its dances, its place and the organiser's page; only the asked day", () => {
    expect(itemsOf("salsavida", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `salsavida:24093-${DATE}-1830`, source: "salsavida", kind: "event", title: "Planted Salsa Sundays", date: DATE, time: "18:30", endTime: "23:00", venue: "Planted Hall",
        address: "Plantevej 75A, 2000 Frederiksberg", point: { lat: 55.68, lng: 12.52 }, priceText: "80 DKK", priceMin: 80, priceMax: 80, free: false, audience: [],
        categories: ["Salsa", "Class & Social"], indoor: true, url: "https://www.salsavida.com/event/denmark/copenhagen/planted-sundays/",
        extra: { description: "Planted hosts a social every Sunday.", home: "https://planted.example/", onSale: null },
      }),
    ]);
  });

  test("a free one, both dances, one outdoors, one for kids, a sold-out one, a cancelled one", () => {
    expect(one({ priceDKK: 0, free: true, priceText: "Free" })).toMatchObject({ priceMin: 0, priceMax: 0, free: true, priceText: "Free" });
    expect(one({ priceDKK: null, free: null, priceText: null })).toMatchObject({ priceMin: null, priceMax: null, free: null });
    expect(one({ dances: ["Salsa", "Bachata"], format: null })).toMatchObject({ categories: ["Salsa", "Bachata"] });
    expect(one({ description: "An open-air social on the harbour" })).toMatchObject({ indoor: null });
    expect(one({ title: "Salsa Kids Party" })).toMatchObject({ audience: ["børn"] });
    expect(one({ point: null, organiserUrl: null })).toMatchObject({ point: null, extra: { home: null } });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the guide and maps its rows", async () => {
    const urls: string[] = [];
    const card = (id: string, start: string, title: string) =>
      `<article class="event-card" data-sv-source-event-id="${id}" data-sv-card-families-socials="salsa,bachata"><a itemprop="url" href="https://www.salsavida.com/event/denmark/copenhagen/planted-${id}/">` +
      `<h4 class="event-title" itemprop="name">${title}</h4><span class="sv-lesson-style">Salsa</span><span class="sv-card-time-value">7:00 PM - 1:00 AM</span>` +
      `<span class="sv-guide-card-format">Class &amp; Social</span><meta itemprop="startDate" content="${start}">` +
      `<div itemprop="offers"><meta itemprop="url" content="https://planted.example/"><meta itemprop="price" content="60.00"><meta itemprop="priceCurrency" content="DKK"><meta itemprop="availability" content="https://schema.org/InStock"></div>` +
      `<meta itemprop="description" content="A &amp; B"><meta itemprop="eventStatus" content="https://schema.org/EventScheduled">` +
      `<span itemprop="location"><meta itemprop="name" content="Planted Pub"><span itemprop="address"><meta itemprop="streetAddress" content="Plantegade 2D, 1620 Copenhagen V, Denmark"></span>` +
      `<span itemprop="geo"><meta itemprop="latitude" content="55.67"><meta itemprop="longitude" content="12.56"></span></span>` +
      `<span itemprop="organizer"><meta itemprop="name" content="Planted Club"><meta itemprop="url" content="https://planted.example/"></span></a></article>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(
        `<!doctype html><html><body><input id="sv-jump-date-input" type="date" value="${DATE}"><div id="sv-list-wrapper">` +
          `${card("1", `${DATE}T19:00:00+01:00`, "Planted Havana Nights")}${card("2", "2030-12-21T19:00:00+01:00", "Other")}</div>` +
          `<script>(function(){ const dayWindow = 14; })();</script></body></html>`,
        { headers: { "content-type": "text/html; charset=UTF-8" } },
      );
    }) as unknown as typeof fetch;
    const r = await fetchDay("salsavida", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.salsavida.com/guides/denmark/copenhagen/"]);
    expect(r.items).toMatchObject([
      {
        id: `salsavida:1-${DATE}-1900`, title: "Planted Havana Nights", time: "19:00", endTime: "01:00", venue: "Planted Pub", address: "Plantegade 2D, 1620 Copenhagen V",
        point: { lat: 55.67, lng: 12.56 }, priceMin: 60, categories: ["Salsa", "Bachata", "Class & Social"], extra: { description: "A & B", home: "https://planted.example/" },
      },
    ]);
  });
});
