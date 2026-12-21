/**
 * An event at Vartov, Grundtvigsk Forum's house by Rådhuspladsen, from its own calendar: talks, salons, singing evenings, folk dance. The CLI already leaves out members' meetings and lecture series sold as one ticket. A price is that of one who is no member.
 * Collected: Vartov's talks, singing and folk dance; no members' meetings.
 */
import type { SourceDef } from "./source";

/** What an event at Vartov is, by its title: the first that fits. By its text the last, since a talk's text often names singing too. */
const VARTOV_KINDS: [string, RegExp][] = [
  ["Folkedans", /folkedans/i],
  ["Koncert", /koncert/i],
  ["Fællessang", /(?:fælles|fyraftens|maraton|morgen|sommer|jule)sang|sangaften|højskolehits|(?<!\p{L})kor(?!\p{L})/iu],
  ["Debat", /samtalesalon|debat(?!\p{L})|paneldebat/iu],
  ["Foredrag", /foredrag|forelæsning|(?<!\p{L})oplæg|introduktion til/iu],
];

const source: SourceDef = {
  name: "Vartov",
  venue: "Vartov",
  row: (e) => {
    const text = e.description ?? "";
    const kind = VARTOV_KINDS.find(([, re]) => re.test(e.title)) ?? VARTOV_KINDS.findLast(([, re]) => re.test(text));
    return { categories: kind ? [kind[0]] : [], indoor: /åben himmel|udendørs/i.test(text) ? null : true };
  },
};
export default source;
