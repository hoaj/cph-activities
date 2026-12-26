/**
 * A session at Plugin Heat Club (Sydhavn, Amager, 1 Hotel in Krystalgade) with a single ticket, from its Mariana Tek booking system: a saunagus of 75 minutes led by a facilitator, calm (Deep), hot (Peak) or a sober party (Club); now and then a kids' sauna, breathwork or an event.
 * Collected: the public sessions of Plugin Heat Club in Sydhavn, on Amager and at 1 Hotel.
 */
import type { SourceDef } from "./source";

/** Its gus are named by the mood only ("Deep Session", "Club in Danish - Techno"): say what they are. */
const MOOD = /(?<!\p{L})(?:deep|peak|club)(?!\p{L})/iu;
const GUS = /sauna ?gus/i;

const source: SourceDef = {
  name: "Plugin Heat Club",
  row: (e) => ({
    title: MOOD.test(e.title) && !GUS.test(e.title) ? `Saunagus: ${e.title}` : e.title,
    categories: MOOD.test(e.title) || GUS.test(`${e.title} ${e.description ?? ""}`) ? ["Saunagus"] : /sauna/i.test(e.title) ? ["Sauna"] : [],
    audience: /(?<!\p{L})kids(?!\p{L})/iu.test(e.title) ? ["børn", "familie"] : [],
  }),
};
export default source;
