import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { plain, ticketPrices } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=utf-8" } });

type C = { id?: number; date?: string; start?: string; end?: string; type?: number; name?: string; subtitle?: string; seats?: number; signups?: number; cancelled?: boolean; free?: boolean; room?: string; attendance?: boolean };
// A class in a studio's schedule, as captured.
const cls = (c: C = {}) => ({
  id: c.id ?? 9001,
  archived: 0,
  date: c.date ?? "2030-12-22",
  start_time: c.start ?? "18:00",
  end_time: c.end ?? "19:15",
  subtitle: c.subtitle ?? "",
  seats: c.seats ?? 11,
  cancelled: c.cancelled ?? false,
  free: c.free ?? false,
  studio_attendance_enabled: c.attendance ?? true,
  livestream_enabled: false,
  class_type_id: c.type ?? 501,
  client_id: 1,
  class_type: { id: c.type ?? 501, name: c.name ?? "★Planted★  Sauna Gus   ", description: "Planted gus.\nMedbring håndklæde." },
  room: { id: 7, name: c.room ?? "Planted Sauna", branch_id: null },
  signup_count: c.signups ?? 3,
});
type P = { id?: number; classes?: number; price?: number; types?: number[]; archived?: boolean; kind?: string; name?: string; until?: string };
const pass = (p: P = {}) => ({
  id: p.id ?? 70,
  archived: p.archived ?? false,
  name: p.name ?? "Planted ticket",
  pass_type: p.kind ?? "fixed_count",
  number_of_classes: p.classes ?? 1,
  price: p.price ?? 125,
  latest_valid_until_date: p.until ?? null,
  for_sale: false,
  class_types: (p.types ?? [501]).map((id) => ({ id, name: "Planted" })),
});
const TICKETS = [pass(), pass({ id: 71, classes: 10, price: 1095 })];

/** Each studio's answers by its client id: 1172 Butchers Heat, 1671 Sidste Mole, 2294 Hitaya, 321 Innercise, 1651 Sauna Yard, 1917 Sauna Club Sydhavn, 1134 Analog Sauna. */
type Studios = Record<string, { classes: unknown; passes?: unknown }>;
const run = async (studios: Studios, args: Record<string, unknown>) => {
  const f = fakeFetch((req) => {
    const url = new URL(req.url);
    const s = studios[url.searchParams.get("client") ?? ""];
    if (url.pathname === "/classes") return json(s ? (Array.isArray(s.classes) ? { responseType: "classes", populate: [], classes: s.classes } : s.classes) : { classes: [] });
    return json(s?.passes ?? TICKETS);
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
const PERIOD = { from: "2030-12-01", to: "2030-12-31" };
const MOLE = (classes: unknown, passes?: unknown): Studios => ({ "1671": { classes, passes } });

describe("event list", () => {
  test("reads a class into a row: each studio's schedule for the period, and its tickets only when it has a class", async () => {
    const { out, calls } = await run(MOLE([cls()]), PERIOD);
    const populate = "populate%5B%5D=class_type&populate%5B%5D=room&populate%5B%5D=signup_count";
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ["GET", `https://api.yogo.dk/classes?client=1172&startDate=2030-12-01&endDate=2030-12-31&${populate}`],
      ["GET", `https://api.yogo.dk/classes?client=1671&startDate=2030-12-01&endDate=2030-12-31&${populate}`],
      ["GET", "https://api.yogo.dk/class-pass-types?client=1671&populate%5B%5D=class_types"],
      ["GET", `https://api.yogo.dk/classes?client=2294&startDate=2030-12-01&endDate=2030-12-31&${populate}`],
      // Innercise has two addresses and is asked once
      ["GET", `https://api.yogo.dk/classes?client=321&startDate=2030-12-01&endDate=2030-12-31&${populate}`],
      ["GET", `https://api.yogo.dk/classes?client=1651&startDate=2030-12-01&endDate=2030-12-31&${populate}`],
      ["GET", `https://api.yogo.dk/classes?client=1917&startDate=2030-12-01&endDate=2030-12-31&${populate}`],
      ["GET", `https://api.yogo.dk/classes?client=1134&startDate=2030-12-01&endDate=2030-12-31&${populate}`],
    ]);
    expect(calls[0]!.headers["user-agent"]).toBe("hvaskerder (+https://github.com/hoaj/hvaskerder)");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "sidstesauna-9001",
        title: "Planted Sauna Gus",
        date: "2030-12-22",
        time: "18:00",
        endTime: "19:15",
        venue: "Sidste Mole",
        address: "Sydløbsvej 3, 2450 København SV",
        area: "kbh",
        priceDKK: 125,
        free: false,
        priceText: "125 kr.",
        soldOut: null,
        cancelled: false,
        url: "https://sidstemole.dk",
        ticketUrl: "https://sidstesauna.yogo.dk/frontend/index.html#/schedule",
        description: "Planted gus. Medbring håndklæde.",
      },
    ]);
  });

  test("--city: only that city's studios are asked", async () => {
    const { out, calls } = await run({ "1264": { classes: [cls()] }, "1671": { classes: [cls()] } }, { ...PERIOD, city: "svendborg" });
    expect(out).toMatchObject({ source: "YOGO (the booking of Ø Sauna)", events: [{ id: "oesauna-9001", venue: "Ø Sauna", address: "Østre Havnevej 16, 5700 Svendborg", area: "svendborg" }] });
    expect(calls.map((c) => new URL(c.url).searchParams.get("client"))).toEqual(["1264", "1264"]);
  });

  test("two sessions on one day are two rows, soonest first across the studios, only the period's", async () => {
    const { out } = await run(
      { "1671": { classes: [cls({ id: 2, start: "19:30" }), cls({ id: 1 }), cls({ id: 3, date: "2031-01-02" })] }, "2294": { classes: [cls({ id: 4, start: "18:30", subtitle: "Mere plads." })] } },
      PERIOD,
    );
    expect(out.events.map((e: any) => [e.id, e.time, e.venue])).toEqual([
      ["sidstesauna-1", "18:00", "Sidste Mole"],
      ["hitayasaunagus-4", "18:30", "Hitaya Sauna"],
      ["sidstesauna-2", "19:30", "Sidste Mole"],
    ]);
    expect(out.events[1]).toMatchObject({ address: "Ved Slusen 21, 2300 København S", description: "Mere plads. Planted gus. Medbring håndklæde." });
  });

  test("sold out when every seat is taken; a cancelled session only with --include-cancelled", async () => {
    const body = MOLE([cls({ id: 1, signups: 11 }), cls({ id: 2, cancelled: true })]);
    const { out } = await run(body, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.soldOut])).toEqual([["sidstesauna-1", true]]);
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ id: "sidstesauna-2", cancelled: true, soldOut: null });
  });

  test("the cheapest single ticket is the price; a free class is free", async () => {
    const passes = [pass({ price: 235 }), pass({ id: 72, price: 220 }), pass({ id: 73, price: 220 }), pass({ id: 74, price: 0 })];
    expect((await run(MOLE([cls()], passes), PERIOD)).out.events[0]).toMatchObject({ priceDKK: 220, free: false, priceText: "fra 220 kr." });
    expect((await run(MOLE([cls({ type: 999, free: true })]), PERIOD)).out.events[0]).toMatchObject({ priceDKK: 0, free: true, priceText: "Gratis" });
  });

  test("no row for what needs a membership or a punch card, a private event, a livestream or a truck elsewhere", async () => {
    const classes = [
      cls({ id: 1, type: 600 }), // no single ticket is valid for it: a membership or a punch card only
      cls({ id: 2, name: "❈PRIVATE EVENT❈", seats: 0, signups: 0, type: 601 }),
      cls({ id: 3, subtitle: "Privat hold Planted" }),
      cls({ id: 4, seats: 0 }),
      cls({ id: 5, attendance: false }),
      cls({ id: 6 }),
    ];
    const passes = [pass({ types: [501, 601] }), pass({ id: 71, classes: 10, price: 1000, types: [600] }), pass({ id: 72, kind: "unlimited", price: 400, types: [600] }), pass({ id: 73, archived: true, types: [600] })];
    expect((await run(MOLE(classes, passes), PERIOD)).out).toMatchObject({ total: 1, complete: true, events: [{ id: "sidstesauna-6" }] });
    // Butchers Heat is at its address only in a room at Margretheholm: not its truck or tent elsewhere
    const truck = { "1172": { classes: [cls({ id: 7, room: "SaunaTruck • Margretheholm, Copenhagen" }), cls({ id: 8, room: "SaunaTruck • Svanemøllen Strand" }), cls({ id: 9, room: "Stationary Sauna Margretheholm Copenhagen" }), cls({ id: 10, room: "Sauna Tent Ebeltoft Gårdbryggeri" })] } };
    const { out } = await run(truck, PERIOD);
    expect(out.events.map((e: any) => [e.id, e.venue, e.address])).toEqual([
      ["butchersheat-7", "Butchers Heat", "Vindmøllevej 9, 2300 København S"],
      ["butchersheat-9", "Butchers Heat", "Vindmøllevej 9, 2300 København S"],
    ]);
  });

  test("Innercise's roof saunas each at their address, without its other rooms and Kongens Lyngby; Sauna Yard without its open sauna", async () => {
    const innercise = [
      cls({ id: 1, room: "Sauna på tagterrasse, Bådehavnsgade 12, 2450 København SV" }),
      cls({ id: 2, room: "Sauna på tagterrasse, Jernbane Allé 45, 3. sal, 2720 Vanløse" }),
      cls({ id: 3, room: "Sauna i haven, Frederiksdalsvej 355, 2800 Kongens Lyngby" }),
      cls({ id: 4, room: "Åndedrætssal 1, Bådehavnsgade 12, 3. sal, 2450 København SV" }),
    ];
    const { out } = await run({ "321": { classes: innercise }, "1651": { classes: [cls({ id: 5, room: "OPEN SAUNA", name: "Open Sauna" }), cls({ id: 6, room: "SAUNAGUS", name: "Calm Gus" })] } }, PERIOD);
    expect(out).toMatchObject({ total: 3, complete: true });
    expect(out.events.map((e: any) => [e.id, e.venue, e.address])).toEqual([
      ["innercise-1", "Innercise Sydhavn", "Bådehavnsgade 12, 2450 København SV"],
      ["innercise-2", "Innercise Vanløse", "Jernbane Allé 45, 2720 Vanløse"],
      ["saunayard-6", "Sauna Yard", "Otto Busses Vej 7X, 2450 København SV"],
    ]);
  });

  test("the price is the ordinary ticket's, not a member's clip, a gift card or an opening offer; a class only those cover is no row", async () => {
    const passes = [
      pass({ name: "Saunagus", price: 230 }),
      pass({ id: 71, name: "1 klip -Daily", price: 139, types: [501, 600] }),
      pass({ id: 72, name: "Gavekort til 1 x saunagus", price: 200 }),
      pass({ id: 73, name: "🔥 1 ticket - Opening Offer 🔥 ", price: 125 }),
      pass({ id: 74, name: "PLUS medlem 50% på gus", price: 115 }),
    ];
    const { out } = await run({ "1917": { classes: [cls({ id: 1, name: "Relax" }), cls({ id: 2, type: 600 })], passes } }, PERIOD);
    expect(out.events).toMatchObject([{ id: "saunaclubsydhavn1-1", title: "Relax", venue: "Sauna Club Sydhavn", priceDKK: 230, priceText: "230 kr." }]);
  });

  test("a ticket counts until its last day, not after: Analog Sauna's summer ticket is no price in December", async () => {
    const passes = [pass({ name: "Enkeltbillet ", price: 180 }), pass({ id: 71, name: "Sommergus", price: 149, until: "2030-12-22" })];
    const { out } = await run({ "1134": { classes: [cls({ id: 1 }), cls({ id: 2, date: "2030-12-23" })], passes } }, PERIOD);
    expect(out.events).toMatchObject([
      { id: "analogsauna-1", venue: "Analog Sauna", address: "Færgehavnsvej 35, 2150 Nordhavn", priceDKK: 149, priceText: "fra 149 kr." },
      { id: "analogsauna-2", priceDKK: 180, priceText: "180 kr." },
    ]);
  });

  test("--query searches the title and the text", async () => {
    const body = MOLE([cls({ id: 1, name: "Banya" }), cls({ id: 2, name: "Åben sauna" })]);
    expect((await run(body, { ...PERIOD, query: "aben SAUNA" })).out.events.map((e: any) => e.id)).toEqual(["sidstesauna-2"]);
  });

  test("not complete: a class of the period that cannot be read, the limit, and a period with today in it", async () => {
    expect((await run(MOLE([cls(), cls({ id: 2, start: "snart" })]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run(MOLE([cls(), cls({ id: 2, name: "  " })]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    expect((await run(MOLE([cls(), cls({ id: 2, date: "2030-13-01" })]), PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // one dated outside the period says nothing about it
    expect((await run(MOLE([cls(), cls({ id: 2, date: "2031-01-03", start: "snart" })]), PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    expect((await run(MOLE([cls(), cls({ id: 2 })]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false, events: [{ id: "sidstesauna-9001" }] });
    expect((await run(MOLE([cls()]), { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty schedule is an empty list; an answer of another shape, or none of whose classes can be read, is Drift", async () => {
    expect((await run({}, PERIOD)).out).toMatchObject({ events: [], total: 0, complete: true });
    expect((await failure(run(MOLE("Missing client id"), PERIOD))).kind).toBe("drift");
    expect((await failure(run(MOLE([{ ...cls(), seats: "11" }]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(MOLE([cls({ start: "kl. 18" })]), PERIOD))).kind).toBe("drift");
    expect((await failure(run(MOLE([cls()], { classPassTypes: [] }), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ from: "30.12.2030" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    expect((await failure(run({}, { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("names without their stars, on one line", () => {
    expect(plain("★Butchers Heat★  Classic SaunaGus    ")).toBe("Butchers Heat Classic SaunaGus");
    expect(plain("❉ NEW YEAR'S SAUNAGUS ❉")).toBe("NEW YEAR'S SAUNAGUS");
    expect(plain(" \n ")).toBe(null);
  });

  test("single tickets: a pass for one class at a price, not archived", () => {
    const prices = ticketPrices([pass({ types: [1, 2] }), pass({ id: 2, price: 99, types: [2] }), pass({ id: 3, classes: 10, types: [3] }), pass({ id: 4, price: 0, types: [4] }), pass({ id: 5, archived: true, types: [5] })], "2030-12-22");
    expect([...prices.entries()]).toEqual([[1, [125]], [2, [125, 99]]]);
  });
});
