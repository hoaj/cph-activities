/** Knock Knock Comedy Club on Strøget, from the programme on its own front page, knockknockcomedyclub.com. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-knockknock-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const URL = "https://www.knockknockcomedyclub.com/events/planted-mic-stand-up-comedy-show-20-12-30";
const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-0001", title: "Planted Mic", date: DATE, time: "19:30", endTime: "21:00", venue: "Knock Knock Comedy Club", address: "Vimmelskaftet 41, 1161 København", area: "cph",
  priceDKK: 35.88, free: false, priceText: "35,88 kr. inkl. gebyr", soldOut: null, cancelled: false, url: URL, ticketUrl: URL,
  description: "En aften med planted comedians.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("knockknock", { events: [row(over)] }, DATE)[0]!;

describe("knockknock", () => {
  test("is a source", () => expect(SOURCES).toContain("knockknock"));

  test("a stand-up show, its price with the fee; only the asked day", () => {
    expect(itemsOf("knockknock", { events: [row(), row({ id: "planted-0002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "knockknock:planted-0001", source: "knockknock", kind: "event", title: "Planted Mic", date: DATE, time: "19:30", endTime: "21:00", venue: "Knock Knock Comedy Club",
        address: "Vimmelskaftet 41, 1161 København", priceText: "35,88 kr. inkl. gebyr", priceMin: 35.88, priceMax: 35.88, free: false, audience: [], categories: ["Comedy"], indoor: true,
        url: URL, extra: { description: "En aften med planted comedians.", onSale: null },
      }),
    ]);
  });

  test("two prices from the text, a free sign-up, a late show past midnight, sold out, cancelled", () => {
    expect(one({ priceDKK: null, priceText: "35,88–87,13 kr. inkl. gebyr" })).toMatchObject({ priceMin: 35.88, priceMax: 87.13, free: false });
    expect(one({ priceDKK: null, free: null, priceText: "Gratis med tilmelding" })).toMatchObject({ priceMin: null, priceMax: null, free: null });
    expect(one({ time: "22:30", endTime: "00:05" })).toMatchObject({ time: "22:30", endTime: "00:05" });
    expect(one({ soldOut: true, ticketUrl: null })).toMatchObject({ url: URL, extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the front page and maps its rows", async () => {
    const urls: string[] = [];
    const show = (id: string, start: string, end: string, soldOut = false) => ({
      id, title: "Planted Mic", description: "En aften med planted comedians.", slug: `planted-mic-${id}`, status: 0,
      location: { name: "Knock Knock Comedy Club", address: "Vimmelskaftet 41, 1161 København, Danmark", fullAddress: { city: "København", postalCode: "1161", streetAddress: { number: "41", name: "Vimmelskaftet" } } },
      scheduling: { config: { scheduleTbd: false, startDate: start, endDate: end, timeZoneId: "Europe/Copenhagen" } },
      registration: { type: 2, status: soldOut ? 1 : 5, ticketing: { lowestTicketPrice: { amount: "35.88" }, highestTicketPrice: { amount: "35.88" }, soldOut } },
    });
    const warmup = {
      appsWarmupData: {
        "140603ad-af8d-84a5-2c80-a0f60cb47351": {
          "widgetcomp-0": {
            events: {
              events: [
                show("a", "2030-12-20T18:30:00.000Z", "2030-12-20T20:00:00.000Z"),
                show("b", "2030-12-20T21:30:00.000Z", "2030-12-20T23:05:00.000Z", true),
                show("c", "2030-12-21T18:30:00.000Z", "2030-12-21T20:00:00.000Z"),
              ],
              hasMore: true,
            },
          },
        },
      },
    };
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!DOCTYPE html><html><body><script type="application/json" id="wix-warmup-data">${JSON.stringify(warmup)}</script></body></html>`, {
        headers: { "content-type": "text/html; charset=UTF-8" },
      });
    }) as unknown as typeof fetch;
    const r = await fetchDay("knockknock", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.knockknockcomedyclub.com/"]);
    expect(r.items).toMatchObject([
      { id: "knockknock:a", title: "Planted Mic", time: "19:30", endTime: "21:00", priceMin: 35.88, url: "https://www.knockknockcomedyclub.com/events/planted-mic-a", extra: { onSale: null } },
      { id: "knockknock:b", time: "22:30", endTime: "00:05", url: "https://www.knockknockcomedyclub.com/events/planted-mic-b", extra: { onSale: false } },
    ]);
  });
});
