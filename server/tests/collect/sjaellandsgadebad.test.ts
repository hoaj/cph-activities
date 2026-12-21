/** Sjællandsgade Bad, the bath house on Nørrebro, from its ticket list on place2book. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-sjaellandsgadebad-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "900001", title: "Planted gus for alle køn", date: DATE, time: "18:00", endTime: "19:00", venue: "Sjællandsgade Bad", address: "Sjællandsgade 12A, 2200 København N", area: "cph",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, url: "https://place2book.com/da/sw2/sales/plant3d001", ticketUrl: "https://place2book.com/da/sw2/sales/plant3d001",
  description: null, ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("sjaellandsgadebad", { events: [row(over)] }, DATE)[0]!;

describe("sjaellandsgadebad", () => {
  test("is a source", () => expect(SOURCES).toContain("sjaellandsgadebad"));

  test("a saunagus with no price from the list; only the asked day", () => {
    expect(itemsOf("sjaellandsgadebad", { events: [row(), row({ id: "900002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "sjaellandsgadebad:900001", source: "sjaellandsgadebad", kind: "event", title: "Planted gus for alle køn", date: DATE, time: "18:00", endTime: "19:00", venue: "Sjællandsgade Bad",
        address: "Sjællandsgade 12A, 2200 København N", priceText: null, priceMin: null, priceMax: null, free: null, audience: [], categories: ["Saunagus"], indoor: true,
        url: "https://place2book.com/da/sw2/sales/plant3d001", extra: { onSale: null },
      }),
    ]);
  });

  test("a gus for women or for men, a themed gus, Midnatsbadet, the run club, croquis; sold out, cancelled", () => {
    expect(one({ title: "Tirsdagsgusen for kvinder" })).toMatchObject({ categories: ["Saunagus"], audience: [] });
    expect(one({ title: "Tirsdagsgus for herrer" })).toMatchObject({ categories: ["Saunagus"], audience: [] });
    expect(one({ title: "Nytårskur-gus" })).toMatchObject({ categories: ["Saunagus"], audience: [] });
    expect(one({ title: "MIDNATSBADET", endTime: "23:00" })).toMatchObject({ categories: ["Saunagus"], indoor: true });
    expect(one({ title: "Planted Run Club", endTime: null })).toMatchObject({ categories: ["Løb"], indoor: false, endTime: null });
    expect(one({ title: "Croquis på Badet" })).toMatchObject({ categories: [], indoor: true });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the list and maps its rows", async () => {
    const urls: string[] = [];
    const showing = (id: string, beginAt: string, endAt: string, name = "Planted gus for alle køn") => ({
      seccode: `plant${id}`, id, name, venueName: "Sjællandsgade Bad, Sjællandsgade 12A, 2200 KøbenhavnN", venueAddress: null, type: "event", eventType: "standard",
      timezone: "Europe/Copenhagen", beginAt, endAt, soldOut: false, waitingList: false, ticketsLeft: 5, saleUrl: `/en/sw2/sales/plant${id}`, eventMakerSeccode: "9fbf7aa552",
    });
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return Response.json([
        showing("900001", "2030-12-20T17:00:00Z", "2030-12-20T18:00:00Z"),
        showing("900002", "2030-12-20T19:00:00Z", "2030-12-20T20:00:00Z", "UDSOLGT: Planted gus for herrer"),
        showing("900003", "2030-12-21T10:00:00Z", "2030-12-21T11:00:00Z"),
      ]);
    }) as unknown as typeof fetch;
    const r = await fetchDay("sjaellandsgadebad", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls.map((u) => new URL(u).origin + new URL(u).pathname)).toEqual(["https://place2book.com/sales/api/v3/events"]);
    expect(r.items).toMatchObject([
      { id: "sjaellandsgadebad:900001", title: "Planted gus for alle køn", time: "18:00", endTime: "19:00", venue: "Sjællandsgade Bad", address: "Sjællandsgade 12A, 2200 København N", categories: ["Saunagus"], extra: { onSale: null } },
      { id: "sjaellandsgadebad:900002", title: "Planted gus for herrer", time: "20:00", audience: [], extra: { onSale: false } },
    ]);
  });
});
