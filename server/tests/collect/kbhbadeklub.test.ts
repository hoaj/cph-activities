/** Københavns Badeklub, the guest gus at its floating sauna at Fisketorvet, from the club's own activity list. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kbhbadeklub-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const VENUE = "Københavns Badeklub, flydende sauna ved Fisketorvet";
const ADDRESS = "Kalvebod Brygge 55, 1560 København V";
const row = (over: Record<string, unknown> = {}) => ({
  id: "90001", title: "Guest gus", date: DATE, time: "19:00", endTime: "20:00", venue: VENUE, address: ADDRESS, area: "kbh",
  priceDKK: 130, free: false, priceText: "130 kr.", soldOut: null, cancelled: false, url: "https://kbhbadeklub.dk/da/activities/90001", ticketUrl: "https://kbhbadeklub.dk/da/activities/90001",
  description: null, ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("kbhbadeklub", { events: [row(over)] }, DATE)[0]!;

describe("kbhbadeklub", () => {
  test("is a source", () => expect(SOURCES).toContain("kbhbadeklub"));

  test("a guest gus at 130 kr., 18+; only the asked day", () => {
    expect(itemsOf("kbhbadeklub", { events: [row(), row({ id: "90002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "kbhbadeklub:90001", source: "kbhbadeklub", kind: "event", title: "Guest gus", date: DATE, time: "19:00", endTime: "20:00", venue: VENUE, address: ADDRESS, area: "kbh",
        priceText: "130 kr.", priceMin: 130, priceMax: 130, free: false, ageFrom: 18, audience: [], categories: ["Saunagus"], indoor: true,
        url: "https://kbhbadeklub.dk/da/activities/90001", extra: { description: expect.stringMatching(/også uden medlemskab.*skriver ikke hvilken/), onSale: null },
      }),
    ]);
  });

  test("full, cancelled, at the other sauna", () => {
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
    expect(one({ venue: "Københavns Badeklub, sauna ved Badezone Halfdansgade (Islands Brygge)", address: null })).toMatchObject({ address: null, categories: ["Saunagus"] });
  });

  test("fetchDay runs the real command on the list and maps its rows", async () => {
    const urls: string[] = [];
    const activity = (id: string, title: string, category: string, start: string, end: string, more: Record<string, unknown> = {}) => ({
      id, title, type: "1033", slug: "guest-gus", category, allDay: false, start, end, location: null, paid: true, price: 130, spots: 11, taken: 3, full: false,
      membersOnly: false, guestsAllowed: true, ended: false, ...more,
    });
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return Response.json({
        data: [
          activity("90001", "Guest gus", "Guest gus", `${DATE}T19:00:00`, `${DATE}T20:00:00`),
          activity("90002", "Guest gus", "Guest gus", `${DATE}T20:30:00`, `${DATE}T21:30:00`, { full: true }),
          activity("90003", "Guest sauna", "Guest sauna", `${DATE}T09:00:00`, `${DATE}T11:00:00`),
          activity("90004", "Member gus", "Member gus", `${DATE}T18:00:00`, `${DATE}T19:00:00`, { price: 0, paid: false, membersOnly: true, guestsAllowed: false }),
          activity("90005", "Guest gus", "Guest gus", "2030-12-21T19:30:00", "2030-12-21T20:30:00"),
        ],
        meta: { total: 5, page: 1, perPage: 200, lastPage: 1, currency: "DKK", timezone: "Europe/Oslo" },
      });
    }) as unknown as typeof fetch;
    const r = await fetchDay("kbhbadeklub", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls.map((u) => new URL(u).origin + new URL(u).pathname)).toEqual(["https://kbhbadeklub.dk/web/api/v1/group/36/website/activities"]);
    expect(new URL(urls[0]!).searchParams.get("from")).toBe(DATE);
    expect(r.items).toMatchObject([
      { id: "kbhbadeklub:90001", title: "Guest gus", time: "19:00", endTime: "20:00", venue: VENUE, address: ADDRESS, priceMin: 130, categories: ["Saunagus"], extra: { description: expect.stringMatching(/også uden medlemskab.*skriver ikke hvilken/), onSale: null } },
      { id: "kbhbadeklub:90002", time: "20:30", extra: { onSale: false } },
    ]);
  });
});
