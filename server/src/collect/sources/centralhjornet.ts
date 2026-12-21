/** The drag shows, revue afternoons and Christmas evenings on Centralhjørnet's calendar page. */
import type { SourceDef } from "./source";

/**
 * A show at Centralhjørnet, the gay bar in Kattesundet, from its own calendar page: drag shows, revue songs and
 * sing-along afternoons on its small stage, Christmas evenings, the daily draw of its Christmas package calendar and a
 * lunch; indoors, no tickets (a table is booked by mail, a lunch in the bar).
 */
const CH_DRAG = /(?<!\p{L})drag/iu;

const source: SourceDef = {
  name: "Centralhjørnet",
  venue: "Centralhjørnet",
  row: (e) => {
    const text = `${e.title} ${e.description ?? ""}`;
    const age = /fyldt (\d{2}) år/i.exec(text)?.[1];
    return {
      ageFrom: age ? Number(age) : null,
      categories: CH_DRAG.test(text) ? ["Dragshow"] : /revy/i.test(text) ? ["Revy"] : /pakkekalender|lodtrækning/i.test(text) ? ["Lodtrækning"] : /frokost/i.test(e.title) ? ["Frokost"] : [],
    };
  },
};
export default source;
