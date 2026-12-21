/**
 * A concert or a jam at Mojo Blues Bar, from its own calendar. It links to the event's page there, which is where a sold-out one says so.
 * Collected: the concerts and jam nights of Mojo Blues Bar on Løngangstræde, from its calendar.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Mojo Blues Bar",
  venue: "Mojo Blues Bar",
  row: () => ({ categories: ["Koncert"] }),
};
export default source;
