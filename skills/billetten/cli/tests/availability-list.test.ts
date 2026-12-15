import { afterEach, beforeEach, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import availabilityList from "../src/commands/availability-list";
import { months, toShows, type CalendarShow } from "../src/lib/calendar";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

// planted values only
const show = (o: Partial<CalendarShow> = {}): CalendarShow => ({
  event_no: 100001, no: 1, event_name: "PLANTED  JULESHOW ", location_name: "Planted Scene", show_date: "2030-12-30 19:30:00", availability: "3", ...o,
});
const december = [
  show({ no: 2, show_date: "2030-12-31 14:00:00", availability: "1" }),
  show({ event_no: 100002, event_name: "Andet", location_name: "", show_date: "2030-12-30 14:00:00", availability: 2 }),
  show(),
  show({ no: 3, show_date: "2030-12-27 19:30:00" }),
];
const january = [show({ no: 4, show_date: "2031-01-02 19:30:00", availability: 1 }), show({ no: 5, show_date: "2031-01-09 19:30:00" })];

test("every month the period touches, without a leading zero", () => {
  expect(months("2030-12-28", "2031-01-03")).toEqual([{ year: "2030", month: "12" }, { year: "2031", month: "1" }]);
  expect(months("2030-03-01", "2030-03-31")).toEqual([{ year: "2030", month: "3" }]);
  expect(months("2030-11-30", "2031-02-01")).toHaveLength(4);
});

test("a row per show of the period, soonest first: availability 1 is sold out and 2 few left, as a string or a number", () => {
  expect(toShows([...december, ...january], "2030-12-28", "2031-01-03")).toEqual([
    { eventNo: 100002, showNo: 1, name: "Andet", venue: null, date: "2030-12-30", time: "14:00", soldOut: false, fewLeft: true },
    { eventNo: 100001, showNo: 1, name: "PLANTED JULESHOW", venue: "Planted Scene", date: "2030-12-30", time: "19:30", soldOut: false, fewLeft: false },
    { eventNo: 100001, showNo: 2, name: "PLANTED JULESHOW", venue: "Planted Scene", date: "2030-12-31", time: "14:00", soldOut: true, fewLeft: false },
    { eventNo: 100001, showNo: 4, name: "PLANTED JULESHOW", venue: "Planted Scene", date: "2031-01-02", time: "19:30", soldOut: true, fewLeft: false },
  ]);
});

const run = async (args: Record<string, unknown>) => {
  const f = fakeFetch((req) => Response.json({ status: 1, message: "ok", data: new URL(req.url).searchParams.get("month") === "12" ? december : january }));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await availabilityList.run((availabilityList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, urls: f.calls.map((c) => new URL(c.url)) };
};

test("a period over the new year asks both months' calendars", async () => {
  const { out, urls } = await run({ from: "2030-12-28", to: "2031-01-03" });
  expect(urls.map((u) => [u.pathname, Object.fromEntries(u.searchParams)])).toEqual([
    ["/basm/get-calendar", { year: "2030", month: "12", k: "second" }],
    ["/basm/get-calendar", { year: "2031", month: "1", k: "second" }],
  ]);
  expect(out).toMatchObject({ from: "2030-12-28", to: "2031-01-03", total: 4, complete: true });
  expect(availabilityList.output!.safeParse(out).success).toBe(true);
});
test("the limit cuts the list and says it is not whole", async () => {
  const { out } = await run({ from: "2030-12-28", to: "2031-01-03", limit: 1 });
  expect(out).toMatchObject({ total: 4, complete: false });
  expect(out.shows).toHaveLength(1);
});
test("--to before --from is an input failure", async () => {
  await expect(run({ from: "2030-12-12", to: "2030-12-11" })).rejects.toMatchObject({ kind: "input" });
});
