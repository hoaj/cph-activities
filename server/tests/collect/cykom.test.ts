/** CYKOM: public run-club runs and other activities in Copenhagen, from its activity pages. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2036-06-07";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-cykom-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const activity = (over: Record<string, unknown> = {}) => ({
  id: "3237", title: "Planted Runners — Sunday Run & Coffee", date: DATE, time: "09:00", endTime: "09:30", venue: "Planted Café", address: "Jagtvej 72",
  area: "cph", place: "Copenhagen", organiser: "Planted Runners", categories: ["Running", "Social"], sport: "running", free: true, priceDKK: 0, capacity: 50,
  status: "EventScheduled", soldOut: false, cancelled: false, url: "https://explore.cykom.com/activities/planted-runners-sunday-run-coffee-3237", ticketUrl: null,
  description: "A planted social 5K.\n\n📍 Planted Café, Jagtvej 72", ...over,
});

describe("cykom", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("cykom");
  });

  test("a run with its meeting point, start and end, free, out of doors", () => {
    const [it] = itemsOf("cykom", { events: [activity()] }, DATE);
    expect(it).toMatchObject({
      id: "cykom:3237", source: "cykom", kind: "event", title: "Planted Runners — Sunday Run & Coffee", date: DATE, time: "09:00", endTime: "09:30",
      venue: "Planted Café", address: "Jagtvej 72", area: "cph", priceMin: 0, priceMax: 0, free: true, categories: ["Running", "Social"], indoor: false,
      url: "https://explore.cykom.com/activities/planted-runners-sunday-run-coffee-3237", extra: { description: "A planted social 5K. 📍 Planted Café, Jagtvej 72", onSale: null },
    });
  });

  test("a ride is out of doors; another activity is not known to be", () => {
    expect(itemsOf("cykom", { events: [activity({ sport: "cycling" })] }, DATE)[0]!.indoor).toBe(false);
    expect(itemsOf("cykom", { events: [activity({ sport: "other" })] }, DATE)[0]!.indoor).toBeNull();
  });

  test("full is not on sale; cancelled says so; no price is unknown", () => {
    expect(itemsOf("cykom", { events: [activity({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(itemsOf("cykom", { events: [activity({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("cykom", { events: [activity({ priceDKK: null, free: null })] }, DATE)[0]).toMatchObject({ priceMin: null, priceMax: null, free: null });
  });

  test("without a meeting point the organiser is the venue and there is no address", () => {
    expect(itemsOf("cykom", { events: [activity({ venue: "Planted Runners", address: null })] }, DATE)[0]).toMatchObject({ venue: "Planted Runners", address: null });
  });

  test("only the asked day", () => {
    expect(itemsOf("cykom", { events: [activity()] }, "2036-06-08")).toEqual([]);
  });

  test("fetchDay runs the real command on CYKOM's pages and maps its rows", async () => {
    const paths: string[] = [];
    const card = `<a class="card explore-card" href="/activities/planted-run-7"><div class="explore-card-pills"><span class="pill">Running</span></div><h3 class="h4">Planted Run</h3><div class="explore-meta"><div><span>Ongoing</span></div><div><span>Copenhagen</span></div></div><div class="explore-card-foot"><span class="body-sm">Planted Runners</span></div></a>`;
    const ld = { "@type": "SportsEvent", name: "Planted Run", startDate: `${DATE}T07:00:00+00:00`, isAccessibleForFree: true, offers: { price: "0", priceCurrency: "DKK" }, description: "📍 Planted Café, Jagtvej 72", organizer: { name: "Planted Runners" }, duration: "PT1H", sport: "running" };
    const fake = (async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
      paths.push(path);
      const body =
        path === "/activities"
          ? `<html><body><main id="main-content"><div class="page-header"><p>1 upcoming activity available</p></div><div class="three-cols">${card}</div></main></body></html>`
          : `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main id="main-content"></main></body></html>`;
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("cykom", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(paths).toEqual(["/activities", "/activities/planted-run-7"]);
    expect(r.complete).toBe(true);
    expect(r.items).toMatchObject([{ id: "cykom:7", source: "cykom", title: "Planted Run", time: "09:00", endTime: "10:00", venue: "Planted Café", address: "Jagtvej 72" }]);
  });
});
