/**
 * A saunagus at DGI Byen, in Saunahuset of Vandkulturhuset by the Central Station, from its booking list on Halbooking: the regular 40, 60 and 80 minute classes and the themed saunagus events (the New Year saunagus). The price is the drop-in one and includes entry to Vandkulturhuset; no membership is needed (members pay 50 kr. less), and a class only for members is left out in the CLI. DGI Byen sets the age limit at 16.
 * Collected: their saunagus, on Halbooking.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "DGI Byen",
  venue: "DGI Byen",
  row: (e) => ({ ageFrom: 16, categories: /gus/i.test(e.title) ? ["Saunagus"] : [] }),
};
export default source;
