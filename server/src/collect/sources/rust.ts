/**
 * An event at RUST on Nørrebro, from the programme on its front page: a concert, the nightclub or a Latin night in its bar Conga; a concert it holds in another house is at that house.
 * Collected: the concerts, the nightclub and the Latin nights of RUST on Nørrebro, from the programme on its front page; its concerts in other houses are placed there.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "RUST",
  venue: "RUST",
  row: (e) => ({ categories: [/natklub/i.test(e.category ?? "") ? "Natklub" : "Koncert"], url: e.ticketUrl ?? e.url ?? null }),
};
export default source;
