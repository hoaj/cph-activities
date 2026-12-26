import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { hallOf, startOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type G = Record<string, unknown>;
const team = (code: string, long: string) => ({ uuid: `t-${code}`, code, names: { code, short: long, long }, score: null });
const BCC = team("BCC", "BC Copenhagen");
const SVE = team("SVE", "Svendborg Rabbits");
const OTHER = team("PLA", "Planted Basket");
const hall = (name?: string) => ({ uuid: name ? `h-${name}` : "", ...(name && { name }) });
// A match as the programme gives it, as captured.
const game = (over: G = {}) => ({
  uuid: "g1", rawStartDateTime: "2030-01-13T16:00:00.000Z", startDateTime: "2030-01-13 17:00:00", state: "pre-game", ssgtUuid: "part1",
  homeTeamInfo: BCC, awayTeamInfo: OTHER, venueInfo: hall("Nørrebrohallen"), seriesInfo: { uuid: "series1", displayName: "Basketligaen" }, roundNumber: 0, ...over,
});
const REGULAR = { uuid: "regular1", code: "regular", names: [{ language: "da", translation: "Grundspil" }] };
const FINALS = { uuid: "finals1", code: "finals", names: [{ language: "sv", translation: "Slutspel" }] };

/** The site with each part's matches. */
const run = async (parts: Record<string, unknown[]>, args: Record<string, unknown>) => {
  const f = fakeFetch((c: { url: string }) => {
    const url = new URL(c.url);
    if (url.pathname.endsWith("/season-series-game-types-filter")) {
      return Response.json({ season: [{ uuid: "season1", code: "2029" }], series: [{ uuid: "series1" }], gameType: [REGULAR, FINALS].filter((p) => p.uuid in parts), defaultSsgtFilter: { season: "season1", series: "series1", gameType: "regular1" }, ssgtUuid: "part1" });
    }
    return Response.json({ gameInfo: parts[url.searchParams.get("gameTypeUuid")!], teamList: [], ssgtUuid: "part1" });
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof Failure) return e;
    throw e;
  }
  throw new Error("expected a Failure");
};
const PERIOD = { from: "2030-01-01", to: "2030-01-31" };

describe("event list", () => {
  test("reads a match into a row, by the season the site opens on: two requests", async () => {
    const { out, calls } = await run({ regular1: [game(), game({ uuid: "g2", startDateTime: "2030-02-01 19:00:00" })] }, PERIOD);
    expect(calls.map((c) => c.url)).toEqual([
      "https://www.basketligaen.dk/api/sports-v2/season-series-game-types-filter",
      "https://www.basketligaen.dk/api/sports-v2/game-schedule?seasonUuid=season1&seriesUuid=series1&gameTypeUuid=regular1&gamePlace=all&played=all",
    ]);
    for (const c of calls) expect(c.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0, elsewhere: [] });
    expect(out.events).toEqual([
      {
        id: "g1", title: "BC Copenhagen – Planted Basket", date: "2030-01-13", time: "17:00", endTime: null, venue: "Nørrebrohallen", address: "Nørrebrogade 208, 2200 København N", area: "kbh",
        priceDKK: null, free: false, priceText: null, soldOut: null, cancelled: false, url: "https://www.basketligaen.dk/game-center/g1/part1/?state=pre-game", ticketUrl: "https://billetto.dk/users/basketball-club-copenhagen",
        description: "Basketball for mænd: Basketligaen, grundspil",
      },
    ]);
  });

  test("--city: that city's club, in its hall; its match in the other city is the other's", async () => {
    const games = [
      game({ awayTeamInfo: SVE }),
      game({ uuid: "g2", homeTeamInfo: SVE, awayTeamInfo: BCC, venueInfo: hall("Rise Sparekasse Arena") }),
      game({ uuid: "g3", homeTeamInfo: OTHER, awayTeamInfo: SVE, venueInfo: hall("Planted Arena") }),
    ];
    expect((await run({ regular1: games }, { ...PERIOD, city: "svendborg" })).out.events).toMatchObject([
      { id: "g2", title: "Svendborg Rabbits – BC Copenhagen", venue: "Arena Svendborg", address: "Ryttervej 70, 5700 Svendborg", area: "svendborg", ticketUrl: "https://boldbillet.dk/show/team/svendborg-rabbits" },
    ]);
    expect((await run({ regular1: games }, PERIOD)).out.events.map((e: any) => e.title)).toEqual(["BC Copenhagen – Svendborg Rabbits"]);
  });

  test("the play-offs are read too, once the season has them, soonest first; --query searches title and hall", async () => {
    const parts = { regular1: [game({ startDateTime: "2030-01-20 17:00:00" })], finals1: [game({ uuid: "g9", ssgtUuid: "part2", venueInfo: hall("Valbyhallen") })] };
    const { out, calls } = await run(parts, PERIOD);
    expect(calls).toHaveLength(3);
    expect(out.events.map((e: any) => [e.id, e.venue, e.description])).toEqual([["g9", "Valbyhallen", "Basketball for mænd: Basketligaen, slutspil"], ["g1", "Nørrebrohallen", "Basketball for mænd: Basketligaen, grundspil"]]);
    expect((await run(parts, { ...PERIOD, query: "PLANTED valbyhallen" })).out.events.map((e: any) => e.id)).toEqual(["g9"]);
  });

  test("a home match moved out of the club's halls is left out and named; the period is still complete", async () => {
    const { out } = await run({ regular1: [game(), game({ uuid: "g2", startDateTime: "2030-01-15 19:00:00", venueInfo: hall("Planted Arena") })] }, PERIOD);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0, elsewhere: ["2030-01-15 BC Copenhagen – Planted Basket"] });
  });

  test("a postponed match without a new day is on no day, and nothing is missing for it", async () => {
    expect((await run({ regular1: [game({ startDateTime: null })] }, PERIOD)).out).toMatchObject({ events: [], complete: true, unreadable: 0 });
  });

  test("not complete: no hall, no opponent or no readable day yet, the limit, and a period with today in it", async () => {
    for (const over of [{ venueInfo: hall() }, { awayTeamInfo: null }, { awayTeamInfo: { code: "TBD" } }, { startDateTime: "Tid følger" }]) {
      expect((await run({ regular1: [game(over)] }, PERIOD)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    }
    // what is not known of another club's match, or of one outside the period, says nothing of the period
    expect((await run({ regular1: [game({ homeTeamInfo: null }), game({ homeTeamInfo: OTHER, venueInfo: null }), game({ startDateTime: "2030-02-01 19:00:00", venueInfo: hall() })] }, PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run({ regular1: [game(), game({ uuid: "g2" })] }, { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run({ regular1: [game()] }, { to: "2030-01-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("a season without parts, matches of another shape, and a club whose halls all have new names are Drift", async () => {
    expect((await failure(run({}, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ regular1: [{ uuid: "g1" }] }, PERIOD))).kind).toBe("drift");
    const renamed = [1, 2, 3].map((n) => game({ uuid: `g${n}`, homeTeamInfo: SVE, venueInfo: hall("Planted Bank Arena") }));
    expect((await failure(run({ regular1: renamed }, PERIOD))).kind).toBe("drift");
    expect((await run({ regular1: [] }, PERIOD)).out).toMatchObject({ events: [], complete: true });
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ city: "odense" }).success).toBe(false);
    expect((await failure(run({}, { from: "2030-01-02", to: "2030-01-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(startOf("2027-01-02 17:00:00")).toEqual({ date: "2027-01-02", time: "17:00" });
  expect([startOf("2027-02-31 17:00:00"), startOf("2027-01-02")]).toEqual([null, null]);
  expect(["Valby-Hallen", "Valbyhallen, hal 1", "Planted", undefined].map((n) => hallOf("BCC", n)?.venue)).toEqual(["Valbyhallen", "Valbyhallen", undefined, undefined]);
  expect(hallOf("SVE", "Nørrebrohallen")).toBeUndefined();
});
