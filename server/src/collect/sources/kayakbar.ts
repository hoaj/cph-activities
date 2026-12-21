/**
 * An event at Kayak Bar, the harbour bar under Knippelsbro, from its own events list: concerts, DJ nights, music bingo, board games, Lucia i Kayak on the canals. An event with no price says nothing about it: free stays null.
 * Collected: Kayak Bar's harbour events.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Kayak Bar",
  venue: "Kayak Bar",
  row: (e) => {
    const t = e.title ?? "";
    const category = /koncert|jazzfestival/i.test(t) ? "Koncert" : /\bdj\b|disco/i.test(t) ? "DJ" : /bingo/i.test(t) ? "Bingo" : /brætspil/i.test(t) ? "Brætspil" : /lucia/i.test(t) ? "Lucia" : null;
    return {
      // Lucia i Kayak is on the canals; DJ nights can be on the quay in summer
    categories: category ? [category] : [],
      indoor: category === "Lucia" ? false : category === "DJ" || !category ? null : true,
    };
  },
};
export default source;
