/** Folkekirken for Internationals: its calendar on kobenhavnsstift.dk, read from the Elfsight widget's data service. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf, SOURCE_DEFS } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-15";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-ffi-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: `e1:${DATE}:1300`, title: "Sunday Jazz Service", date: DATE, time: "13:00", endTime: "14:00", venue: "Eliaskirken",
  address: "Vesterbrogade 49, 1620 København", area: "cph", types: ["Sunday service"], priceDKK: null, free: null, priceText: null, soldOut: null,
  cancelled: false, description: "A planted service in English.", url: "https://www.kobenhavnsstift.dk/ffi/calendar#calendar-w-event-e1", ticketUrl: null, ...over,
});

describe("ffi", () => {
  test("is a source, read with plain fetch", () => {
    expect(SOURCES).toContain("ffi");
    expect(SOURCE_DEFS.ffi.fromChrome).toBeUndefined();
  });

  test("a service at Eliaskirken, its type as category, indoors", () => {
    expect(itemsOf("ffi", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `ffi:e1:${DATE}:1300`, source: "ffi", kind: "event", title: "Sunday Jazz Service", date: DATE, time: "13:00", endTime: "14:00",
        venue: "Eliaskirken", address: "Vesterbrogade 49, 1620 København", area: "cph", free: null, audience: [], categories: ["Sunday service"],
        indoor: true, url: "https://www.kobenhavnsstift.dk/ffi/calendar#calendar-w-event-e1",
        extra: { description: "A planted service in English.", onSale: null },
      }),
    ]);
  });

  test("a family event is for children; free, cancelled and sold out carry over; a place with no address has no indoor guess; only the asked day", () => {
    const [play] = itemsOf("ffi", { events: [row({ title: "Playroom", types: ["Kids and families"], free: true, cancelled: true })] }, DATE);
    expect(play).toMatchObject({ audience: ["børn"], free: true, extra: { cancelled: true } });
    const [dinner] = itemsOf("ffi", { events: [row({ soldOut: true, venue: "Amager Strand", address: null })] }, DATE);
    expect(dinner).toMatchObject({ indoor: null, venue: "Amager Strand", extra: { onSale: false } });
    expect(itemsOf("ffi", { events: [row()] }, "2030-12-16")).toEqual([]);
  });

  test("fetchDay runs the real command against the widget's service and maps its rows", async () => {
    const urls: string[] = [];
    const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    const when = (date: string, time: string) => ({ date, time, type: "datetime" });
    const fake = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      urls.push(url.pathname);
      if (url.hostname === "core.service.elfsight.com") {
        const w = url.searchParams.get("w")!;
        return json({ data: { widgets: { [w]: { data: { settings: { source: "bfed496d-5874-43ac-9aa9-862260f8bda7" }, public_widget_token: "made.up" } } } } });
      }
      if (url.pathname.endsWith("/query/filters")) {
        return json({ payload: { catalog: { eventType: [{ id: "t", name: "Sunday service" }], location: [{ id: "l", name: "Eliaskirken", address: "Vesterbrogade 49, 1620 København" }] } } });
      }
      if (url.pathname.endsWith("/query")) {
        const occ = (id: string, date: string) => ({ eventId: id, start: when(date, "13:00:00"), end: when(date, "14:00:00"), timeZone: "Africa/Ceuta" });
        return json({ payload: { upcoming: { none: [occ("e1", DATE), occ("e2", "2030-12-16")] }, past: [], pageInfo: { nextCursor: null, hasNextPage: false } } });
      }
      const item = (id: string, name: string) => ({ id, name, description: "<div>A planted service.</div>", isHidden: false, eventTypeIds: ["t"], locationIds: ["l"] });
      return json({ payload: [item("e1", "Sunday Jazz Service"), item("e2", "Other")] });
    }) as unknown as typeof fetch;
    const r = await fetchDay("ffi", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.complete).toBe(true);
    expect(urls[0]).toBe("/p/boot/");
    expect(r.items).toMatchObject([
      { id: `ffi:e1:${DATE}:1300`, source: "ffi", title: "Sunday Jazz Service", time: "13:00", endTime: "14:00", venue: "Eliaskirken", categories: ["Sunday service"], indoor: true },
    ]);
  });
});
