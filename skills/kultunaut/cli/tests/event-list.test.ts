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
const ENDS = { d: DAY, t: "Fre. 4. og lør. 5. dec. 2026 kl. 20, Huset", n: "Lør. 5. og søn. 6. dec. 2026 kl. 20, Huset", s: "Lør. 5. til man. 7. dec. 2026 kl. 20, Huset", o: ONGOING };
/** Pages of 12 rows, a letter (ENDS) for each kind of row: "d" a whole page, or 12 letters between spaces. */
function site12(pages: string, last = 12) {
  let id = 0;
  const list = pages.split(" ").flatMap((p) => (p.length === 12 && new Set(p).size > 1 ? [p] : [...p].map((c) => c.repeat(12))));
  return list.map((p, i) => [...p].slice(0, i === list.length - 1 ? last : 12).map((c) => card(String(++id), ENDS[c as keyof typeof ENDS])).join(""));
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
  test("reads a day past 30 pages and 200 rows, until a page of what ends later than the next day", async () => {
    const { out, requests } = await run(site12("d".repeat(40) + " " + "o".repeat(20)), args);
    expect(out).toMatchObject({ total: 480, complete: true });
    expect(out.events).toHaveLength(480);
    expect(requests).toBe(41);
  });
  test("what ends that day and began before is ongoing; two days from that day on are in, three are not, wherever the pages break", async () => {
    for (const mixed of ["dddttttnnnss", "dttnsooooooo", "dddddddddddn"]) {
      const { out } = await run(site12(`d ${mixed} ooo`), args);
      expect(out).toMatchObject({ total: 12 + [...mixed].filter((c) => c === "d" || c === "n").length, complete: true });
    }
  });
  test("pages of only ongoing rows that end by the next day do not stop it", async () => {
    const { out, requests } = await run(site12("dttttnoo"), args);
    expect(out).toMatchObject({ total: 24, complete: true });
    expect(requests).toBe(7);
  });
  for (const [what, pages] of [["an empty page", ["", ""]], ["a short page", site12("d", 11)], ["an empty first page", [] as string[]]] as const) {
    test(`a list that stops at ${what} before its ongoing rows is not complete`, async () => {
      const { out } = await run([...(what === "an empty first page" ? [] : site12("dd")), ...pages], args);
      expect(out.complete).toBe(false);
    });
  }
  test("a list that is no longer ordered by end date is not complete", async () => {
    expect((await run(site12("dndooo"), args)).out.complete).toBe(false);
  });
  test("one row whose text holds another date does not make it incomplete", async () => {
    for (const odd of ["Lør. 5. dec. 2026 kl. 10 (lukket 24. dec. 2026)", "Lør. 5. dec. 2026 kl. 10 (udsat fra 5. nov. 2026)"]) {
      const pages = site12("ddooo");
      pages[1] = card("900", odd) + pages[1]!.split("</div></div>").slice(0, 11).map((c) => c + "</div></div>").join("");
      const { out } = await run(pages, args);
      expect(out.complete).toBe(true);
      expect(out.total).toBeGreaterThanOrEqual(23);
    }
  });
  test("a list that has not ended after 120 pages is not complete", async () => {
    const { out, requests } = await run(site12("d".repeat(130)), args);
    expect(out.complete).toBe(false);
    expect(requests).toBe(120);
  });
  test("a row met twice (the list moved between two pages) is returned once", async () => {
    const pages = site12("dd", 5);
    const { out } = await run([pages[0]!, card("12", DAY) + pages[1]! + card("90", ONGOING).repeat(6), card("91", ONGOING).repeat(12)], args);
    expect(out).toMatchObject({ complete: true });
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
  test("a date that is none is the site's to judge, as before", async () => {
    expect((await run([], { from: "2026-13-01" })).out.events).toEqual([]);
  });
  test("without it, the limit is what it was", async () => {
    const { out, requests } = await run(site12("d".repeat(40)), { from: "2026-12-05" });
    expect(out.events).toHaveLength(40);
    expect(out.complete).toBe(false);
    expect(requests).toBe(4);
  });
});

describe("event list --area", () => {
  const AREAS = ["", "nearme", "Kbh. og Frederiksberg", "Frederiksberg-storkommune", "Fyn", "Svendborg-storkommune", "København K-postby|København V-postby", "Frederiksberg-postby"];
  async function ask(area?: string) {
    const f = fakeFetch((req) => new Response(`<!doctype html><html><body><select name="Genre"></select><select name="Area">${AREAS.map((a) => `<option value="${a}">x</option>`).join("")}</select><div id="nautcontent">${new URL(req.url).searchParams.get("startnr") === "1" ? card("1", DAY) : ""}</div></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } }));
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const out = (await eventList.run(eventList.args.parse({ from: "2026-12-05", ...(area !== undefined && { area }) }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} }).catch((e) => e)) as any;
    return { out, areas: f.calls.map((r) => new URL(r.url).searchParams.get("Area")) };
  }
  test("Copenhagen unless asked, with no request for the names", async () => {
    for (const area of [undefined, "Kbh. og Frederiksberg"]) {
      const { out, areas } = await ask(area);
      expect(areas).toEqual(["Kbh. og Frederiksberg"]);
      expect(out.events).toMatchObject([{ area: "cph" }]);
    }
  });
  test("KultuNaut's own name, or a municipality's plain name in any case", async () => {
    for (const area of ["Svendborg-storkommune", "svendborg"]) {
      const { out, areas } = await ask(area);
      expect(areas).toEqual(["Kbh. og Frederiksberg", "Svendborg-storkommune"]);
      expect(out.events).toMatchObject([{ area: "Svendborg-storkommune" }]);
    }
    expect((await ask("Frederiksberg")).areas[1]).toBe("Frederiksberg-storkommune");
  });
  test("an unknown one is refused with the names: the site would answer with all of Denmark", async () => {
    for (const area of ["Svenborg", "nearme"]) {
      const { out, areas } = await ask(area);
      expect(out).toBeInstanceOf(Failure);
      expect(out.kind).toBe("input");
      expect(out.message).toContain("Svendborg-storkommune");
      expect(areas).toHaveLength(1);
    }
  });
});
