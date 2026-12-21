/**
 * An event on Luma in Copenhagen or Frederiksberg, from Luma's Copenhagen page and the calendars of Kani bakery, Dear World and Zoku Copenhagen: a free social run, a quiz or bar night, a meetup, a talk, a party. Luma gives the place's point and its own categories; one registers on the event's Luma page.
 * Collected: Luma's Copenhagen events, with the calendars of Kani, Dear World and Zoku.
 */
import { num } from "../normalise";
import type { SourceDef } from "./source";

const LUMA_RUN = /(?<!\p{L})(?:run club|runners|social run|løbeklub|nytårsløb|løb)(?!\p{L})/iu;

const source: SourceDef = {
  name: "Luma",
  row: (e) => {
    const own: string[] = (e.categories ?? []).filter((c: string) => c !== "Running");
    const run = (e.categories ?? []).includes("Running") || LUMA_RUN.test(e.title);
    return {
      point: e.point ?? null,
      // "79-800 kr.", "Fra 50 kr. (betal hvad du vil)", "Gratis eller op til 300 kr.": the lowest price is not the highest
    priceMax: /\d\s*-\s*\d|^Fra |op til/.test(e.priceText ?? "") ? null : num(e.priceDKK),
      categories: [...(run ? ["Løb"] : []), ...(/quiz/i.test(e.title) ? ["Quiz"] : []), ...own], indoor: run ? false : null,
    };
  },
};
export default source;
