/**
 * An event a place or a guide announces on Instagram only, read by a model from the post's text and pictures: `url` is that post.
 * Collected: the posts of the accounts in skills/instagram/cli/src/lib/accounts.ts, chosen by hand; what the guide @cphevents lists at a place whose own programme is a source is left to that source.
 */
import type { SourceDef } from "./source";

/** Instagram accounts of places whose own programme is a source: the guide's line would only add a second row, without a start. */
const OWN_SOURCE = new Set(["absaloncph", "bruscph", "citizencomedyclub", "danisharchitecturecenter", "kayakbar", "kglteater", "loppemarkedibella", "smkmuseum", "taphousecph", "tivolicph", "vegacph"]);

const source: SourceDef = {
  name: "Instagram",
  keep: (e) => !OWN_SOURCE.has(e.account),
  row: () => ({ indoor: null }),
};
export default source;
