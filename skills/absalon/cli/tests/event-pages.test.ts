import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import eventList from "../src/commands/event-list";
import listEventPages from "../src/operations/listEventPages";
import { experienceIdsOf } from "../src/lib/events";
import { Client } from "../src/runtime/call";
import site from "../src/site";
import { fakeFetch, html, json, makeDeps, tempHome } from "./helpers";

// planted values only
describe("experienceIdsOf", () => {
  test("the ids of each booking widget, in order, once each", () => {
    const html = `<p>x</p><div class="understory-availability-widget" data-experience-ids="a1, b2"></div><div data-experience-ids='b2,c3'></div>`;
    expect(experienceIdsOf(html)).toEqual(["a1", "b2", "c3"]);
  });
  test("a post without a widget, or with an empty one, has none", () => {
    expect(experienceIdsOf("<p>Mød op</p>")).toEqual([]);
    expect(experienceIdsOf(`<div data-experience-ids=""></div>`)).toEqual([]);
  });
});

describe("GET /wp-json/wp/v2/cpt_event response", () => {
  test("each post's experience ids", () => {
    const r = listEventPages.response.parse([{ id: 7, content: { rendered: `<div data-experience-ids="a1"></div>`, protected: false } }]);
    expect(r).toEqual([{ postId: 7, experienceIds: ["a1"] }]);
  });
  test("a post without content is Drift, not a post without a widget", () => {
    expect(listEventPages.response.safeParse([{ id: 7 }]).success).toBe(false);
  });
  test("at most 100 ids are asked for", () => {
    expect(listEventPages.variables.safeParse({ include: Array.from({ length: 101 }, (_, i) => i + 1).join(",") }).success).toBe(false);
    expect(listEventPages.variables.safeParse({ include: "1,2" }).success).toBe(true);
  });
});

describe("event list: experienceIds", () => {
  let home: ReturnType<typeof tempHome>;
  beforeEach(() => (home = tempHome()));
  afterEach(() => home.cleanup());

  test("asks WordPress for the posts 100 at a time and gives each occurrence its post's ids", async () => {
    const D = "2030-12-11";
    const calendar = Array.from({ length: 150 }, (_, i) => ({ title: `PLANTED ${i}`, start: `${D}T10:00:00`, end: `${D}T11:00:00`, details: "", permalink: `https://absaloncph.dk/begivenhed/${i}/`, postId: i + 1, classNames: [] }));
    const f = fakeFetch((r) => {
      const u = new URL(r.url);
      if (u.pathname.startsWith("/wp-json/")) return json(u.searchParams.get("include")!.split(",").map((id) => ({ id: Number(id), content: { rendered: Number(id) === 150 ? "" : `<div data-experience-ids="x${id}"></div>` } })));
      return html(`<html><body><script>let piecalAJAX = {}; recurringEvents = ${JSON.stringify(calendar)};</script></body></html>`);
    });
    const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
    const out = (await eventList.run((eventList.args as any).parse({ from: D, limit: 300 }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
    const asked = f.calls.filter((r) => r.url.includes("/wp-json/")).map((r) => new URL(r.url).searchParams.get("include")!.split(",").length);
    expect(asked).toEqual([100, 50]);
    expect(out.events).toHaveLength(150);
    expect(out.events.every((e: any) => !("postId" in e))).toBe(true);
    const ids = Object.fromEntries(out.events.map((e: any) => [e.title, e.experienceIds]));
    expect([ids["PLANTED 0"], ids["PLANTED 120"], ids["PLANTED 149"]]).toEqual([["x1"], ["x121"], []]);
  });
});
