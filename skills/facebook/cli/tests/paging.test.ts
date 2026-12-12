import { describe, expect, test } from "bun:test";
import { eventIdsIn, nextCursor, PAGINATION, withCursor } from "../src/lib/paging";
import listUpcomingEvents from "../src/operations/listUpcomingEvents";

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

describe("the scrolling waits for a slow page's first answer", () => {
  /** A tab whose HTML says whether more events follow, and whose first answer comes after `answerAt` ms of waiting. */
  async function scroll(more: boolean, answerAt: number): Promise<{ waited: number; answers: number }> {
    let waited = 0;
    let answers = 0;
    let onResponse = (_: unknown) => {};
    const page = {
      on: (_: string, f: typeof onResponse) => (onResponse = f),
      evaluate: async () => more,
      getByRole: () => ({ count: async () => 0 }),
      mouse: { move: async () => {}, wheel: async () => {} },
      waitForTimeout: async (ms: number) => {
        waited += ms;
        if (answers || waited < answerAt) return;
        answers++;
        onResponse({
          request: () => ({ headers: () => ({ "x-fb-friendly-name": PAGINATION }), postData: () => "variables=%7B%7D" }),
          text: async () => JSON.stringify({ page_info: { end_cursor: "end", has_next_page: false } }),
        });
        await Promise.resolve();
      },
    };
    await listUpcomingEvents.page!.steps!(page as never, () => answers, {} as never);
    return { waited, answers };
  }
  test("a tab that says more events follow, answered after 20 seconds", async () => {
    expect(await scroll(true, 20_000)).toEqual({ waited: 20_000, answers: 1 });
  });
  test("a tab with at most 8 events is left after 4 scrolls, and one that never answers after a minute", async () => {
    expect(await scroll(false, Infinity)).toEqual({ waited: 8_000, answers: 0 });
    expect(await scroll(true, Infinity)).toEqual({ waited: 60_000, answers: 0 });
  });
});
