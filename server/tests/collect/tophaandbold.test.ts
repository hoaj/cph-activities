/** Top handball: the home matches of København Håndbold and Ajax København, from the league's own site, tophaandbold.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-tophaandbold-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "9001", title: "København Håndbold – Planted HK", date: DATE, time: "18:30", endTime: null, venue: "Frederiksberg-Hallerne", address: "Jens Jessens Vej 20, 2000 Frederiksberg", area: "cph",
  priceDKK: null, free: false, priceText: null, soldOut: null, cancelled: false, url: "https://tophaandbold.dk/match/9001", ticketUrl: "https://tickets.example/",
  description: "Håndbold for kvinder: Planted Kvindeligaen, runde 15", ...over,
});

describe("tophaandbold", () => {
  test("is a source", () => expect(SOURCES).toContain("tophaandbold"));

  test("a match, linked to the club's tickets; only the asked day", () => {
    expect(itemsOf("tophaandbold", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "tophaandbold:9001", source: "tophaandbold", kind: "event", title: "København Håndbold – Planted HK", date: DATE, time: "18:30", endTime: null, venue: "Frederiksberg-Hallerne",
        address: "Jens Jessens Vej 20, 2000 Frederiksberg", priceText: null, priceMin: null, priceMax: null, free: false, audience: [], categories: ["Håndbold"], indoor: true,
        url: "https://tickets.example/", extra: { description: "Håndbold for kvinder: Planted Kvindeligaen, runde 15", onSale: null },
      }),
    ]);
  });

  test("a match with no ticket shop links to the league's page; a called-off one", () => {
    expect(itemsOf("tophaandbold", { events: [row({ free: null, ticketUrl: null })] }, DATE)[0]).toMatchObject({ free: null, url: "https://tophaandbold.dk/match/9001" });
    expect(itemsOf("tophaandbold", { events: [row({ cancelled: true })] }, DATE)[0]!.extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the two clubs' programmes and maps the day's match", async () => {
    const urls: string[] = [];
    const match = (club: string, id: number, day: string) =>
      `<div class="match-program__row "><div class="match-program__row__date"> ${day} 18:30 </div><div class="match-program__row__team"> ${club} </div><div class="match-program__row__score"> VS </div><div class="match-program__row__team"> Planted HK </div><a href="/match/${id}">Livescore</a></div>`;
    const page = (club: string, rows: string) => `<!doctype html><html><body><select id="team"><option value="1" selected="selected">${club}</option></select><div class="match-program">${rows}</div></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      if (url.endsWith(".json")) return Response.json({ id: 9001, round: 15, league: { name: "Planted Kvindeligaen" }, bracket: null, arena: { id: 33, name: "Frederiksberg Opvisning" }, status: "pending" });
      const body = url.includes("/kvindeligaen") ? page("København Håndbold", match("København Håndbold", 9001, "20-12-30") + match("København Håndbold", 9002, "21-12-30")) : page("Ajax København", "");
      return new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("tophaandbold", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual([
      "https://tophaandbold.dk/kampprogram/kvindeligaen?team=16&home_game=1&away_game=0",
      "https://tophaandbold.dk/match/9001.json",
      "https://tophaandbold.dk/kampprogram/1-division-kvinder?team=45&home_game=1&away_game=0",
    ]);
    expect(r.items).toMatchObject([{ id: "tophaandbold:9001", title: "København Håndbold – Planted HK", time: "18:30", venue: "Frederiksberg-Hallerne", categories: ["Håndbold"] }]);
  });
});
