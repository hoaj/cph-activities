/**
 * A public event at Bella Center Copenhagen in Ørestad from its own events page: fairs, festivals, sports and gaming events, one row per day of each, with no clock.
 * Collected: Bella Center's public fairs, festivals, sports and gaming events, one row per day; its trade events and congresses are left out.
 */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Bella Center",
  venue: "Bella Center Copenhagen",
  row: (e) => ({ extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) } }),
};
export default source;
