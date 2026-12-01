import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Failure } from "../src/runtime/envelope";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const DAY = "Lør. 5. dec. 2026 kl. 20, Huset";
const ONGOING = "Tir. 1. dec. til søn. 20. dec. 2026 kl. 10-17, Huset";
const card = (id: string, when: string) =>
  `<div class="product" data-arrnr="${id}"><a class="product-content" href="/perl/arrmore/type-nynaut?ArrNr=${id}"></a><span class="genre_cat">Musik</span><h3><strong>T${id}</strong></h3><div class="arr-description"><span>x</span></div><time>${when.replace(", Huset", "")}, <b>Huset</b></time></div>`;
/** A list of pages, "d" a page of the day's rows, "o" a page of ongoing ones, "m" one of both; ids count up. */
function site12(pages: string, last = 12) {
  let id = 0;
  return [...pages].map((p, i) => {
    const n = i === pages.length - 1 ? last : 12;
    return Array.from({ length: n }, (_, k) => card(String(++id), p === "d" || (p === "m" && k === 5) ? DAY : ONGOING)).join("");
  });
}
async function run(pages: string[], args: Record<string, unknown>) {
  const f = fakeFetch((req) => {
    const n = (Number(new URL(req.url).searchParams.get("startnr")) - 1) / 12;
    return new Response(`<!doctype html><html><body><select name="Genre"></select><div id="nautcontent">${pages[n] ?? ""}</div></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run(eventList.args.parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, requests: f.calls.length };
}

describe("event list --all", () => {
  const args = { from: "2026-12-05", all: true };
  test("reads a day past 30 pages and 200 rows", async () => {
    const { out, requests } = await run(site12("d".repeat(40), 3), args);
    expect(out).toMatchObject({ total: 39 * 12 + 3, complete: true });
    expect(out.events).toHaveLength(39 * 12 + 3);
    expect(requests).toBe(40);
  });
  test("stops at three pages in a row of ongoing rows only, and is complete", async () => {
    const { out, requests } = await run(site12("ddo" + "o".repeat(50)), args);
    expect(out).toMatchObject({ total: 24, complete: true });
    expect(requests).toBe(5);
  });
  test("one or two such pages do not stop it", async () => {
    const { out, requests } = await run(site12("doomooo" + "o".repeat(9)), args);
    expect(out).toMatchObject({ total: 13, complete: true });
    expect(requests).toBe(7);
  });
  test("a list that has not ended after 120 pages is not complete", async () => {
    const { out, requests } = await run(site12("d".repeat(130)), args);
    expect(out.complete).toBe(false);
    expect(requests).toBe(120);
  });
  test("a row met twice (the list moved between two pages) is returned once", async () => {
    const pages = site12("dd", 5);
    const { out } = await run([pages[0]!, card("12", DAY) + pages[1]!], args);
    expect(out.events.map((e: any) => e.id)).toHaveLength(17);
    expect(new Set(out.events.map((e: any) => e.id)).size).toBe(17);
  });
  for (const extra of [{ to: "2026-12-06" }, { includeOngoing: true }, { fromTime: "17:00" }, { toTime: "17:00" }]) {
    test(`is refused with ${JSON.stringify(extra)}`, async () => {
      const e = await run([], { ...args, ...extra }).catch((x) => x);
      expect(e).toBeInstanceOf(Failure);
      expect(e.kind).toBe("input");
    });
  }
  test("without it, the limit is what it was", async () => {
    const { out, requests } = await run(site12("d".repeat(40)), { from: "2026-12-05" });
    expect(out.events).toHaveLength(40);
    expect(out.complete).toBe(false);
    expect(requests).toBe(4);
  });
});
