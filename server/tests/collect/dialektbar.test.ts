/** dialekt Beer Bar on Vesterbro, from the events table on its own events page, dialektbar.dk/events/. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-17";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-dialektbar-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const urls: string[] = [];
const answer = (body: string) =>
  (async (input: RequestInfo | URL) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return new Response(`<!doctype html><html><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
  }) as unknown as typeof fetch;
const row = (over: Record<string, unknown> = {}) => ({
  id: `8001-${DATE}-1930`, title: "Planted Quiz League 1", date: DATE, time: "19:30", endTime: null, venue: "Dialekt Beer Bar", address: "Viktoriagade 1, 1655 København V", area: "kbh",
  priceDKK: 0, free: true, priceText: "Det koster gratis at deltage!", soldOut: null, cancelled: false, url: "https://dialektbar.dk/events/#event-row-8001", ticketUrl: null,
  description: "Planted regler\nDet koster gratis at deltage!", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("dialektbar", { events: [row(over)] }, DATE)[0]!;

describe("dialektbar", () => {
  test("is a source", () => expect(SOURCES).toContain("dialektbar"));

  test("a free quiz, indoors at the bar; only the asked day", () => {
    expect(itemsOf("dialektbar", { events: [row(), row({ date: "2030-12-18" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `dialektbar:8001-${DATE}-1930`, source: "dialektbar", kind: "event", title: "Planted Quiz League 1", date: DATE, time: "19:30", endTime: null, venue: "Dialekt Beer Bar",
        address: "Viktoriagade 1, 1655 København V", priceText: "Det koster gratis at deltage!", priceMin: 0, priceMax: 0, free: true, audience: [], categories: ["Quiz"], indoor: true,
        url: "https://dialektbar.dk/events/#event-row-8001", extra: { description: "Planted regler Det koster gratis at deltage!", onSale: null },
      }),
    ]);
  });

  test("a music bingo that is sold out, a brewer's visit, a cancelled one", () => {
    expect(one({ title: "Musikbingo", priceDKK: 50, free: false, priceText: "Pris: 50 kr.", soldOut: true })).toMatchObject({ categories: ["Bingo"], priceMin: 50, free: false, extra: { onSale: false } });
    expect(one({ title: "Mød bryggeren: Planted Bryg", priceDKK: null, free: null, priceText: null })).toMatchObject({ categories: ["Tap takeover"], priceMin: null, free: null });
    // what an evening is about does not make it a quiz
    expect(one({ title: "Juleøl", description: "Vinderen af sidste quiz kårer årets øl" })).toMatchObject({ categories: [] });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps its rows", async () => {
    const event = (id: number, start: string, title: string) =>
      `<tr id="event-row-${id}"><td><div class="date-month"><span class="date">17</span><br><span class="month">dec</span></div></td><td><span class="name"><a href="https://untappd.com/venue/1/event/${id}">${title}</a></span><br><span class="time"><time datetime="${start}">19:30</time></span></td><td class="description">Planted &amp; regler <br>Det koster gratis at deltage!</td></tr>`;
    const fake = answer(
      `<div class="ut-menu dum-menu dum-events"><div class="tab-content events-tab"><table class="events-table"><tbody>${event(1, "2030-12-17T19:30:00+01:00", "Planted Quiz &#8211; UDSOLGT")}${event(2, "2030-12-18T19:30:00+01:00", "Other")}</tbody></table></div></div>`,
    );
    const r = await fetchDay("dialektbar", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://dialektbar.dk/events/"]);
    expect(r.items).toMatchObject([
      { id: `dialektbar:1-${DATE}-1930`, title: "Planted Quiz", time: "19:30", free: true, priceMin: 0, categories: ["Quiz"], extra: { description: "Planted & regler Det koster gratis at deltage!", onSale: false } },
    ]);
  });
});
