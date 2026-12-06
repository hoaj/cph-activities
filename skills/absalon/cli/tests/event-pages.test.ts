import { describe, expect, test } from "bun:test";
import listEventPages from "../src/operations/listEventPages";
import { experienceIdsOf } from "../src/lib/events";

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
