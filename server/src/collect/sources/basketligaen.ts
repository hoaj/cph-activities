/**
 * A home match of BC Copenhagen or Svendborg Rabbits in Basketligaen, the top men's league, from the league's own programme: the CLI has already left out the ones moved out of town. The price is not given; the club's ticket shop is the link.
 * Collected: home matches of BC Copenhagen and Svendborg Rabbits, play-offs included.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Basketligaen",
  row: (e) => ({ categories: ["Basketball"], url: e.ticketUrl ?? e.url ?? null }),
};
export default source;
