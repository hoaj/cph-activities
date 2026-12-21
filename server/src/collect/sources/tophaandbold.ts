/**
 * A home match of København Håndbold or Ajax København, from the league's own programme: the CLI has already left out the ones moved out of town. The price is not given; the club's ticket shop is the link when it has one.
 * Collected: home matches of København Håndbold and Ajax København.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Tophåndbold",
  row: (e) => ({ categories: ["Håndbold"], url: e.ticketUrl ?? e.url ?? null }),
};
export default source;
