/**
 * An event at Dorthea's Bar, the neighbourhood bar on Utterslev Torv in Nordvest, from its own ticket shop on pretix: quizzes, banko, speed dating, the book club with Møllegades Boghandel, crafts nights, and stalls on the square in December. A price is the ticket's (a quiz ticket is often the team's); several prices are a range in the text.
 * Collected: Dorthea's Bar's ticket shop.
 */
import { num, parsePrice } from "../normalise";
import type { SourceDef } from "./source";

const DORTHEA_KINDS: [RegExp, string][] = [
  [/quiz/i, "Quiz"], [/banko|bingo/i, "Banko"], [/speed\s?dating/i, "Dating"], [/bogklub/i, "Bogklub"], [/broderi|strik|hækl/i, "Håndarbejde"], [/jul på torvet|julemarked/i, "Julemarked"],
];

const source: SourceDef = {
  name: "Dorthea's Bar",
  venue: "Dorthea's Bar",
  row: (e) => {
    const p = parsePrice(e.priceText);
    return {
      priceMin: num(e.priceDKK) ?? p.min, priceMax: num(e.priceDKK) ?? p.max, audience: /speed\s?dating/i.test(e.title) ? ["voksne"] : [],
      categories: DORTHEA_KINDS.filter(([re]) => re.test(e.title)).map(([, c]) => c), indoor: !/på torvet/i.test(e.title),
    };
  },
};
export default source;
