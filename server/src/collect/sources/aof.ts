/**
 * A workshop, a guided tour, a city walk or a talk at AOF, the evening school, that is held once: one signs up and pays for that one time. AOF's courses of several meetings are not events, and the CLI leaves them out.
 * Collected: AOF's one-time workshops, tours, city walks and talks; no course of several meetings, nothing online.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "AOF",
  row: (e) => ({
    categories: [e.category, e.subCategory].filter(Boolean),
    // a tour ("Rundvisninger") may be of a building or of a district
    indoor: e.subCategory === "Byvandringer" ? false : e.category === "Oplev din by" ? null : true,
  }),
};
export default source;
