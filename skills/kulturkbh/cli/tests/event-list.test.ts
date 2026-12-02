import { afterEach, beforeEach, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const row = (o: Record<string, unknown>) => ({ date: "2030-12-04", t: "10:00", type: "udstilling", src: "planted", url: "/kilder/planted.html", title: "Gratis entré til Planted Museum", desc: "Kl. 10-17.", price: "Gratis", ...o });
const KILDER = `<!doctype html><html><body><div id="sources-grid">
<a class="source-card" href="/kilder/planted.html"><div class="source-card-name">Planted Museum</div><div class="source-card-addr">Planted Plads 2, 1213 København K</div></a>
<a class="source-card" href="/kilder/club.html"><div class="source-card-name">Planted Club</div><div class="source-card-addr"></div></a>
</div></body></html>`;
const run = async (rows: unknown[]) => {
  const f = fakeFetch((req) => (new URL(req.url).pathname === "/kilder.html" ? new Response(KILDER, { headers: { "content-type": "text/html; charset=utf-8" } }) : Response.json(rows)));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  return (await eventList.run(eventList.args.parse({ from: "2030-12-04" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
};

test("a row that says nothing of where it is, is at its source's house", async () => {
  const { events } = await run([row({}), row({ src: "club", title: "Planted Run" })]);
  expect(events[0]).toMatchObject({ venue: "Planted Museum", address: "Planted Plads 2, 1213 København K", postcode: "1213", area: "cph" });
  expect(events[1]).toMatchObject({ venue: "Planted Club", address: null, postcode: null });
});
test("a row's own place is kept, and only its postcode may come from the house", async () => {
  const { events } = await run([row({ location: "Planted Hal" }), row({ src: "nowhere", title: "Planted B" })]);
  expect(events[0]).toMatchObject({ venue: "Planted Hal", address: null, postcode: "1213" });
  expect(events[1]).toMatchObject({ venue: null, address: null });
});
