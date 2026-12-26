/** MigogKBH: single-day events from the magazine's calendar. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-10";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-migogkbh-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const event = (over: Record<string, unknown> = {}) => ({
  id: "planted-workshop", title: "Planted Workshop", date: DATE, time: "16:00", endTime: "18:00", venue: "Broens Skøjtebane", district: null,
  address: null, area: "kbh", categories: ["Events", "Børn"], priceDKK: 120, free: null, soldOut: null, cancelled: false,
  url: "https://migogkbh.dk/kalender/begivenhed/planted-workshop/", ticketUrl: "https://tickets.example.test/1", description: "A planted afternoon.", ...over,
});

describe("migogkbh", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("migogkbh");
  });

  test("an event with its house, start and end, the cheapest ticket, the site's categories and its page", () => {
    const [it] = itemsOf("migogkbh", { events: [event()] }, DATE);
    expect(it).toMatchObject({
      id: "migogkbh:planted-workshop", source: "migogkbh", kind: "event", title: "Planted Workshop", date: DATE, time: "16:00", endTime: "18:00",
      venue: "Broens Skøjtebane", address: null, priceText: "Fra 120 kr.", priceMin: 120, priceMax: null, free: null, audience: ["børn"],
      categories: ["Events", "Børn"], indoor: null, url: "https://migogkbh.dk/kalender/begivenhed/planted-workshop/",
      extra: { description: "A planted afternoon." },
    });
  });

  test("an event placed only in a district is left out: the map could not place it", () => {
    expect(itemsOf("migogkbh", { events: [event({ venue: null, district: "København S" })] }, DATE)).toEqual([]);
    expect(itemsOf("migogkbh", { events: [event({ venue: "  " })] }, DATE)).toEqual([]);
  });

  test("free is free; no price is unknown; cancelled says so", () => {
    expect(itemsOf("migogkbh", { events: [event({ priceDKK: 0, free: true })] }, DATE)[0]).toMatchObject({ priceText: "Gratis", priceMin: 0, priceMax: 0, free: true });
    expect(itemsOf("migogkbh", { events: [event({ priceDKK: null })] }, DATE)[0]).toMatchObject({ priceText: null, priceMin: null, free: null });
    expect(itemsOf("migogkbh", { events: [event({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
  });

  test("only the asked day", () => {
    expect(itemsOf("migogkbh", { events: [event()] }, "2030-12-11")).toEqual([]);
  });

  test("fetchDay runs the real command on the calendar, its details and its event pages, and maps its rows", async () => {
    const urls: string[] = [];
    const li = (slug: string, title: string, place: string) =>
      `<li><a href="https://migogkbh.dk/kalender/begivenhed/${slug}/"></a><div class="calendar-details"><time>10<br>dec</time>` +
      `<span><a href="https://migogkbh.dk/kalender/sted/x/" rel="category tag">${place}</a><br>Kl. 16:00</span></div>` +
      `<h3><span><a href="https://migogkbh.dk/kalender/kategori/x/" rel="category tag">Events</a></span><br><a href="https://migogkbh.dk/kalender/begivenhed/${slug}/">${title}</a></h3></li>`;
    const detail = (slug: string) => ({ slug, link: `https://migogkbh.dk/kalender/begivenhed/${slug}/`, title: { rendered: slug }, content: { rendered: "<p>Planted.</p>" } });
    const ld = { "@graph": [{ "@type": "Event", startDate: `${DATE} 16:00:00`, endDate: `${DATE} 18:00:00`, offers: { price: "0", url: null } }] };
    const page =
      `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><div class="single-event"><article>` +
      `<div class="title-bar">10. december 2030<br>Kl. 16:00 - 18:00</div><div class="buttons"><a>Billet <span class="dimming">(Gratis)</span></a></div></article></div></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      urls.push(u.pathname);
      if (u.pathname.startsWith("/kalender/begivenhed/")) return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
      const body =
        u.pathname === "/wp-json/mbm/v2/events"
          ? { success: true, data: { markup: li("planted-house", "Planted House", "Den Sorte Diamant") + li("planted-boat", "Planted Boat", "København S"), status: "end", total: 2 } }
          : u.searchParams.getAll("slug[]").map(detail);
      return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("migogkbh", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls).toEqual(["/wp-json/mbm/v2/events", "/wp-json/wp/v2/events", "/kalender/begivenhed/planted-house/", "/kalender/begivenhed/planted-boat/"]);
    expect(r.items).toMatchObject([{ id: "migogkbh:planted-house", source: "migogkbh", title: "Planted House", time: "16:00", venue: "Den Sorte Diamant", free: true }]);
  });

  test("fetchDay passes on the events it could not read (skipped.unreadable), to each date of a visit (#319)", async () => {
    const li = `<li><a href="https://migogkbh.dk/kalender/begivenhed/planted-house/"></a><div class="calendar-details"><time>10<br>dec</time><span>Kl. 16:00</span></div>` +
      `<h3><a href="https://migogkbh.dk/kalender/begivenhed/planted-house/">Planted House</a></h3></li>`;
    const fake = (async (input: RequestInfo | URL) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      if (u.pathname.startsWith("/kalender/begivenhed/")) return new Response("<html><body></body></html>", { headers: { "content-type": "text/html; charset=utf-8" } });
      const body = u.pathname === "/wp-json/mbm/v2/events" ? { success: true, data: { markup: li, status: "end", total: 1 } } : [{ slug: "planted-house", link: "https://migogkbh.dk/kalender/begivenhed/planted-house/", title: { rendered: "Planted House" }, content: { rendered: "<p>Planted.</p>" } }];
      return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const visit = { dates: [DATE, "2030-12-11"] };
    const first = await fetchDay("migogkbh", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] }, visit });
    const second = await fetchDay("migogkbh", "2030-12-11", { deps: { fetch: fake, stateRoot, retryDelays: [] }, visit });
    expect([first.errors, first.items, first.unreadable, second.calls, second.unreadable]).toEqual([[], [], 1, 0, 1]);
  });
});
