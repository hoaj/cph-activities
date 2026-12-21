/** One visit asks a source once for all its dates and splits the answer by date (#299): that needs each source to keep only the asked date. */
import { describe, expect, test } from "bun:test";
import { itemsOf, SOURCE_DEFS } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

describe("a visit's one answer, split by date", () => {
  test("every source's items drop another date's event, or the source is asked date by date", () => {
    const other = { id: "x", title: "Planted", date: "2030-12-18", time: "20:00", startsAt: "2030-12-18T20:00:00", url: "https://example.org/x" };
    const keeps = SOURCES.filter((s) => itemsOf(s, { events: [other], shows: [other] }, "2030-12-17").length > 0);
    expect(keeps.filter((s) => !SOURCE_DEFS[s].perDate)).toEqual([]);
  });
});
