/**
 * An improv comedy show of ICC – Improv Comedy Copenhagen, from its own shows page; the page states no price.
 * Collected: improv comedy shows of ICC – Improv Comedy Copenhagen.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "ICC Improv Comedy",
  row: () => ({ categories: ["Comedy", "Improv"] }),
};
export default source;
