/**
 * A ticketed event at Restaurant Kareten on Amager or its cellar bar Kellervenner, from the restaurant's own calendar: a stand-up night, a bingo night, a dinner with a programme (Burns Night, Christmas Eve, New Year's Eve). The price is only there when the event's text states it; the event's page links to the shop.
 * Collected: the events of Restaurant Kareten and its cellar bar.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Kareten",
  venue: "Restaurant Kareten",
  row: (e) => ({
    audience: /dildo|\b18\s*\+|kun for voksne/i.test(`${e.title} ${e.description ?? ""}`) ? ["voksne"] : [],
    categories: e.category && !/^andet$/i.test(e.category) ? [e.category] : [], url: e.url ?? e.ticketUrl ?? null,
  }),
};
export default source;
