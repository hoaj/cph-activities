/**
 * A showing at DAC, Dansk Arkitektur Center, from its own calendar: a tour, an AfterDAC or MorgenDAC evening or morning, the family workshop. "Gratis (når entréen er betalt)" is not free, since the entrance is paid: the price text says it. A city walk or a debate in another house is at that place.
 * Collected: Dansk Arkitektur Center's tours, talks, films and family workshop; exhibitions and what is for DAC Klub members only are left out.
 */
import type { SourceDef } from "./source";

const DAC_TOUR = /omvisning|rundvisning|guided (?:gallery |city )?tour|guidet tur/i;

const source: SourceDef = {
  name: "Dansk Arkitektur Center",
  venue: "Dansk Arkitektur Center",
  row: (e) => ({
    audience: e.category === "Børn og familie" ? ["børn"] : [],
    categories: DAC_TOUR.test(`${e.category ?? ""} ${e.title}`) ? ["Omvisning"] : /værksted/i.test(e.title) ? ["Åbent værksted"] : e.category === "MorgenDAC" || /(?<!\p{L})talk(?!\p{L})/iu.test(e.title) ? ["Talk"] : [],
    indoor: e.venue === "Dansk Arkitektur Center" ? true : null,
  }),
};
export default source;
