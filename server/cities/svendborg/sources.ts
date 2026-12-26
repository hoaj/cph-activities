/**
 * Svendborg's sources. The order is who leads an event that several sources list (events/merge): the venue's own programme
 * first, then the ticket sellers, then the calendars.
 *
 * Not Billetto: its site asks a second browser from the server for a captcha, and all it had here was a museum's day ticket
 * (December 2026).
 */
import aof from "../../src/collect/sources/aof";
import basketligaen from "../../src/collect/sources/basketligaen";
import cykom from "../../src/collect/sources/cykom";
import facebook from "../../src/collect/sources/facebook";
import instagram from "../../src/collect/sources/instagram";
import kammerateriet from "../../src/collect/sources/kammerateriet";
import kultunaut from "../../src/collect/sources/kultunaut";
import loppemarkeder from "../../src/collect/sources/loppemarkeder";
import quizforliv from "../../src/collect/sources/quizforliv";
import sundbryg from "../../src/collect/sources/sundbryg";
import svendborgfolkeuni from "../../src/collect/sources/svendborgfolkeuni";
import swingshoes from "../../src/collect/sources/swingshoes";
import sydfynskalenderen from "../../src/collect/sources/sydfynskalenderen";
import teaterbilletter from "../../src/collect/sources/teaterbilletter";
import tophaandbold from "../../src/collect/sources/tophaandbold";
import yogo from "../../src/collect/sources/yogo";

const ALL = {
  // venues and organisers
  kammerateriet,
  sundbryg,
  svendborgfolkeuni,
  yogo,
  quizforliv,
  tophaandbold,
  basketligaen,
  facebook,
  // ticket sellers
  teaterbilletter,
  // calendars
  cykom,
  swingshoes,
  kultunaut,
  loppemarkeder,
  aof,
  // after the rest: its titles are written in capitals
  sydfynskalenderen,
  // read by a model
  instagram,
};
export default ALL;
