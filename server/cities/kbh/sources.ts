/**
 * Copenhagen's sources: a new one is its file in src/collect/sources, its import and its line in ALL. The order is who
 * leads an event that several sources list (events/merge): the venue's own programme first, then the ticket sellers, then
 * the calendars. `at` and `only` (../city) say where a source that covers more than the city is asked.
 */
import { at } from "../city";
import kglteater from "../../src/collect/sources/kglteater";
import visitorservice from "../../src/collect/sources/visitorservice";
import culturebox from "../../src/collect/sources/culturebox";
import hangaren from "../../src/collect/sources/hangaren";
import vega from "../../src/collect/sources/vega";
import parken from "../../src/collect/sources/parken";
import rort from "../../src/collect/sources/rort";
import thepond from "../../src/collect/sources/thepond";
import icc from "../../src/collect/sources/icc";
import salsaacademy from "../../src/collect/sources/salsaacademy";
import jernbanecafeen from "../../src/collect/sources/jernbanecafeen";
import pylonen from "../../src/collect/sources/pylonen";
import rallys from "../../src/collect/sources/rallys";
import femoeren from "../../src/collect/sources/femoeren";
import ffi from "../../src/collect/sources/ffi";
import bellacenter from "../../src/collect/sources/bellacenter";
import bartof from "../../src/collect/sources/bartof";
import citizen from "../../src/collect/sources/citizen";
import dyremark from "../../src/collect/sources/dyremark";
import parkrun from "../../src/collect/sources/parkrun";
import sydhavnensvinbar from "../../src/collect/sources/sydhavnensvinbar";
import forelsketienfart from "../../src/collect/sources/forelsketienfart";
import mojo from "../../src/collect/sources/mojo";
import nationalmuseet from "../../src/collect/sources/nationalmuseet";
import rust from "../../src/collect/sources/rust";
import smk from "../../src/collect/sources/smk";
import knockknock from "../../src/collect/sources/knockknock";
import tivoli from "../../src/collect/sources/tivoli";
import rundetaarn from "../../src/collect/sources/rundetaarn";
import sjaellandsgadebad from "../../src/collect/sources/sjaellandsgadebad";
import centralhjornet from "../../src/collect/sources/centralhjornet";
import ungdomshuset from "../../src/collect/sources/ungdomshuset";
import stengade from "../../src/collect/sources/stengade";
import tapperietbrus from "../../src/collect/sources/tapperietbrus";
import dialektbar from "../../src/collect/sources/dialektbar";
import cafebopa from "../../src/collect/sources/cafebopa";
import kayakbar from "../../src/collect/sources/kayakbar";
import taphouse from "../../src/collect/sources/taphouse";
import dortheasbar from "../../src/collect/sources/dortheasbar";
import kellervenner from "../../src/collect/sources/kellervenner";
import kareten from "../../src/collect/sources/kareten";
import nordhus from "../../src/collect/sources/nordhus";
import yogo from "../../src/collect/sources/yogo";
import inipi from "../../src/collect/sources/inipi";
import pluginheatclub from "../../src/collect/sources/pluginheatclub";
import instagram from "../../src/collect/sources/instagram";
import frederiksbergbadene from "../../src/collect/sources/frederiksbergbadene";
import dgibyen from "../../src/collect/sources/dgibyen";
import kbhbadeklub from "../../src/collect/sources/kbhbadeklub";
import saunasvala from "../../src/collect/sources/saunasvala";
import luma from "../../src/collect/sources/luma";
import bodenhoffs from "../../src/collect/sources/bodenhoffs";
import amagerrecords from "../../src/collect/sources/amagerrecords";
import cafeen from "../../src/collect/sources/cafeen";
import quizforliv from "../../src/collect/sources/quizforliv";
import kappabar from "../../src/collect/sources/kappabar";
import theglobe from "../../src/collect/sources/theglobe";
import dac from "../../src/collect/sources/dac";
import designmuseum from "../../src/collect/sources/designmuseum";
import nordatlantens from "../../src/collect/sources/nordatlantens";
import vartov from "../../src/collect/sources/vartov";
import empirebio from "../../src/collect/sources/empirebio";
import tophaandbold from "../../src/collect/sources/tophaandbold";
import kbhallen from "../../src/collect/sources/kbhallen";
import facebook from "../../src/collect/sources/facebook";
import billetto from "../../src/collect/sources/billetto";
import teaterbilletter from "../../src/collect/sources/teaterbilletter";
import kulturkbh from "../../src/collect/sources/kulturkbh";
import cykom from "../../src/collect/sources/cykom";
import absalon from "../../src/collect/sources/absalon";
import swingshoes from "../../src/collect/sources/swingshoes";
import tangodk from "../../src/collect/sources/tangodk";
import salsavida from "../../src/collect/sources/salsavida";
import kultunaut from "../../src/collect/sources/kultunaut";
import migogkbh from "../../src/collect/sources/migogkbh";
import brugbyen from "../../src/collect/sources/brugbyen";
import loppemarkeder from "../../src/collect/sources/loppemarkeder";
import mato from "../../src/collect/sources/mato";
import polomaps from "../../src/collect/sources/polomaps";

const ALL = {
  // venues and organisers
  kglteater,
  visitorservice,
  culturebox,
  hangaren,
  vega,
  parken,
  rort,
  thepond,
  icc,
  salsaacademy,
  jernbanecafeen,
  pylonen,
  rallys,
  femoeren,
  ffi,
  bellacenter,
  bartof,
  citizen,
  dyremark,
  parkrun,
  sydhavnensvinbar,
  forelsketienfart,
  mojo,
  nationalmuseet,
  rust,
  smk,
  knockknock,
  tivoli,
  rundetaarn,
  sjaellandsgadebad,
  centralhjornet,
  ungdomshuset,
  stengade,
  tapperietbrus,
  dialektbar,
  cafebopa,
  kayakbar,
  taphouse,
  dortheasbar,
  kellervenner,
  kareten,
  nordhus,
  yogo,
  inipi,
  pluginheatclub,
  frederiksbergbadene,
  dgibyen,
  kbhbadeklub,
  saunasvala,
  luma,
  bodenhoffs,
  amagerrecords,
  cafeen,
  quizforliv,
  kappabar,
  theglobe,
  dac,
  designmuseum,
  nordatlantens,
  vartov,
  empirebio,
  tophaandbold,
  kbhallen,
  // the ticket sellers, and Facebook
  facebook,
  billetto,
  teaterbilletter,
  // calendars
  kulturkbh,
  cykom,
  absalon,
  swingshoes,
  tangodk,
  salsavida,
  kultunaut: at(kultunaut, "--area", "Kbh. og Frederiksberg"),
  migogkbh,
  brugbyen,
  loppemarkeder,
  mato,
  polomaps,
  instagram,
};
export default ALL;
