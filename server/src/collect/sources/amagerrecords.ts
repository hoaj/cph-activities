/**
 * An event at Amager Records, the second-hand record shop with a café and bar on Amagerbrogade, from its ticket list on place2book: a small concert in the shop, often jazz, by its title and the act's own text. The price is the ticket's before place2book's fee, which the price text names.
 * Collected: concerts at Amager Records.
 */
import type { SourceDef } from "./source";

const AMAGERRECORDS_MUSIC = /koncert|musik|jazz|sang|band|trio|kvartet|kvintet|duo|groove/i;

const source: SourceDef = {
  name: "Amager Records",
  venue: "Amager Records",
  row: (e) => ({ categories: AMAGERRECORDS_MUSIC.test(`${e.title} ${e.description ?? ""}`) ? ["Koncert"] : [] }),
};
export default source;
