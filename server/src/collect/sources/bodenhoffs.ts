/**
 * An event of Bodenhoffs Bageri, from the season's calendar on its own events page: a social run from one of its shops, a saunagus at SaunaYard, a baking course, a Krummeklub event for children, the knitting club. A price is per person, paid per time.
 * Collected: Bodenhoffs Bageri's runs, saunagus and baking.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Bodenhoffs Bageri",
  venue: "Bodenhoff",
  row: (e) => {
    const kind = `${e.category ?? ""} ${e.title}`;
    const run = !/saunagus/i.test(kind) && /(?<!for)løb/i.test(kind);
    return {
      audience: /krummeklub/i.test(kind) ? ["børn"] : [],
      categories: /saunagus/i.test(kind) ? ["Saunagus"] : run ? ["Løb"] : /kursus|krummeklub/i.test(kind) ? ["Kursus"] : /strikkeklub/i.test(kind) ? ["Strikkeklub"] : [],
      indoor: !run,
    };
  },
};
export default source;
