import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { priceOf, titleOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const ORIGIN = "https://sydfynskalenderen.dk";
const escaped = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
const front = (page: unknown) => `<!DOCTYPE html><html><body><div id="app" data-page="${escaped(typeof page === "string" ? page : JSON.stringify(page))}"><div>Kalender</div></div></body></html>`;
const calendar = (daily: unknown[]) => front({ component: "Frontpage", props: { events: { daily, recurring: [{ id: 1, name: "PLANTED UDSTILLING" }] } }, url: "/" });

const PLACE = { id: 9, name: "Planted Hus", address: "Plantevej 4", zipCode: "5700", city: "Svendborg" };
/** An event as the page has it; its times are in UTC. */
const event = (over: Record<string, unknown> = {}) => ({
  id: 501, slug: "planted-koncert", name: "PLANTED KONCERT", description: "A planted text.", place: PLACE, category: { id: 7, name: "Musik", hasDateInterval: false }, image: null,
  link: "https://planted.example/koncert", startDate: "2031-01-20T18:30:00.000000Z", endDate: "2031-01-20T20:00:00.000000Z", time: null, priceType: 3, ticketPrice: "120 kr.", ticketSale: null, ...over,
});
/** The page's last day, which may hold more than it shows. */
const LAST = event({ id: 599, slug: "planted-sidst", name: "PLANTED SIDST", startDate: "2031-01-29T18:00:00.000000Z", endDate: null });
const PERIOD = { from: "2031-01-20", to: "2031-01-28" };

const run = async (body: string, args: Record<string, unknown> = PERIOD) => {
  const f = fakeFetch(() => new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } }));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const one = async (over: Record<string, unknown>, args: Record<string, unknown> = PERIOD) => (await run(calendar([event(over), LAST]), args)).out.events[0];
const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof Failure) return e;
    throw e;
  }
  throw new Error("expected a Failure");
};

describe("event list", () => {
  test("reads the front page once, saying what it is, into rows in Copenhagen time", async () => {
    const { out, calls } = await run(calendar([event(), LAST]));
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", `${ORIGIN}/`]]);
    expect(calls[0]!.headers["user-agent"]).toStartWith("hvaskerder ");
    expect(out).toMatchObject({ total: 1, complete: true, lastDay: "2031-01-29" });
    expect(out.events).toEqual([
      {
        id: "501", title: "Planted koncert", category: "Musik", date: "2031-01-20", time: "19:30", endTime: "21:00", venue: "Planted Hus", address: "Plantevej 4, 5700 Svendborg", area: "svendborg",
        priceMinDKK: 120, priceMaxDKK: 120, free: false, priceText: "120 kr.", soldOut: null, cancelled: false, url: `${ORIGIN}/arrangement/planted-koncert`, link: "https://planted.example/koncert", description: "A planted text.",
      },
    ]);
    expect((eventList.output as any).safeParse(out).success).toBe(true);
  });

  test("summer time, and an evening that is the next day in UTC", async () => {
    const july = { from: "2031-07-02", to: "2031-07-02" };
    expect(await one({ startDate: "2031-07-01T22:15:00.000000Z", endDate: null }, july)).toMatchObject({ date: "2031-07-02", time: "00:15", endTime: null });
  });

  test("only the period and Svendborg Kommune, soonest first", async () => {
    const at = (id: number, startDate: string, place: unknown = PLACE) => event({ id, startDate, endDate: null, place });
    const town = (zipCode: string | null, city: string) => ({ ...PLACE, zipCode, city });
    const { out } = await run(
      calendar([
        at(1, "2031-01-19T18:00:00.000000Z"),
        at(3, "2031-01-22T18:00:00.000000Z", town("5762", "Vester Skerninge")),
        at(2, "2031-01-21T18:00:00.000000Z"),
        at(4, "2031-01-22T18:00:00.000000Z", town("5900", "Rudkøbing")),
        at(5, "2031-01-23T18:00:00.000000Z", town(null, "Thurø ")),
        at(6, "2031-01-23T18:00:00.000000Z", town(null, "Faaborg")),
        at(7, "2031-01-23T18:00:00.000000Z", null),
        LAST,
      ]),
    );
    expect(out.events.map((e: any) => e.id)).toEqual(["2", "3", "5"]);
  });

  test("complete: not today, not cut by --limit; how far the page goes is lastDay's to say", async () => {
    const page = calendar([event(), event({ id: 502 }), LAST]);
    const complete = async (args: Record<string, unknown>, body = page) => (await run(body, args)).out.complete;
    expect(await complete(PERIOD)).toBe(true);
    expect((await run(page, { from: "2031-01-20", to: "2031-02-03" })).out).toMatchObject({ complete: true, lastDay: "2031-01-29" });
    expect(await complete({ ...PERIOD, limit: 1 })).toBe(false);
    expect(await complete({ from: "2020-01-01", to: "2031-01-28" })).toBe(false);
    expect((await run(calendar([]), PERIOD)).out).toMatchObject({ events: [], complete: false, lastDay: null });
  });

  test("a cancelled event only when asked for; sold out; the note on the hours; a festival's end", async () => {
    expect(await one({ name: "AFLYST: PLANTED KONCERT" })).toBeUndefined();
    expect(await one({ name: "AFLYST: PLANTED KONCERT" }, { ...PERIOD, includeCancelled: true })).toMatchObject({ cancelled: true });
    expect(await one({ ticketSale: "Udsolgt" })).toMatchObject({ soldOut: true });
    expect(await one({ time: "Dørene åbner kl. 19" })).toMatchObject({ description: "A planted text.\nDørene åbner kl. 19" });
    expect(await one({ endDate: "2031-01-22T20:00:00.000000Z" })).toMatchObject({ endTime: null });
    expect(await one({ link: "planted.example", place: { ...PLACE, address: "Plantevej 4 (over for skolen)" } })).toMatchObject({ link: null, address: "Plantevej 4, 5700 Svendborg" });
  });

  test("a page without its data, or with other data, is Drift", async () => {
    expect((await failure(run("<!doctype html><html><body><p>Lukket</p></body></html>"))).kind).toBe("drift");
    expect((await failure(run(front("{not json")))).kind).toBe("drift");
    expect((await failure(run(calendar([event({ startDate: "i morgen" })])))).kind).toBe("drift");
  });

  test("a period that ends before it starts is a wrong input", async () => {
    expect((await failure(run(calendar([]), { from: "2031-01-20", to: "2031-01-19" }))).kind).toBe("input");
  });
});

describe("titleOf", () => {
  const title = (name: string, description: string | null = null, place = "Planted Hus") => titleOf({ name, description, place: { ...PLACE, name: place } });
  test("capitals become a sentence, with the names the place, the towns and the text spell", () => {
    expect(title("QUIZ: NATUREN SOVER")).toBe("Quiz: Naturen sover");
    expect(title("GODE RÅD HOS PLANTED HUS SVENDBORG")).toBe("Gode råd hos Planted Hus Svendborg");
    expect(title("RABBITS - BC COPENHAGEN", "Rabbits venter kampen mod BC Copenhagen spændt. En kamp.")).toBe("Rabbits - BC Copenhagen");
    expect(title("EN KAMP", "Kom og se. Kamp for alle.")).toBe("En kamp");
    expect(title("“ÅRETS” FEST! KOM MED")).toBe("“Årets” fest! Kom med");
  });
  test("one not in capitals stays", () => expect(title("Planted med DJ Plante")).toBe("Planted med DJ Plante"));
});

describe("priceOf", () => {
  const price = (type: number, text: string | null) => {
    const p = priceOf(type, text);
    return [p.priceMinDKK, p.priceMaxDKK, p.free];
  };
  test("free, not stated, and the amounts in the text", () => {
    expect(price(2, null)).toEqual([0, 0, true]);
    expect(price(1, null)).toEqual([null, null, null]);
    expect(price(3, "Gratis")).toEqual([0, 0, true]);
    expect(price(3, "Gratis når entreen er betalt")).toEqual([null, null, false]);
    expect(price(3, "200 kr. / Gratis for medlemmer")).toEqual([200, 200, false]);
    expect(price(3, "250 pr. person (to eller flere = 225,- pr person)")).toEqual([225, 250, false]);
    expect(price(3, "U. 30 år: 675 kr. - Over 30 år: 1.043,75 kr.")).toEqual([675, 1043.75, false]);
    expect(price(3, "120")).toEqual([120, 120, false]);
    expect(price(3, "Højst 2 pr. person")).toEqual([null, null, false]);
  });
});
