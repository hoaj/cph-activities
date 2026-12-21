/**
 * A showing at Designmuseum Danmark, from its own calendar: a Sunday tour, a talk, a workshop, a family day. A "gratis omvisning" is not free, since the entrance is paid: the price text says it.
 * Collected: tours, talks and workshops, not what needs an annual pass.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Designmuseum Danmark",
  venue: "Designmuseum Danmark",
  row: (e) => {
    const words = `${e.title} ${(e.tags ?? []).join(" ")}`;
    return {
      audience: /for-born|for-children|familie(?:værksted|omvisning|dag)/i.test(words) ? ["børn"] : [],
      categories: /omvisning|guided.tour/i.test(words) ? ["Omvisning"] : /værksted|workshop/i.test(words) ? ["Værksted"] : /(?<!\p{L})talk|foredrag|morgenformat/iu.test(words) ? ["Foredrag"] : [],
      // the garden, or the garden when the weather allows it
    indoor: /^(?:i )?museumshaven$/i.test(e.room ?? "") ? false : /museumshaven/i.test(e.room ?? "") ? null : true,
    };
  },
};
export default source;
