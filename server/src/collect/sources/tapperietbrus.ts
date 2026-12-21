/**
 * An event at Tapperiet BRUS, To Øl's brewpub at Guldbergsgade 29F on Nørrebro, from its own events calendar: DJ nights on Fridays and Saturdays (22-02, one row on the evening), beer days such as Baltic Porter Day, beer releases and the street party outdoors. The CLI already leaves out closing notices, the weeks-long Christmas menu and members-only sessions.
 * Collected: DJs and beer days at Tapperiet BRUS.
 */
import type { SourceDef } from "./source";

const BRUS_BEER = /(?<!\p{L})(?:beer|øl\p{L}*|\p{L}*porter|lager|hops?|brew\p{L}*|street party)(?!\p{L})/iu;

const source: SourceDef = {
  name: "Tapperiet BRUS",
  venue: "Tapperiet BRUS",
  row: (e) => {
    const text = `${e.title} ${e.description ?? ""}`;
    return {
      audience: ["voksne"],
      categories: /dj lineup/i.test(e.category ?? "") ? ["DJ"] : /quiz|bingo/i.test(`${e.category ?? ""} ${e.title}`) ? ["Quiz"] : BRUS_BEER.test(text) ? ["Øl"] : [],
      indoor: !/street party|gadefest/i.test(e.title),
    };
  },
};
export default source;
