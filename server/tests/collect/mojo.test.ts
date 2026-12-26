/** Mojo Blues Bar, from its own calendar on mojo.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
// the calendar has no year, so what is planted is dated from today
const DATE = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const stateRoot = mkdtempSync(join(tmpdir(), "collect-mojo-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const urls: string[] = [];
const answer = (body: string) =>
  (async (input: RequestInfo | URL) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return new Response(`<!doctype html><html><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
  }) as unknown as typeof fetch;
const row = (over: Record<string, unknown> = {}) => ({
  id: `planted-band-3-${DATE}`, title: "Planted Band", date: DATE, time: "21:00", venue: "Mojo Blues Bar", address: "Løngangstræde 21C, 1468 København K", area: "kbh",
  priceDKK: 130, free: false, priceText: "130,-", soldOut: null, cancelled: false, url: "https://mojo.dk/comming-events/planted-band-3", ticketUrl: "https://tikkio.example/1",
  description: "A planted line.", ...over,
});

describe("mojo", () => {
  test("is a source", () => expect(SOURCES).toContain("mojo"));

  test("a concert, linked to its page, which says when it is sold out; only the asked day", () => {
    expect(itemsOf("mojo", { events: [row(), row({ date: "2030-01-01" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `mojo:planted-band-3-${DATE}`, source: "mojo", kind: "event", title: "Planted Band", date: DATE, time: "21:00", venue: "Mojo Blues Bar",
        address: "Løngangstræde 21C, 1468 København K", priceText: "130,-", priceMin: 130, priceMax: 130, free: false, categories: ["Koncert"], indoor: true,
        url: "https://mojo.dk/comming-events/planted-band-3", extra: { description: "A planted line.", onSale: null },
      }),
    ]);
  });

  test("sold out and cancelled", () => {
    expect(itemsOf("mojo", { events: [row({ soldOut: true })] }, DATE)[0]!.extra).toMatchObject({ onSale: false });
    expect(itemsOf("mojo", { events: [row({ cancelled: true })] }, DATE)[0]!.extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar and maps its rows", async () => {
    const part = (o: Intl.DateTimeFormatOptions) => new Date(`${DATE}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" }).slice(0, 3);
    const fake = answer(`<div class="ebm-upcoming-events"><div class="row up-event-item"><div class="ebm-event-daytxt">${part({ weekday: "short" })}</div><div class="ebm-event-day">${Number(DATE.slice(8))}</div><div class="ebm-event-month">${part({ month: "short" })}</div><div class="ebm-event-time">21:00</div>
      <a class="url ebm-event-link" href="/comming-events/planted-1">PLANTED JAM</a><span class="ebm-event-short-description"></span><span class="ebm-event-price">Free entry</span></div></div>`);
    const r = await fetchDay("mojo", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://mojo.dk/calendar"]);
    expect(r.items).toMatchObject([{ id: `mojo:planted-1-${DATE}`, title: "PLANTED JAM", time: "21:00", free: true, priceMin: 0 }]);
  });
});
