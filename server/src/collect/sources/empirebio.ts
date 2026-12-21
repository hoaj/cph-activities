/**
 * A special event at the cinema Empire Bio on Nørrebro, from its own events page: a preview, a film club, a talk. `category` is the page's line above the title, which says what the evening is, so it leads the description. A babybio is a film for the parent, not for children. The page names no price.
 * Collected: Empire Bio's special evenings, not its ordinary programme.
 */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

/** An evening at Empire Bio that is a talk, a concert or a record played in the dark, by the cinema's own line above the title; anything else is a film. */
const EMPIRE_KIND = (category: string, title: string): string =>
  /pitchblack playback|albumpremiere/i.test(`${category} ${title}`) ? "Albumlytning"
  : /premiere|visning|film|movie|bio(?!g)/i.test(category) ? "Film"
  : /talk|bogklub|podcast|foredrag/i.test(category) ? "Foredrag"
  : /koncert/i.test(category) ? "Koncert" : "Film";

const source: SourceDef = {
  name: "Empire Bio",
  venue: "Empire Bio",
  row: (e) => ({
    audience: /børn|famil/i.test(e.category ?? "") ? ["børn"] : [], categories: [EMPIRE_KIND(e.category ?? "", e.title)], url: e.ticketUrl ?? e.url ?? null,
    extra: { ...describe(e.category ? `${e.category}:` : null, e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
  }),
};
export default source;
