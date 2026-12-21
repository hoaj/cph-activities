/**
 * A showing at Nordatlantens Brygge, the house of Iceland, Greenland and the Faroe Islands, from its own calendar: an author evening in its salon NordOrd, a concert, a talk, a workshop, or a day of a festival (then mostly without a time). The kinds are read from the title and the teaser, the text's first line: the rest tells of books and people. Of "60 / 80 kr" the lower is the members' price; the row's price is the other.
 * Collected: Nordatlantens Brygge.
 */
import type { SourceDef } from "./source";

const NORDATLANTENS_KINDS: [RegExp, string][] = [
  [/koncert/i, "Koncert"], [/workshop/i, "Workshop"], [/film(?!instruktør)/i, "Film"], [/teater|monolog|forestilling/i, "Teater"],
  [/nordord|foredrag|samtale|forfatter|artist talk|oplæsning|oplæg/i, "Foredrag"],
];

const source: SourceDef = {
  name: "Nordatlantens Brygge",
  row: (e) => {
    const lead = `${e.title} ${(e.description ?? "").split("\n")[0]}`;
    const venue = e.venue ?? "Nordatlantens Brygge";
    return {
      venue, audience: /for børn|børnefamilie/i.test(lead) ? ["børn"] : [],
      categories: [...(/festival/i.test(e.category ?? "") ? ["Festival"] : []), ...NORDATLANTENS_KINDS.filter(([word]) => word.test(lead)).map(([, kind]) => kind)],
      // the light on the front of the house is seen from the quay
    indoor: /gavl|facade/i.test(lead) ? false : venue === "Nordatlantens Brygge" ? true : null,
    };
  },
};
export default source;
