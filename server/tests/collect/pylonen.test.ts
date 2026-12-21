/** Pylonen: the cultural free zone under Langebro, from its own events page and each event's page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-06";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-pylonen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: `planted-night:${DATE}`, title: "Planted Night", date: DATE, time: "21:00", endDate: "2030-12-07", endTime: "04:00", venue: "Pylonen",
  address: "Christians Brygge 31, 1219 København K", area: "cph", organiser: "Planted Crew", price: "DKK 110", priceMinDKK: 110, priceMaxDKK: 110, free: false,
  soldOut: null, cancelled: false, url: "https://pylonen.horse/events/planted-night/", ticketUrl: "https://tickets.example.test/planted", description: "A planted party.", detailsRead: true, ...over,
});

describe("pylonen", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("pylonen");
  });

  test("an event with its start, end, place, entrance, text and page; no category of its own", () => {
    expect(itemsOf("pylonen", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `pylonen:planted-night:${DATE}`, source: "pylonen", kind: "event", title: "Planted Night", date: DATE, time: "21:00", endTime: "04:00",
        venue: "Pylonen", address: "Christians Brygge 31, 1219 København K", area: "cph", priceText: "DKK 110", priceMin: 110, priceMax: 110, free: false,
        categories: [], indoor: null, url: "https://pylonen.horse/events/planted-night/",
        extra: { description: "A planted party.", onSale: null },
      }),
    ]);
  });

  test("cancelled says so; only the asked day", () => {
    expect(itemsOf("pylonen", { events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("pylonen", { events: [row()] }, "2030-12-07")).toEqual([]);
  });

  test("fetchDay runs the real command on the events page and the day's event page, and maps its rows", async () => {
    const urls: string[] = [];
    const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    const item = (slug: string, start: string, title: string) => `<li><a href="https://pylonen.horse/events/${slug}/"><time datetime="${start}">x</time><strong>${title}</strong></a></li>`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      if (new URL(url).pathname === "/events/")
        return html(`<!doctype html><html><body><main><ol class="pylonen-programme-list">${item("planted-night", "2030-12-06T21:00:00", "Planted Night")}${item("other", "2030-12-07T15:00:00", "Other")}</ol><ol class="pylonen-programme-list"></ol></main></body></html>`);
      return html(
        `<!doctype html><html><body><main><article class="pylonen-section pylonen-event"><h1 id="pylonen-event-title">Planted Night</h1><dl class="pylonen-event-details">` +
          `<div><dt>Time</dt><dd><time datetime="21:00">21:00</time> – <time datetime="04:00">04:00</time></dd></div><div><dt>Entrance</dt><dd>DKK 110</dd></div></dl>` +
          `<div class="pylonen-event-description"><p>A planted party.</p></div></article></main></body></html>`,
      );
    }) as unknown as typeof fetch;
    const r = await fetchDay("pylonen", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/events/", "/events/planted-night/"]);
    expect(r.items).toMatchObject([
      { id: `pylonen:planted-night:${DATE}`, source: "pylonen", title: "Planted Night", time: "21:00", endTime: "04:00", venue: "Pylonen", priceMin: 110, extra: { description: "A planted party." } },
    ]);
  });
});
