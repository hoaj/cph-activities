/**
 * An event at Bartof Café on Nordre Fasanvej, Frederiksberg, from its own programme: the weekly stand-up open mic and concerts.
 * Collected: the free weekly stand-up open mic and the concerts of Bartof Café on Nordre Fasanvej, Frederiksberg, from the programme on its front page.
 */
import type { SourceDef } from "./source";

const BARTOF_COMEDY = /(?<!\p{L})(?:stand[\s-]?up|open[\s-]?mic|comedy[\s-]?show)(?!\p{L})/iu;

const BARTOF_MUSIC = /(?<!\p{L})(?:\p{L}*koncert\p{L}*|concerts?|\p{L}*jazz\p{L}*|blues|live|band|trio|duo|kvartet|quartet|kvintet|quintet|soul|funk|swing|americana|roots|folk|vokal|vocal|musik|music)(?!\p{L})/iu;

const source: SourceDef = {
  name: "Bartof Café",
  venue: "Bartof Café",
  row: (e) => ({
    categories: BARTOF_COMEDY.test(e.title) ? ["Comedy"] : BARTOF_MUSIC.test(`${e.title} ${e.description ?? ""}`) ? ["Koncert"] : [], url: e.ticketUrl ?? e.url ?? null,
  }),
};
export default source;
