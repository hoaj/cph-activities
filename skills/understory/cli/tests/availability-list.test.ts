import { afterEach, beforeEach, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import availabilityList from "../src/commands/availability-list";
import { toSlots, type Upcoming } from "../src/lib/slots";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const COMPANY = "0123456789abcdef0123456789abcdef";
// planted values only
const time = (o: Partial<Upcoming["times"][number]> = {}): Upcoming["times"][number] => ({
  id: "exp-1", name: "PLANTED  JULEFROKOST ", time: "17:00", endTime: "02:00", availableSeats: { total: 0 }, totalSeats: { total: 100 }, displayPrice: 350, ...o,
});
const items: Upcoming[] = [
  { date: "2030-12-11", times: [time(), time({ id: "exp-2", name: "Yoga", time: "09:00", endTime: null, availableSeats: { total: 12 }, totalSeats: null, displayPrice: null })] },
  { date: "2030-12-12", times: [time({ availableSeats: { total: 3 } })] },
];

test("a slot per time, soonest first: sold out when no seat is left", () => {
  expect(toSlots(items, "2030-12-11", "2030-12-12")).toEqual([
    { experienceId: "exp-2", name: "Yoga", date: "2030-12-11", time: "09:00", endTime: null, seatsLeft: 12, seats: null, soldOut: false, priceDKK: null },
    { experienceId: "exp-1", name: "PLANTED JULEFROKOST", date: "2030-12-11", time: "17:00", endTime: "02:00", seatsLeft: 0, seats: 100, soldOut: true, priceDKK: 350 },
    { experienceId: "exp-1", name: "PLANTED JULEFROKOST", date: "2030-12-12", time: "17:00", endTime: "02:00", seatsLeft: 3, seats: 100, soldOut: false, priceDKK: 350 },
  ]);
  expect(toSlots(items, "2030-12-12", "2030-12-12")).toHaveLength(1);
});

const run = async (args: Record<string, unknown>) => {
  const f = fakeFetch(() => Response.json({ items }));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await availabilityList.run((availabilityList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, urls: f.calls.map((c) => new URL(c.url)) };
};

test("asks the company's times for the period, and only the experiences named", async () => {
  const { out, urls } = await run({ company: COMPANY, from: "2030-12-11", to: "2030-12-12", experience: ["exp-1", "exp-1", "exp-3"] });
  expect(urls[0]!.pathname).toBe(`/companies/${COMPANY}/upcoming`);
  expect(Object.fromEntries(urls[0]!.searchParams)).toMatchObject({ from: "2030-12-11", to: "2030-12-12", experienceIds: "exp-1,exp-3" });
  expect(out).toMatchObject({ company: COMPANY, total: 3, complete: true });
});
test("the limit cuts the list and says it is not whole", async () => {
  const { out } = await run({ company: COMPANY, from: "2030-12-11", to: "2030-12-12", limit: 1 });
  expect(out).toMatchObject({ total: 3, complete: false });
  expect(out.slots).toHaveLength(1);
});
test("a company id that is no Understory id, or --to before --from, is an input failure", async () => {
  expect(() => (availabilityList.args as any).parse({ company: "absalon" })).toThrow();
  await expect(run({ company: COMPANY, from: "2030-12-12", to: "2030-12-11" })).rejects.toMatchObject({ kind: "input" });
});
