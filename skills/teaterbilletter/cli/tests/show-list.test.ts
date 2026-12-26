import { afterEach, beforeEach, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import showList from "../src/commands/show-list";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

// planted values only
const item = {
  eventNo: 100001, title: "PLANTED", slug: "planted", categoryName: "Skuespil", ticketOperator: { url: "https://billet.example/tickets/7/" },
  venue: { name: "Planted Scene", municipality: "Københavns Kommune" }, scheduledShows: [{ dateTime: "2030-12-16T13:00:00", type: "Almindelig åben" }],
};

test("each show names its production's eventNo, which Billetten's calendar uses too", async () => {
  const f = fakeFetch(() => Response.json({ pagination: { pageCount: 1 }, items: [item] }));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await showList.run((showList.args as any).parse({ from: "2030-12-16" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  expect(out.shows).toHaveLength(1);
  expect(out.shows[0]).toMatchObject({ eventNo: 100001, date: "2030-12-16", time: "14:00", bookingUrl: "https://billet.example/tickets/7/" });
});

test("--city: the shows of its municipality, or with --include-outside of all of Denmark", async () => {
  const at = (eventNo: number, municipality: string) => ({ ...item, eventNo, venue: { name: "Planted Scene", municipality } });
  const f = fakeFetch(() => Response.json({ pagination: { pageCount: 1 }, items: [item, at(100002, "Svendborg Kommune"), at(100003, "Odense Kommune")] }));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const of = async (args: object) => ((await showList.run((showList.args as any).parse({ from: "2030-12-16", ...args }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any).shows.map((s: any) => [s.eventNo, s.area]);
  expect(await of({})).toEqual([[100001, "kbh"]]);
  expect(await of({ city: "svendborg" })).toEqual([[100002, "svendborg"]]);
  expect(await of({ city: "svendborg", includeOutside: true })).toEqual([[100001, "outside"], [100002, "svendborg"], [100003, "outside"]]);
});
