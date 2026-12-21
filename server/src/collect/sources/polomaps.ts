/**
 * An event Polomaps picks in Copenhagen from a venue's Instagram post: `url` is that post (or the account), never polomaps.com. No price; the point is the venue's, from Polomaps' guide.
 * Collected: events from the Instagram feeds of the places in its guide; its 19:00 is a guess and shown as no start; VEGA, Absalon, Det Kgl. Teater and Taphouse are left to their own sources.
 */
import type { SourceDef } from "./source";

/** Instagram accounts of venues whose own programme is a source: Polomaps' reading of their posts would only add a second row with a worse start. */
const OWN_SOURCE = new Set(["absaloncph", "vegacph", "kglteater", "taphousecph"]);

const source: SourceDef = {
  name: "Polomaps",
  keep: (e) => !OWN_SOURCE.has(e.account),
  // Polomaps' "other" and "special" say nothing
  row: (e) => ({ categories: (e.categories ?? []).filter((c: string) => c !== "other" && c !== "special"), indoor: null }),
};
export default source;
