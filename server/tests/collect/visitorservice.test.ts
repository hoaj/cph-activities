/** visitorservice: a market is open for hours on the days it lists. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_CAPS } from "../../src/collect/config";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2026-11-21";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-market-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "77", name: "Planted Julemarked", type: "julemarked", date: DATE, endDate: "2026-11-22", time: "10:00", endTime: "17:00",
  days: [{ date: DATE, time: "10:00", endTime: "17:00" }, { date: "2026-11-22", time: "11:00", endTime: "16:00" }], dayByDay: true,
  venue: "Planted Plads", address: "Planted Gade 1", postcode: "1000", district: "Indre By", area: "cph", indoor: null,
  price: "25 kr.", free: false, url: "https://visitorservice.kk.dk/planted", ...over,
});
const market = (over: Record<string, unknown> = {}, date = DATE) => N.visitorservice({ markets: [row(over)] }, date);

describe("visitorservice", () => {
  test("is a source with room in the hourly cap for one page per market", () => {
    expect(SOURCES).toContain("visitorservice");
    expect(DEFAULT_CAPS.visitorservice).toBe(60);
  });

  test("a row becomes a market with that day's hours, place, price and link", () => {
    const [it] = market({}, "2026-11-22");
    expect(it).toMatchObject({
      id: "visitorservice:77", source: "visitorservice", kind: "event", title: "Planted Julemarked", date: "2026-11-22", time: "11:00", endTime: "16:00",
      venue: "Planted Plads", address: "Planted Gade 1, 1000", area: "cph", priceText: "25 kr.", priceMin: 25, priceMax: 25, free: false,
      categories: ["Julemarked"], indoor: null, url: "https://visitorservice.kk.dk/planted",
    });
  });

  test("the address stands in for a missing venue, and a free market costs 0", () => {
    const [it] = market({ venue: null, free: true, price: null });
    expect(it).toMatchObject({ venue: "Planted Gade 1", free: true, priceMin: 0, priceMax: 0 });
  });

  test("a market not open that day gives no row", () => {
    expect(market({}, "2026-11-25")).toEqual([]);
  });

  test("fetchDay runs the skill's real command for that day", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response("down", { status: 503 });
    }) as typeof fetch;
    const r = await fetchDay("visitorservice", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.calls).toBe(1);
    expect(r.errors[0]).toMatchObject({ kind: "network", code: 5, command: "market list" });
    expect(decodeURIComponent(urls[0]!)).toContain(`dates[min]=${DATE}`);
    expect(decodeURIComponent(urls[0]!)).toContain(`dates[max]=${DATE}`);
  });
});
