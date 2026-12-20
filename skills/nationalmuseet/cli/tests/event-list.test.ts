import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dateOf, endOf } from "../src/lib/events";
import { findObject } from "../src/lib/nuxt";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=UTF-8" } });
const run = async (body: string, args: Record<string, unknown>) => {
  const f = fakeFetch(() => html(body));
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

/** A value as Nuxt writes it into its page: one flat list, where each value points at the places of its own. */
function flat(value: unknown): unknown[] {
  const out: unknown[] = [];
  const put = (v: unknown): number => {
    if (v === undefined) return -1;
    const at = out.push(null) - 1;
    out[at] = Array.isArray(v) ? v.map(put) : v !== null && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, put(x)])) : v;
    return at;
  };
  put(value);
  return out;
}

type E = { title?: string; url?: string; starts?: [string, string?][]; allDay?: boolean; tags?: string[]; signup?: boolean; description?: string };
const event = (e: E) => ({
  id: "planted",
  title: e.title ?? "Planted tour ",
  link: { label: "Læs mere", url: e.url ?? "/begivenheder/planted/planted-tour" },
  entries: (e.starts ?? []).map(([key, value]) => ({ key, value })),
  description: e.description ?? "A planted text.",
  tags: e.tags ?? ["Rundvisning "],
  specialTag: e.signup ? "Særlig tilmelding" : undefined,
  timeframes: e.allDay ? ["", "Hele dagen"] : [""],
});
const page = (days: [string, E[]][], o: { hasMore?: boolean } = {}) => {
  const calendar = { id: "calendar-timeline", dates: days.map(([id, events]) => ({ id, events: events.map(event) })), window: { from: "2030-12-20", to: "2031-01-20" }, hasMore: o.hasMore ?? true };
  return `<!doctype html><html><body><script type="application/json" id="__NUXT_DATA__">${JSON.stringify(flat({ data: { blocks: [{ _type: "other" }, { _type: "calendarModule", data: calendar }] } }))}</script></body></html>`;
};
const PERIOD = { from: "2030-12-20", to: "2031-01-20" };

describe("event list", () => {
  test("each start is a row, from one load of the calendar", async () => {
    const { out, calls } = await run(page([["12/22/2030", [{ starts: [["11:00", "1 time"], ["12:30", "45 min."]], signup: true }]]]), PERIOD);
    expect(calls.map((c) => c.url)).toEqual(["https://nationalmuseet.dk/kalender"]);
    expect(out).toMatchObject({ total: 2, complete: true, unreadable: 0, shownTo: "2031-01-20", allDay: [] });
    expect(out.events[0]).toEqual({
      id: "planted-tour-2030-12-22-1100",
      title: "Planted tour",
      date: "2030-12-22",
      time: "11:00",
      endTime: "12:00",
      venue: "Nationalmuseet",
      address: "Ny Vestergade 10, 1471 København K",
      area: "cph",
      types: ["Rundvisning"],
      signup: true,
      url: "https://nationalmuseet.dk/begivenheder/planted/planted-tour",
      description: "A planted text.",
    });
    expect(out.events[1]).toMatchObject({ id: "planted-tour-2030-12-22-1230", time: "12:30", endTime: "13:15" });
  });

  test("what is on all day is named once, and is no row", async () => {
    const all = { title: "Planted exhibition", allDay: true };
    const { out } = await run(page([["12/22/2030", [all]], ["12/23/2030", [all]]]), PERIOD);
    expect(out).toMatchObject({ events: [], allDay: ["Planted exhibition"], unreadable: 0, complete: true });
  });

  test("soonest first, only the period's, and --query searches the title, the type and the text", async () => {
    const body = page([["1/2/2031", [{ title: "B", starts: [["14:00"]], tags: ["Engelsk rundvisning"] }, { title: "A", url: "/begivenheder/a", starts: [["11:00"]] }]], ["1/3/2031", [{ starts: [["11:00"]] }]]]);
    const titles = async (a: Record<string, unknown>) => (await run(body, a)).out.events.map((e: any) => e.title);
    expect(await titles({ from: "2031-01-02" })).toEqual(["A", "B"]);
    expect(await titles({ ...PERIOD, query: "engelsk" })).toEqual(["B"]);
  });

  test("not complete: past what the page shows, before it, an unreadable entry, and the limit", async () => {
    const tour: E = { starts: [["11:00"]] };
    const body = page([["12/22/2030", [tour]]]);
    expect((await run(body, { ...PERIOD, to: "2031-01-21" })).out.complete).toBe(false);
    expect((await run(page([["12/22/2030", [tour]]], { hasMore: false }), { ...PERIOD, to: "2031-01-21" })).out.complete).toBe(true);
    expect((await run(body, { ...PERIOD, from: "2030-12-19" })).out.complete).toBe(false);
    expect((await run(page([["12/22/2030", [tour, { starts: [["Efter aftale"]] }, { title: "No start" }]]]), PERIOD)).out).toMatchObject({ total: 1, unreadable: 2, complete: false });
    expect((await run(page([["12/22/2030", [{ starts: [["11:00"], ["12:00"]] }]]]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
  });

  test("an empty calendar is an empty list; a page without its data, or without a calendar in it, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run("<!doctype html><html><body><p>New design</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(`<!doctype html><html><body><script id="__NUXT_DATA__">[{"data":1},{}]</script></body></html>`, PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([["22. december", [{}]]]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-02", to: "2030-12-01" }))).kind).toBe("input");
  });
});

test("helpers", () => {
  expect([dateOf("1/2/2031"), dateOf("13/1/2031")]).toEqual(["2031-01-02", null]);
  expect([endOf("11:00", "1 time"), endOf("11:00", "1,5 time"), endOf("11:00", "2 timer og 15 min."), endOf("11:00", null), endOf("23:30", "1 time")]).toEqual(["12:00", "12:30", "13:15", null, null]);
  // a value that points back at what holds it ends there
  expect(findObject([{ a: 1, b: 0 }, "x"], ["a", "b"])).toEqual({ a: "x", b: undefined });
  expect(findObject([{ a: 1 }], ["b"])).toBe(null);
});
