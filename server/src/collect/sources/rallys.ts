/**
 * An event at Rallys, the café and craft beer bar in Sydhavnen, from the events list on rallys.dk: mostly its monthly pub quiz and tap takeovers.
 * Collected: the monthly pub quiz, tap takeovers and other events of Rallys, the café and craft beer bar in Sydhavnen; read from Chrome, since its host's firewall refuses plain requests.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Rallys",
  venue: "Rallys",
  fromChrome: true,
  row: (e) => ({ categories: /quiz/i.test(e.title) ? ["Quiz"] : [], indoor: e.address ? true : null }),
};
export default source;
