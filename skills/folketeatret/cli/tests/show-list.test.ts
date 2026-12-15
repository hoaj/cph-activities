import { afterEach, beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Client } from "../src/runtime/call";
import showList from "../src/commands/show-list";
import { danishDate, toShows } from "../src/lib/shows";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const LIST = readFileSync(new URL("./fixtures/list-layout.html", import.meta.url), "utf8");
const CALENDAR = readFileSync(new URL("./fixtures/calendar-layout.html", import.meta.url), "utf8");
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

test.each([
  ["tir 15. dec 2026", "2026-12-15"],
  ["fre 5. mar 2027", "2027-03-05"],
  ["fre 14. maj 2027", "2027-05-14"],
  ["lør 2. okt 2027", "2027-10-02"],
  ["søn 19. sept. 2027", "2027-09-19"],
])("%s is %s", (s, date) => {
  expect(danishDate(s)).toBe(date);
});
test("a date in no Danish month, or no date, is none", () => {
  expect(danishDate("tue 15. may 2027")).toBeNull();
  expect(danishDate("i morgen")).toBeNull();
});

const run = async (pages: Record<string, () => Response>, production: string[]) => {
  const f = fakeFetch((req) => (pages[new URL(req.url).pathname] ?? (() => html("", 404)))());
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await showList.run((showList.args as any).parse({ production }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, paths: f.calls.map((c) => new URL(c.url).pathname) };
};

test("the list layout: only 'Udsolgt!' is sold out, though the red mark also means nearly sold out", async () => {
  const { out } = await run({ "/da/buyingflow/tickets/30513/": () => html(LIST) }, ["30513"]);
  expect(out.shows).toEqual([
    { productionId: "30513", showId: "85646", title: "Omgivet af idioter - En musikalsk arbejdspladskomedie", date: "2026-12-21", time: "19:30", soldOut: true, cancelled: false },
    { productionId: "30513", showId: "85647", title: "Omgivet af idioter - En musikalsk arbejdspladskomedie", date: "2026-12-22", time: "19:30", soldOut: false, cancelled: false },
  ]);
  expect(showList.output!.safeParse(out).success).toBe(true);
});

test("the calendar layout: the shows its script assigns, one page a production, each asked once", async () => {
  const { out, paths } = await run(
    { "/da/buyingflow/tickets/30513/": () => html(LIST), "/da/buyingflow/tickets/32622/": () => html(CALENDAR) },
    ["32622", "30513", "32622"],
  );
  expect(paths).toEqual(["/da/buyingflow/tickets/32622/", "/da/buyingflow/tickets/30513/"]);
  expect(out.shows.filter((s: any) => s.productionId === "32622")).toEqual([
    { productionId: "32622", showId: "99502", title: "Englene i sneen", date: "2026-12-16", time: "09:30", soldOut: true, cancelled: false },
    { productionId: "32622", showId: "99492", title: "Englene i sneen", date: "2026-12-18", time: "16:00", soldOut: false, cancelled: false },
    { productionId: "32622", showId: "99471", title: "Englene i sneen", date: "2026-12-19", time: "11:00", soldOut: false, cancelled: false },
  ]);
  expect(out.shows).toHaveLength(5);
});

test("a cancelled show in the calendar layout says so", () => {
  const e = { Id: 1, Name: "PLANTED", DateOfShowStandard: "2030-01-02", TimeOfShowString: "9:30", SoldOut: false, Cancelled: true };
  expect(toShows("7", { rows: [], events: [e] })).toEqual([{ productionId: "7", showId: "1", title: "PLANTED", date: "2030-01-02", time: "09:30", soldOut: false, cancelled: true }]);
});

test("a page with neither layout is Drift", async () => {
  const bare = '<html><body><div id="EventSelector"></div></body></html>';
  await expect(run({ "/da/buyingflow/tickets/30513/": () => html(bare) }, ["30513"])).rejects.toMatchObject({
    kind: "drift",
    fingerprint: "cph-activities:folketeatret:GET /da/buyingflow/tickets/{id}/:html:rows:no_layout",
  });
});

test("a production whose page sends you on to the theatre's site (none left on sale, or no such production) has no shows", async () => {
  const gone = () => new Response(null, { status: 302, headers: { location: "https://www.folketeatret.example/" } });
  const { out } = await run({ "/da/buyingflow/tickets/1/": gone, "/da/buyingflow/tickets/30513/": () => html(LIST) }, ["1", "30513"]);
  expect(out.shows.map((s: any) => s.productionId)).toEqual(["30513", "30513"]);
});

test("a production id that is no number is an input failure", () => {
  expect(() => (showList.args as any).parse({ production: ["omgivet"] })).toThrow();
  expect(() => (showList.args as any).parse({ production: [] })).toThrow();
});
