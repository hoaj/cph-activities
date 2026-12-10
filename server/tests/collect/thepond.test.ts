/** The Pond: queer community events from the café's own events page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-06";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-thepond-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "test-club-dec-6th", title: "Planted Book Club", date: DATE, time: "17:00", endDate: DATE, endTime: "19:00", venue: "The Pond",
  address: "Poppelgade 6, 2200 København N", area: "cph", priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null, soldOut: null,
  cancelled: false, url: "https://www.thepondcph.com/upcoming-events/test-club-dec-6th", ticketUrl: null, description: "Just read the planted book and show up.", ...over,
});

describe("thepond", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("thepond");
  });

  test("an event with its start, end, place, text and page; an unstated price stays unknown", () => {
    expect(N.thepond({ events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "thepond:test-club-dec-6th", source: "thepond", kind: "event", title: "Planted Book Club", date: DATE, time: "17:00", endTime: "19:00",
        venue: "The Pond", address: "Poppelgade 6, 2200 København N", area: "cph", priceText: null, priceMin: null, priceMax: null, free: null,
        indoor: true, url: "https://www.thepondcph.com/upcoming-events/test-club-dec-6th",
        extra: { description: "Just read the planted book and show up.", onSale: null },
      }),
    ]);
  });

  test("a stated free entry, sold out and cancelled say so", () => {
    expect(N.thepond({ events: [row({ free: true, priceMinDKK: 0, priceMaxDKK: 0, priceText: "Free entry" })] }, DATE)[0]).toMatchObject({ free: true, priceMin: 0, priceMax: 0, priceText: "Free entry" });
    expect(N.thepond({ events: [row({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(N.thepond({ events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(N.thepond({ events: [row()] }, DATE)[0]!.extra.cancelled).toBeUndefined();
  });

  test("only the asked day", () => {
    expect(N.thepond({ events: [row()] }, "2030-12-07")).toEqual([]);
  });

  test("the day is asked for what is cancelled too", async () => {
    const source = await Bun.file(new URL("../../src/collect/fetch-day.ts", import.meta.url)).text();
    expect(source.split("\n").find((l) => /N\.thepond/.test(l))).toContain("--include-cancelled");
  });

  test("fetchDay runs the real command on The Pond's events page and maps its rows", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const card = (slug: string, title: string, stamps: string) =>
        `<article class="eventlist-event eventlist-event--upcoming"><h1 class="eventlist-title"><a href="/upcoming-events/${slug}" class="eventlist-title-link">${title}</a></h1><ul class="eventlist-meta"><li class="eventlist-meta-export"><a href="http://www.google.com/calendar/event?action=TEMPLATE&text=x&dates=${stamps}" class="eventlist-meta-export-google">Google Calendar</a></li></ul><div class="eventlist-excerpt"><p>Planted text.</p></div></article>`;
      const body = `<!doctype html><html><body><div class="sqs-events-collection-list"><div class="eventlist eventlist--upcoming">${card("book-club", "Planted Book Club", "20301206T160000Z/20301206T180000Z")}${card("poetry", "Planted Poetry Night", "20301207T160000Z/20301207T180000Z")}</div></div></body></html>`;
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("thepond", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    const u = new URL(urls[0]!);
    expect(u.pathname).toBe("/upcoming-events");
    expect(u.search).toBe("");
    expect(r.items).toMatchObject([{ id: "thepond:book-club", source: "thepond", title: "Planted Book Club", time: "17:00", endTime: "19:00", venue: "The Pond", extra: { description: "Planted text." } }]);
  });
});
