/** parkrun: the Copenhagen parkruns, from each event's roster and the cancellations page on parkrun.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FROM_CHROME } from "../../src/collect/collector";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-21";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-parkrun-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: `faelledparken-${DATE}`, title: "Fælledparken parkrun", date: DATE, time: "09:00", venue: "Fælledparken", address: "Fælledparken på Østerbro, København",
  point: { lat: 55.701775, lng: 12.568917 }, area: "cph", priceDKK: 0, soldOut: false, cancelled: false, url: "https://www.parkrun.dk/faelledparken/", ticketUrl: null,
  description: "Gratis, tidtaget 5 km løb eller gåtur hver lørdag kl. 9.", ...over,
});

describe("parkrun", () => {
  test("is a source, read with plain fetch", () => {
    expect(SOURCES).toContain("parkrun");
    expect(FROM_CHROME).not.toContain("parkrun");
  });

  test("a run is free, outdoors, at 09:00 and at the event's own point", () => {
    expect(N.parkrun({ events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `parkrun:faelledparken-${DATE}`, source: "parkrun", kind: "event", title: "Fælledparken parkrun", date: DATE, time: "09:00",
        venue: "Fælledparken", address: "Fælledparken på Østerbro, København", point: { lat: 55.701775, lng: 12.568917 }, area: "cph",
        priceText: "Gratis", priceMin: 0, priceMax: 0, free: true, categories: ["Løb"], indoor: false, url: "https://www.parkrun.dk/faelledparken/",
        extra: { description: "Gratis, tidtaget 5 km løb eller gåtur hver lørdag kl. 9." },
      }),
    ]);
  });

  test("a cancelled run says so; only the asked day", () => {
    expect(N.parkrun({ events: [row({ cancelled: true })] }, DATE)[0]).toMatchObject({ extra: { cancelled: true } });
    expect(N.parkrun({ events: [row()] }, "2030-12-28")).toEqual([]);
  });

  test("fetchDay runs the real command on the cancellations page and the four rosters, and maps its rows", async () => {
    const paths: string[] = [];
    const agents = new Set<string>();
    const page = (body: string) => new Response(`<!doctype html><html><body><main><div id="content"><div id="mainleft">${body}</div></div></main></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
      paths.push(path);
      const headers = new Headers(init?.headers);
      agents.add(`${headers.get("user-agent")} | ${headers.has("accept-language")}`);
      if (path === "/cancellations/") {
        return page(`<p class="paddedt">Over the next three weeks:</p><h2>Saturday, 21 December 2030</h2><ul><li><a href='https://www.parkrun.dk/amager'>Amager Fælled parkrun</a>: Venue unavailable</li></ul>`);
      }
      return page(`<table id="rosterTable"><thead><tr><th> </th><th>21. dec. 2030</th><th>28. dec. 2030</th></tr></thead><tbody><tr><th>Tidtager</th><td>VOLUNTEER</td><td/></tr></tbody></table>`);
    }) as unknown as typeof fetch;
    const r = await fetchDay("parkrun", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(paths).toEqual(["/cancellations/", "/faelledparken/futureroster/", "/amager/futureroster/", "/amagerstrandpark/futureroster/", "/damhusengen/futureroster/"]);
    expect(r.items.map((i) => [i.title, i.time, i.venue, i.extra.cancelled ?? false])).toEqual([
      ["Amager Fælled parkrun", "09:00", "Amager Fælled", true],
      ["Amager Strandpark parkrun", "09:00", "Amager Strandpark", false],
      ["Damhusengen parkrun", "09:00", "Damhusengen", false],
      ["Fælledparken parkrun", "09:00", "Fælledparken", false],
    ]);
    expect(r.items.every((i) => i.point && i.free === true)).toBe(true);
    // the server's fetch goes with the skill's browser headers, as the CLI's does: parkrun.dk refuses Bun's user-agent
    expect([...agents]).toHaveLength(1);
    expect([...agents][0]).toMatch(/^Mozilla\/5\.0 .* Chrome\/\d+\.0\.0\.0 Safari\/537\.36 \| true$/);
  });
});
