/**
 * A salsa social, matinée or workshop from Copenhagen Salsa Academy's own calendar, at the school unless the event says otherwise.
 * Collected: salsa socials, matinées and workshops at Copenhagen Salsa Academy.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Copenhagen Salsa Academy",
  venue: "Copenhagen Salsa Academy",
  row: (e) => ({ audience: /(?<!\p{L})(?:kids|børn)(?!\p{L})/iu.test(e.title) ? ["børn"] : [], categories: ["Dans"], url: e.ticketUrl ?? e.url ?? null }),
};
export default source;
