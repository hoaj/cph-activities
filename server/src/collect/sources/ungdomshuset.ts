/**
 * An item in the calendar of Ungdomshuset, the user-run youth house on Dortheavej 61 in Nordvest: a punk or hardcore concert, a talk, a folk kitchen, a festival day, a demonstration that starts elsewhere. The house's own event type is the category; the weekly meetings and training are not in the calendar.
 * Collected: the concerts, talks and folk kitchens in Ungdomshuset's calendar; its weekly meetings and training are not in it.
 */
import { parsePrice } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Ungdomshuset",
  venue: "Ungdomshuset",
  row: (e) => {
    // two prices ("70 / 200 kr (valgfri)") give no priceDKK: the text has both
    const p = typeof e.priceDKK === "number" ? { min: e.priceDKK, max: e.priceDKK } : parsePrice(e.priceText);
    return {
      priceMin: p.min, priceMax: p.max, audience: /børn|famil/i.test(e.category ?? "") ? ["børn"] : [],
      categories: e.category ? [/^koncert/i.test(e.category) ? "Koncert" : e.category] : [], indoor: e.venue === "Ungdomshuset" ? true : null,
    };
  },
};
export default source;
