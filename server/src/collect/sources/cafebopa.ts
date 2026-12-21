/**
 * A named night at Café Bopa, the bistro bar on Bopa Plads (Østerbro), from its own events page: a DJ the café names with the genres, a band, or an evening of its own such as New Year's Eve. A night that ends after midnight stays on the date it begins.
 * Collected: the DJs Café Bopa names.
 */
import { hhmm } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Café Bopa",
  venue: "Café Bopa",
  row: (e) => {
    const time = hhmm(e.time);
    return {
      time, audience: time && time >= "21:00" ? ["voksne"] : [],
      categories: /(?<!\p{L})dj(?!\p{L})/iu.test(e.title) ? ["DJ"] : /nytår/i.test(e.title) ? ["Nytår"] : /(?<!\p{L})(?:live|koncert|band|trio|kvartet|orkester|orchestra)(?!\p{L})/iu.test(`${e.title} ${e.description ?? ""}`) ? ["Koncert"] : [],
    };
  },
};
export default source;
