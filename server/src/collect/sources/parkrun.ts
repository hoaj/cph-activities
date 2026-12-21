/**
 * A parkrun in Copenhagen, from the event's own roster on parkrun.dk: a free, timed 5 km run or walk outdoors, at the event's point from parkrun's own map.
 * Collected: the free Saturday 5 km parkruns in Fælledparken, on Amager Fælled, in Amager Strandpark and on Damhusengen, from each event's roster on parkrun.dk, with its cancellations; the four events are a fixed list in the skill.
 */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "parkrun",
  row: (e) => ({
    point: e.point ?? null, priceText: "Gratis", priceMin: 0, priceMax: 0, free: true, categories: ["Løb"], indoor: false,
    extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) },
  }),
};
export default source;
