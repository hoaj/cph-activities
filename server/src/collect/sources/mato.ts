/**
 * An event MATO (ma.to) collects in Copenhagen from a venue's or organiser's Instagram post: `url` is that post (or the account), never ma.to. Categories are MATO's own words.
 * Collected: events MATO collects from Instagram posts: every link goes to the post, never to ma.to.
 */
import type { SourceDef } from "./source";

const MATO_INDOOR = new Set(["Film", "Performing Arts", "Comedy", "Talks", "Workshops"]);

const source: SourceDef = {
  name: "MATO",
  perDate: true,
  row: (e) => {
    const categories: string[] = e.categories ?? [];
    return { audience: categories.includes("Kids") ? ["børn"] : [], categories, indoor: categories.some((c) => MATO_INDOOR.has(c)) ? true : null };
  },
};
export default source;
