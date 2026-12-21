/**
 * An event in Tivoli's own programme (/program/events): the fireworks, the illuminations on the lake, Santa's house, light installations; in the park, behind its paid entrance. One row a day, at its first start, the day's other starts in the text.
 * Collected: the events in Tivoli's own programme, such as the fireworks and the illuminations, one row a day at the first start; concerts and theatre there are not in it.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Tivoli",
  venue: "Tivoli",
  row: (e) => {
    const text = `${e.title} ${e.description ?? ""}`;
    return {
      audience: /julemand/i.test(e.title) ? ["børn"] : [],
      categories: /fyrværkeri/i.test(e.title) ? ["Fyrværkeri"] : /illumination|lysinstallation|lysspil|lysende|projektion/i.test(text) ? ["Lysshow"] : [],
      // Santa's house is a room; the rest is out in the park
    indoor: /(?<!\p{L})hus(?!\p{L})/iu.test(e.title),
    };
  },
};
export default source;
