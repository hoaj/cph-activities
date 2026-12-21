/**
 * One start of a guided tour at Nationalmuseet, from its own calendar, which states no price; what is on all day there (exhibitions, the daily family games) is no row.
 * Collected: the guided tours at Nationalmuseet, one row per start, from its calendar; what is on all day there, such as its exhibitions, is left out.
 */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Nationalmuseet",
  venue: "Nationalmuseet",
  command: (date) => ["event", "list", "--from", date, "--to", date, "--limit", "300"],
  row: (e) => ({
    audience: (e.types ?? []).some((t: string) => /famili|børn/i.test(t)) ? ["børn"] : [], categories: e.types ?? [], extra: { ...describe(e.description), onSale: null },
  }),
};
export default source;
