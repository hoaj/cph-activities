/**
 * An event at Rundetaarn, the Round Tower, from its own "Det sker" pages: a concert, a talk, or an evening the observatory on top is open (one row per evening). Indoors; "Inkluderet i entré" is not free, since the entrance is paid: the price text says it.
 * Collected: Rundetaarn's concerts, talks and observatory evenings, one row per evening; its exhibitions are not in it.
 */
import type { SourceDef } from "./source";

const RUNDETAARN_KIDS = /for børn|i børnehøjde|børnefamilie|familie(?:dag|workshop|forestilling)/i;

const source: SourceDef = {
  name: "Rundetaarn",
  venue: "Rundetaarn",
  row: (e) => ({ audience: RUNDETAARN_KIDS.test(`${e.title} ${e.description ?? ""}`) ? ["børn"] : [], categories: e.category ? [e.category] : [] }),
};
export default source;
