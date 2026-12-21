/**
 * An event of Folkekirken for Internationals (FFI), the Danish church's English-language congregation, from its calendar on kobenhavnsstift.dk: Sunday jazz services, babysalmesang, playroom, concerts and groups, at Eliaskirken, the Church Ship and other churches.
 * Collected: services, babysalmesang, playroom, concerts and groups of Folkekirken for Internationals, the Danish church's English-language congregation, from its calendar on kobenhavnsstift.dk, read through the Elfsight calendar widget's data service.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Folkekirken for Internationals",
  row: (e) => ({
    audience: (e.types ?? []).some((t: string) => /kids|famil/i.test(t)) ? ["børn"] : [], categories: e.types ?? [], indoor: e.address ? true : null,
  }),
};
export default source;
