/** Top men's basketball: the home matches of BC Copenhagen and Svendborg Rabbits, from the league's own site, basketligaen.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import KBH from "../../cities/kbh";
import SVENDBORG from "../../cities/svendborg";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { sourcesOf } from "../../src/collect/types";
import { placed } from "../../src/places";
import { areaOf } from "../../src/places/areas";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-basketligaen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "g1", title: "BC Copenhagen – Planted Basket", date: DATE, time: "19:00", endTime: null, venue: "Nørrebrohallen", address: "Nørrebrogade 208, 2200 København N", area: "kbh",
  priceDKK: null, free: false, priceText: null, soldOut: null, cancelled: false, url: "https://www.basketligaen.dk/game-center/g1/part1/?state=pre-game", ticketUrl: "https://tickets.example/",
  description: "Basketball for mænd: Basketligaen, grundspil", ...over,
});

describe("basketligaen", () => {
  test("is a source of both cities", () => {
    for (const city of [KBH, SVENDBORG]) expect(sourcesOf(city)).toContain("basketligaen");
  });

  test("a match, linked to the club's tickets; only the asked day", () => {
    expect(itemsOf("basketligaen", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "basketligaen:g1", source: "basketligaen", kind: "event", title: "BC Copenhagen – Planted Basket", date: DATE, time: "19:00", endTime: null, venue: "Nørrebrohallen",
        address: "Nørrebrogade 208, 2200 København N", area: "kbh", priceText: null, priceMin: null, priceMax: null, free: false, audience: [], categories: ["Basketball"], indoor: true,
        url: "https://tickets.example/", extra: { description: "Basketball for mænd: Basketligaen, grundspil", onSale: null },
      }),
    ]);
  });

  test("fetchDay runs the real command for each city, and every hall is on its map", async () => {
    const urls: string[] = [];
    const team = (code: string, long: string) => ({ code, names: { long } });
    const game = (uuid: string, code: string, name: string, hall: string, day = DATE) => ({ uuid, ssgtUuid: "part1", startDateTime: `${day} 19:00:00`, state: "pre-game", homeTeamInfo: team(code, name), awayTeamInfo: team("PLA", "Planted Basket"), venueInfo: { uuid: "h", name: hall } });
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      if (url.includes("filter")) return Response.json({ defaultSsgtFilter: { season: "season1", series: "series1", gameType: "regular1" }, gameType: [{ uuid: "regular1", code: "regular" }] });
      return Response.json({ gameInfo: [
        game("g1", "BCC", "BC Copenhagen", "Nørrebrohallen"),
        game("g2", "BCC", "BC Copenhagen", "Valbyhallen"),
        game("g3", "BCC", "BC Copenhagen", "Nørrebrohallen", "2030-12-21"),
        game("g4", "SVE", "Svendborg Rabbits", "Rise Sparekasse Arena"),
      ] });
    }) as unknown as typeof fetch;
    const of = async (city: typeof KBH) => {
      const r = await fetchDay("basketligaen", DATE, { city, deps: { fetch: fake, stateRoot, retryDelays: [] } });
      expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
      return placed(city, r.items as any, new Map()).map((i) => [i.id, i.venue, areaOf(city, i.point!) !== null]);
    };
    expect(await of(KBH)).toEqual([["basketligaen:g1", "Nørrebrohallen", true], ["basketligaen:g2", "Valbyhallen", true]]);
    expect(urls).toEqual([
      "https://www.basketligaen.dk/api/sports-v2/season-series-game-types-filter",
      "https://www.basketligaen.dk/api/sports-v2/game-schedule?seasonUuid=season1&seriesUuid=series1&gameTypeUuid=regular1&gamePlace=all&played=all",
    ]);
    expect(await of(SVENDBORG)).toEqual([["basketligaen:g4", "Arena Svendborg", true]]);
  });
});
