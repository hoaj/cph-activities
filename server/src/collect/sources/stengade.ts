/**
 * An event at Spillestedet Stengade on Nørrebro, from the programme on its own front page: a concert, or a party or the free NATFEST DJ night in its bar. The venue's categories tell which; it states no prices, only "Free Entry" or a ticket link.
 * Collected: concerts and free DJ nights at Spillestedet Stengade.
 */
import type { SourceDef } from "./source";

const STENGADE_CONCERT = /^(?:concert|ekstra koncert|release party|showcase|live debut|reunion|jubilæum|battle of the bands|vinterjazz festival|first .*)$/i;

const STENGADE_PARTY = /^(?:club|dj'?s|christmas party|j-day)$/i;

const source: SourceDef = {
  name: "Stengade",
  venue: "Spillestedet Stengade",
  row: (e) => {
    const cats: string[] = e.categories ?? [];
    const concert = cats.some((c) => STENGADE_CONCERT.test(c));
    const party = cats.some((c) => STENGADE_PARTY.test(c)) || /^(?:natfest\b|dj\b)/i.test(e.title);
    return { categories: concert ? ["Koncert"] : party ? ["Natklub"] : [] };
  },
};
export default source;
