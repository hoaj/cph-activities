import { describe, expect, test } from "bun:test";
import { eventIdsIn, nextCursor, withCursor } from "../src/lib/paging";

describe("paging past the first load", () => {
  test("the next cursor is the last page_info that has a next page", () => {
    expect(nextCursor([{ data: { node: { pageItems: { page_info: { end_cursor: "c1", has_next_page: true } } } } }])).toBe("c1");
    expect(nextCursor([{ page_info: { end_cursor: "end", has_next_page: false } }])).toBeUndefined();
    expect(nextCursor([{ a: { end_cursor: "c1", has_next_page: true } }, { b: { end_cursor: "c2", has_next_page: true } }])).toBe("c2");
    expect(nextCursor([])).toBeUndefined();
  });
  test("the events of an answer are found by their type", () => {
    const docs = [{ data: { node: { pageItems: { edges: [{ node: { node: { __typename: "Event", id: "1" } } }, { node: { node: { __typename: "Event", id: "2" } } }] } } } }];
    expect(eventIdsIn(docs)).toEqual(["1", "2"]);
    expect(eventIdsIn([{ __typename: "User", id: "3" }])).toEqual([]);
  });
  test("the request is sent again with the cursor in its variables, the rest of the form as it was", () => {
    const body = new URLSearchParams({ doc_id: "42", variables: JSON.stringify({ count: 8, cursor: "c1", id: "x" }), lsd: "t" }).toString();
    const next = new URLSearchParams(withCursor(body, "c2")!);
    expect(JSON.parse(next.get("variables")!)).toEqual({ count: 8, cursor: "c2", id: "x" });
    expect(next.get("doc_id")).toBe("42");
    expect(next.get("lsd")).toBe("t");
    expect(withCursor("doc_id=42", "c2")).toBeUndefined();
    expect(withCursor("variables=not-json", "c2")).toBeUndefined();
  });
});
