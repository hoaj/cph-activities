/** Luma: events in Copenhagen and Frederiksberg from Luma's Copenhagen page and three hosts' calendars on luma.com. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FROM_CHROME } from "../../src/collect/collector";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-24";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-luma-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "evt-planted1", title: "Planted Runners", date: DATE, time: "07:00", endTime: "08:00", venue: "Planted Bageri", address: "Vesterbrogade 196, 1800 Frederiksberg",
  point: { lat: 55.67, lng: 12.53 }, area: "cph", priceDKK: 0, free: true, priceText: "Gratis", soldOut: null, cancelled: false, categories: ["Fitness", "Running"],
  url: "https://luma.com/planted1", ticketUrl: "https://luma.com/planted1", description: "Vi løber 5 km", ...over,
});
const one = (over: Record<string, unknown>) => N.luma({ events: [row(over)] }, DATE)[0]!;

describe("luma", () => {
  test("is a source, read with plain fetch", () => {
    expect(SOURCES).toContain("luma");
    expect(FROM_CHROME).not.toContain("luma");
  });

  test("a free run, outdoors, at the place's own point; only the asked day", () => {
    expect(N.luma({ events: [row(), row({ id: "evt-planted2", date: "2030-12-31" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "luma:evt-planted1", source: "luma", kind: "event", title: "Planted Runners", date: DATE, time: "07:00", endTime: "08:00", venue: "Planted Bageri",
        address: "Vesterbrogade 196, 1800 Frederiksberg", point: { lat: 55.67, lng: 12.53 }, area: "cph", priceText: "Gratis", priceMin: 0, priceMax: 0, free: true,
        audience: [], categories: ["Løb", "Fitness"], indoor: false, url: "https://luma.com/planted1", extra: { description: "Vi løber 5 km", onSale: null },
      }),
    ]);
  });

  test("a quiz, a paid party with a range of tickets that is sold out, a meetup in Luma's own words, a cancelled one", () => {
    expect(one({ title: "XMAS QUIZ NIGHT by Planted", categories: ["Games"] })).toMatchObject({ categories: ["Quiz", "Games"], indoor: null });
    expect(one({ title: "Rooftop Party", priceDKK: 1499, free: false, priceText: "1.499-2.000 kr.", soldOut: true, categories: ["Food & Drink"] })).toMatchObject({
      priceMin: 1499, priceMax: null, free: false, categories: ["Food & Drink"], extra: { onSale: false },
    });
    expect(one({ title: "Planted Demo Night", priceDKK: 150, free: false, priceText: "150 kr.", categories: ["AI", "Tech"] })).toMatchObject({ priceMin: 150, priceMax: 150, categories: ["AI", "Tech"] });
    expect(one({ priceDKK: 50, free: false, priceText: "Fra 50 kr. (betal hvad du vil)" })).toMatchObject({ priceMin: 50, priceMax: null });
    expect(one({ priceText: "Gratis eller op til 300 kr." })).toMatchObject({ priceMin: 0, priceMax: null, free: true });
    expect(one({ title: "Nytårsløb", categories: [] })).toMatchObject({ categories: ["Løb"], indoor: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the lists and the event pages, and maps its rows", async () => {
    const urls: string[] = [];
    const entry = (id: string, start: string, full: string) => ({
      event: {
        api_id: id, name: "Planted Runners", start_at: start, end_at: null, url: id.slice(4), location_type: "offline",
        geo_address_info: { address: "Planted Bageri", full_address: full, country_code: "DK" }, coordinate: { latitude: 55.67, longitude: 12.53 },
      },
      ticket_info: { price: null, is_free: true, max_price: null, is_sold_out: false },
    });
    const fake = (async (input: RequestInfo | URL) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      urls.push(u.pathname);
      if (u.pathname === "/event/get") {
        return Response.json({
          event: { api_id: u.searchParams.get("event_api_id") }, description_mirror: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A & B" }] }] },
          categories: [{ name: "Running" }], sold_out: false, ticket_types: [{ membership_restriction: null, is_hidden: false, is_disabled: false }],
        });
      }
      if (u.pathname === "/discover/get-paginated-events") {
        return Response.json({
          entries: [
            entry("evt-planted1", "2030-12-24T06:00:00.000Z", "Planted Bageri, Vesterbrogade 196, 1800 Frederiksberg, Denmark"),
            entry("evt-planted2", "2030-12-24T08:00:00.000Z", "Planted Bageri, Strandvejen 1, 2900 Hellerup, Denmark"),
            entry("evt-planted3", "2030-12-25T06:00:00.000Z", "Planted Bageri, Vesterbrogade 196, 1800 Frederiksberg, Denmark"),
          ],
          has_more: false,
        });
      }
      return Response.json({ entries: [], has_more: false });
    }) as unknown as typeof fetch;
    const r = await fetchDay("luma", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["/discover/get-paginated-events", "/calendar/get-items", "/calendar/get-items", "/calendar/get-items", "/event/get"]);
    expect(r.items).toMatchObject([{ id: "luma:evt-planted1", title: "Planted Runners", time: "07:00", endTime: null, venue: "Planted Bageri", point: { lat: 55.67, lng: 12.53 }, free: true, categories: ["Løb"], extra: { description: "A & B" } }]);
  });
});
