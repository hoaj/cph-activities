/**
 * An event at Parken from the stadium's own calendar: a match of F.C. København or another team, or a stadium concert.
 * Collected: matches and stadium concerts at Parken.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Parken",
  venue: "Parken",
  row: (e) => ({
    categories: /(?<!\p{L})(?:F\.?\s?C\.?|FCK)(?!\p{L})|landskamp|(?<!\p{L})Danmark\s*[-–]/iu.test(e.title) ? ["Fodbold"] : [], extra: e.cancelled ? { cancelled: true } : {},
    indoor: null,
  }),
};
export default source;
