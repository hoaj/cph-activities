import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { matchId, startOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type M = { id?: string; start?: string; home?: string; away?: string; score?: string };
// The markup of a match in the programme, as captured: a logo's empty team text stands after the two teams when TV shows it.
const match = (club: string, m: M) => `<div class="match-program__row "><div class="row">
  <div class="match-program__row__date"> ${m.start ?? "13-01-30 18:30"} </div>
  <div class="match-program__row__team"><img src="/a.png" alt=""> ${m.home ?? club} </div>
  <div class="match-program__row__score"> ${m.score ?? "VS"} </div>
  <div class="match-program__row__team"><img src="/b.png" alt=""> ${m.away ?? "Planted HK"} </div>
  <div class="match-program__row__livescore"><a href="https://tv.example/live"><img alt=""></a></div>
  <div class="match-program__row__livescore"><a href="/match/${m.id ?? "9001"}" class="btn">Livescore</a></div>
  <a class="dropdown-item" href="/intranet/pdfs/game/${m.id ?? "9001"}/report">Kamprapport</a></div></div>`;
const page = (club: string, matches: M[], selected = true) =>
  `<!doctype html><html><body><select id="year"><option value="10" selected="selected">2029/2030</option></select><select id="team"><option value="">- Vælg -</option><option value="1"${selected ? ' selected="selected"' : ""}>${club}</option></select>
  <div class="match-program"><div class="match-program__header"></div><div>${matches.map((m) => match(club, m)).join("")}</div></div></body></html>`;
const detail = (over: Record<string, unknown> = {}) => ({
  id: 9001, round: 15, league: { id: 6, name: "Planted Kvindeligaen" }, bracket: { name: "Grundspil" }, arena: { id: 33, name: "Frederiksberg Opvisning" }, status: "pending", ...over,
});

type Site = { kbh?: M[]; ajax?: M[]; gog?: M[]; details?: Record<string, unknown>; kbhPage?: string };
const run = async (s: Site, args: Record<string, unknown>) => {
  const f = fakeFetch((c: { url: string }) => {
    const url = new URL(c.url);
    const id = /^\/match\/(\d+)\.json$/.exec(url.pathname)?.[1];
    if (id) return Response.json(s.details?.[id] ?? detail());
    const team = url.searchParams.get("team");
    if (team === "3" || team === "51") return new Response(team === "3" ? page("GOG", s.gog ?? []) : page("GOG Dame Elite", []), { headers: { "content-type": "text/html; charset=UTF-8" } });
    const body = url.pathname === "/kampprogram/kvindeligaen" ? (s.kbhPage ?? page("København Håndbold", s.kbh ?? [])) : page("Ajax København", s.ajax ?? []);
    return new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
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
const BAVNEHOJ = detail({ league: { name: "Planted 1. Division" }, bracket: null, round: null, arena: { id: 16, name: "Bavnehøj Arena" } });

describe("event list", () => {
  test("reads a match into a row: one page per club, one document per match of the period", async () => {
    const { out, calls } = await run({ kbh: [{ id: "9001" }, { id: "9009", start: "01-02-30 19:00" }] }, PERIOD);
    expect(calls.map((c) => c.url)).toEqual([
      "https://tophaandbold.dk/kampprogram/kvindeligaen?team=16&home_game=1&away_game=0",
      "https://tophaandbold.dk/match/9001.json",
      "https://tophaandbold.dk/kampprogram/1-division-kvinder?team=45&home_game=1&away_game=0",
    ]);
    for (const c of calls) expect(c.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0, elsewhere: [] });
    expect(out.events).toEqual([
      {
        id: "9001", title: "København Håndbold – Planted HK", date: "2030-01-13", time: "18:30", endTime: null, venue: "Frederiksberg-Hallerne", address: "Jens Jessens Vej 20, 2000 Frederiksberg", area: "kbh",
        priceDKK: null, free: false, priceText: null, soldOut: null, cancelled: false, url: "https://tophaandbold.dk/match/9001", ticketUrl: "https://kbhbold.eventii.dk/",
        description: "Håndbold for kvinder: Planted Kvindeligaen, Grundspil, runde 15",
      },
    ]);
  });

  test("Ajax København is in its own hall, and its entrance is not known", async () => {
    const { out } = await run({ ajax: [{ id: "9002", start: "16-01-30 14:00" }], details: { "9002": BAVNEHOJ } }, PERIOD);
    expect(out.events[0]).toMatchObject({ title: "Ajax København – Planted HK", venue: "Bavnehøj Arena", address: "Enghavevej 90, 2450 København SV", free: null, ticketUrl: null, description: "Håndbold for kvinder: Planted 1. Division" });
  });

  test("--city: only that city's clubs are read, in that city's halls", async () => {
    const arena = (name: string) => detail({ league: { name: "Planted Herreliga" }, arena: { name } });
    const s = { kbh: [{}], gog: [{ id: "9001" }, { id: "9002", start: "14-01-30 18:30" }], details: { "9001": arena("Arena Svendborg"), "9002": arena("Frederiksberg Opvisning") } };
    const { out, calls } = await run(s, { ...PERIOD, city: "svendborg" });
    expect(out.events).toMatchObject([{ title: "GOG – Planted HK", venue: "Arena Svendborg", address: "Ryttervej 70, 5700 Svendborg", area: "svendborg", description: "Håndbold for mænd: Planted Herreliga, Grundspil, runde 15" }]);
    expect(out.elsewhere).toEqual(["2030-01-14 GOG – Planted HK"]);
    expect(calls.map((c) => new URL(c.url)).flatMap((u) => u.searchParams.get("team") ?? [])).toEqual(["3", "51"]);
  });

  test("two matches on one day are two rows, soonest first across the clubs; --query searches title, league and hall", async () => {
    const s = { kbh: [{ id: "9001", start: "16-01-30 18:30" }], ajax: [{ id: "9002", start: "16-01-30 14:00" }], details: { "9002": BAVNEHOJ } };
    expect((await run(s, PERIOD)).out.events.map((e: any) => [e.id, e.time])).toEqual([["9002", "14:00"], ["9001", "18:30"]]);
    expect((await run(s, { ...PERIOD, query: "BAVNEHØJ division" })).out.events.map((e: any) => e.id)).toEqual(["9002"]);
  });

  test("a home match moved out of the clubs' halls is left out and named; the period is still complete", async () => {
    const { out } = await run({ kbh: [{ id: "9003" }], details: { "9003": detail({ arena: { id: 221, name: "Planted Idræts Center Hal 1" } }) } }, PERIOD);
    expect(out).toMatchObject({ events: [], complete: true, unreadable: 0, elsewhere: ["2030-01-13 København Håndbold – Planted HK"] });
  });

  test("an away match, should the page's filter let one through, is left out without a request", async () => {
    const { out, calls } = await run({ kbh: [{}, { id: "9004", home: "Planted HK", away: "København Håndbold" }] }, PERIOD);
    expect(out).toMatchObject({ total: 1, complete: true });
    expect(calls).toHaveLength(3);
  });

  test("a called-off match comes only with --include-cancelled", async () => {
    const s = { kbh: [{ id: "9001" }, { id: "9005", score: "Aflyst" }, { id: "9006" }], details: { "9006": detail({ status: "postponed" }) } };
    expect((await run(s, PERIOD)).out.events.map((e: any) => e.id)).toEqual(["9001"]);
    expect((await run(s, { ...PERIOD, includeCancelled: true })).out.events.map((e: any) => [e.id, e.cancelled])).toEqual([["9001", false], ["9005", true], ["9006", true]]);
  });

  test("not complete: a match with no hall or no readable day, the limit, and a period with today in it", async () => {
    expect((await run({ kbh: [{}], details: { "9001": detail({ arena: null }) } }, PERIOD)).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
    expect((await run({ kbh: [{}, { id: "9007", start: "Tid følger" }] }, PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run({ kbh: [{}, { id: "9007", away: "", start: "01-02-30 19:00" }] }, PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run({ kbh: [{}, { id: "9007" }] }, { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run({ kbh: [{}] }, { to: "2030-01-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("no matches is an empty list; a club gone from its league, a new layout or a match of another shape is Drift", async () => {
    expect((await run({}, PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run({ kbhPage: page("København Håndbold", [], false) }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ kbhPage: page("København Håndbold", [{ home: "Planted HK" }]) }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ kbhPage: page("København Håndbold", [{}]).replaceAll("match-program__row", "match-row") }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ kbhPage: "<!doctype html><html><body><p>New design</p></body></html>" }, PERIOD))).kind).toBe("drift");
    expect((await failure(run({ kbh: [{}], details: { "9001": { id: 9001 } } }, PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run({}, { from: "2030-01-02", to: "2030-01-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect(startOf("13-01-27 18:30")).toEqual({ date: "2027-01-13", time: "18:30" });
  expect(startOf("13-01-27")).toEqual({ date: "2027-01-13", time: null });
  expect([startOf("31-02-27 18:30"), startOf(null)]).toEqual([null, null]);
  expect([matchId("/match/7891"), matchId("/match/x"), matchId(null)]).toEqual(["7891", null, null]);
});
