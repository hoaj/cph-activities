/**
 * A CYKOM activity in Copenhagen or Frederiksberg: mostly free drop-in run-club runs, now and then a ride or a run with sauna; out of doors when it is a run or a ride.
 * Collected: the public activities on CYKOM in Copenhagen and Frederiksberg, mostly free drop-in run-club runs; read from its activity pages, never its API, which its robots.txt keeps robots out of.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "CYKOM",
  row: (e) => ({ categories: e.categories ?? [], indoor: e.sport === "running" || e.sport === "cycling" ? false : null }),
};
export default source;
