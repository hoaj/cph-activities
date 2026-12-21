/**
 * A showing at Sjællandsgade Bad, the bath house an association runs on Nørrebro, from its ticket list on place2book: a saunagus (by its own word: Søndagsgus, Julegus, Metal-Gus), Midnatsbadet with gus all evening, the run club, croquis. The list gives no price and no text. A gus for women or for men is open to all of that group.
 * Collected: the saunagus sessions and events of Sjællandsgade Bad, from its ticket list on place2book.
 */
import type { SourceDef } from "./source";

const SJB_GUS = /gus(?:en)?(?!\p{L})|midnatsbad/iu;

const source: SourceDef = {
  name: "Sjællandsgade Bad",
  venue: "Sjællandsgade Bad",
  row: (e) => {
    const run = /run club|løb/i.test(e.title);
    return { categories: SJB_GUS.test(e.title) ? ["Saunagus"] : run ? ["Løb"] : [], indoor: !run };
  },
};
export default source;
