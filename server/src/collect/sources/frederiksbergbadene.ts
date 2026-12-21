/**
 * A Gus-gus-gus session in Frederiksberg Kurbad at Frederiksberg Svømmehal, from Frederiksberg Badene's own booking list on Halbooking: 65 minutes in the spa bath with three saunagus, a single ticket bought online. From 16 years, as the baths' page about it says. The CLI already leaves out sessions only for members.
 * Collected: their saunagus, on Halbooking.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Frederiksberg Badene",
  venue: "Frederiksberg Svømmehal",
  row: (e) => {
    const gus = /gus(?!\p{L})/iu.test(e.title);
    return { ageFrom: gus ? 16 : null, categories: gus ? ["Saunagus"] : [] };
  },
};
export default source;
