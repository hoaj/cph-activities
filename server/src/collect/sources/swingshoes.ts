/**
 * A swing event in Copenhagen or Frederiksberg, from SwingShoes' calendar of every organiser: a social dance or a party, a concert or a jam, or a single workshop. The CLI leaves out what needs a membership.
 * Collected: SwingShoes' calendar of social swing dances; no courses, nothing that needs a membership.
 */
import { num } from "../normalise";
import type { SourceDef } from "./source";

const SWING_KIND: Record<string, string> = { dance: "Social dans", music: "Koncert", workshop: "Danseworkshop" };

const source: SourceDef = {
  name: "SwingShoes",
  row: (e) => ({
    point: e.point ?? null, priceMax: /^(?:from|fra)(?!\p{L})/iu.test(e.priceText ?? "") ? null : num(e.priceDKK),
    categories: [SWING_KIND[e.kind], ...(e.genres ?? [])].filter(Boolean) as string[],
    indoor: /(?<!\p{L})(?:outdoors?|open[- ]air|udendørs)(?!\p{L})/iu.test(`${e.title} ${e.description ?? ""}`) ? null : true,
  }),
};
export default source;
