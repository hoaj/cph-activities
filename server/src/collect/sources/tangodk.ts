/**
 * A milonga or a practica in Copenhagen or Frederiksberg, from tango.dk's calendar: an evening's hours and place. The calendar's page gives no price: it stands behind the link.
 * Collected: tango.dk's milongas and practicas; the page gives no place, so the CLI keeps a table of them.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Tango.dk",
  row: (e) => ({ categories: ["Tango", e.kind === "practica" ? "Practica" : "Milonga"] }),
};
export default source;
