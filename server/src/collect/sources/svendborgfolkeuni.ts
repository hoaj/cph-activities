/**
 * A talk of Folkeuniversitetet i Svendborg, by itself or with a local association, or one streamed live from Aarhus Universitet to its hall.
 * Collected: the season's talks from the list on its front page, and each talk's own page for the place and the price.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Folkeuniversitetet i Svendborg",
  row: () => ({ categories: ["Foredrag"] }),
};
export default source;
