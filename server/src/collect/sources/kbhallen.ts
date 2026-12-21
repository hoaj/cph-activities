/**
 * An event at K.B. Hallen on Frederiksberg, from its own calendar, which names no kind and no price: sport by the words of its title and the line under it (a band's text may name a sport), concerts by those of its text too; a show or a comedian is left to the analysis.
 * Collected: K.B. Hallen.
 */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

const KBHALLEN_SPORT = /(?<!\p{L})(?:mma|darts?|boksning|kickboks(?:ning|ing)|kampsport|håndbold|basket(?:ball)?|badminton|e-?sport)(?!\p{L})/iu;

const KBHALLEN_CONCERT = /(?<!\p{L})(?:\p{L}*koncert(?:en|er|erne)?|concert)(?!\p{L})/iu;

const source: SourceDef = {
  name: "K.B. Hallen",
  venue: "K.B. Hallen",
  row: (e) => {
    const name = `${e.title} ${e.subtitle ?? ""}`;
    return {
      categories: KBHALLEN_SPORT.test(name) ? ["Sport"] : KBHALLEN_CONCERT.test(`${name} ${e.description ?? ""}`) ? ["Koncert"] : [],
      extra: { ...describe(e.subtitle, e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
    };
  },
};
export default source;
