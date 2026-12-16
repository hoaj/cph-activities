/** One visit asks a source once for all its dates and splits the answer by date (#299): that needs each normaliser to keep only the asked date. */
import { describe, expect, test } from "bun:test";
import { PER_DATE } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

describe("a visit's one answer, split by date", () => {
  test("every source's normaliser drops another date's event, or the source is in PER_DATE", () => {
    const other = { id: "x", title: "Planted", date: "2030-12-18", time: "20:00", startsAt: "2030-12-18T20:00:00", url: "https://example.org/x" };
    const keeps = SOURCES.filter((s) => {
      const normalise = (N as Record<string, unknown>)[s];
      return typeof normalise === "function" && normalise({ events: [other], shows: [other] }, "2030-12-17").length > 0;
    });
    expect(keeps.filter((s) => !PER_DATE.includes(s))).toEqual([]);
  });
});
