/**
 * An event at Nordhus, the culture house with a bar and long-table dinners in Nordhavn, from its own events list: a concert, a talk, folk dance, a workshop, a theme dinner or a walk from the house. The dinner beside an evening is not its price.
 * Collected: the programme of the culture house Nordhus.
 */
import type { SourceDef } from "./source";

/** The house's own categories, in the map's words; one it adds later keeps its own word. */
const NORDHUS_CATEGORY: Record<string, string> = { koncert: "Koncert", talk: "Foredrag", kreativ: "Workshop", workshop: "Workshop", "mad & drikke": "Mad og drikke", quiz: "Quiz", "dj & dans": "Dans" };

const NORDHUS_WALK = /^gå(?!\p{L})|gåtur/iu;

const source: SourceDef = {
  name: "Nordhus",
  venue: "Nordhus",
  row: (e) => {
    // a talk or a concert whose text speaks of a gåtur is no walk
    const walk = NORDHUS_WALK.test(e.title) || (!e.categories?.length && NORDHUS_WALK.test(e.description ?? ""));
    const categories = (e.categories ?? []).map((c: string) => {
      const word = c.trim().toLowerCase();
      if (word === "musik & fællesskab") return /dans/i.test(e.title) ? "Dans" : "Musik";
      return NORDHUS_CATEGORY[word] ?? word.charAt(0).toUpperCase() + word.slice(1);
    });
    return { categories: categories.length ? categories : walk ? ["Gåtur"] : [], indoor: !walk };
  },
};
export default source;
