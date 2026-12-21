/**
 * A saunagus that guests can book at Københavns Badeklub's floating sauna at Fisketorvet, from the club's own activity list ("Guest gus"): led by a gusmaster, 130 kr. a person, at least 18 years old as the club's text says. The members' gus and the two-hour guest sauna slots are left out in the CLI.
 * Collected: Københavns Badeklub's guest gus; member gus and plain sauna slots are left out.
 */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Københavns Badeklub",
  venue: "Københavns Badeklub",
  row: (e) => ({
    ageFrom: 18, categories: ["Saunagus"],
    // the list never says which of the club's two saunas; the public one is at Fisketorvet. That guests may come is said, or the analysis takes a club's gus for members only
    extra: { ...describe(e.description ?? "Saunagus for gæster: alle over 18 kan købe billet, også uden medlemskab. Klubben har saunaer ved Fisketorvet og Islands Brygge og skriver ikke hvilken: se stedet, når du booker."), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
  }),
};
export default source;
