/**
 * Every source, one file each: its name, its command and how its rows become items. A new one is its file, its import and
 * its line in ALL. The order is who leads an event that several sources list (events/merge): the venue's own programme
 * first, then the ticket sellers, then the calendars.
 */
import kglteater from "./kglteater";
import visitorservice from "./visitorservice";
import culturebox from "./culturebox";
import hangaren from "./hangaren";
import vega from "./vega";
import parken from "./parken";
import rort from "./rort";
import thepond from "./thepond";
import icc from "./icc";
import salsaacademy from "./salsaacademy";
import jernbanecafeen from "./jernbanecafeen";
import pylonen from "./pylonen";
import rallys from "./rallys";
import femoeren from "./femoeren";
import ffi from "./ffi";
import bellacenter from "./bellacenter";
import bartof from "./bartof";
import citizen from "./citizen";
import dyremark from "./dyremark";
import parkrun from "./parkrun";
import sydhavnensvinbar from "./sydhavnensvinbar";
import forelsketienfart from "./forelsketienfart";
import mojo from "./mojo";
import nationalmuseet from "./nationalmuseet";
import rust from "./rust";
import smk from "./smk";
import knockknock from "./knockknock";
import tivoli from "./tivoli";
import rundetaarn from "./rundetaarn";
import sjaellandsgadebad from "./sjaellandsgadebad";
import centralhjornet from "./centralhjornet";
import ungdomshuset from "./ungdomshuset";
import stengade from "./stengade";
import tapperietbrus from "./tapperietbrus";
import dialektbar from "./dialektbar";
import cafebopa from "./cafebopa";
import kayakbar from "./kayakbar";
import taphouse from "./taphouse";
import dortheasbar from "./dortheasbar";
import kellervenner from "./kellervenner";
import kareten from "./kareten";
import nordhus from "./nordhus";
import yogo from "./yogo";
import inipi from "./inipi";
import pluginheatclub from "./pluginheatclub";
import instagram from "./instagram";
import frederiksbergbadene from "./frederiksbergbadene";
import dgibyen from "./dgibyen";
import kbhbadeklub from "./kbhbadeklub";
import saunasvala from "./saunasvala";
import luma from "./luma";
import bodenhoffs from "./bodenhoffs";
import amagerrecords from "./amagerrecords";
import cafeen from "./cafeen";
import quizforliv from "./quizforliv";
import kappabar from "./kappabar";
import theglobe from "./theglobe";
import dac from "./dac";
import designmuseum from "./designmuseum";
import nordatlantens from "./nordatlantens";
import vartov from "./vartov";
import empirebio from "./empirebio";
import tophaandbold from "./tophaandbold";
import kbhallen from "./kbhallen";
import facebook from "./facebook";
import billetto from "./billetto";
import teaterbilletter from "./teaterbilletter";
import kulturkbh from "./kulturkbh";
import cykom from "./cykom";
import absalon from "./absalon";
import swingshoes from "./swingshoes";
import tangodk from "./tangodk";
import salsavida from "./salsavida";
import kultunaut from "./kultunaut";
import migogkbh from "./migogkbh";
import brugbyen from "./brugbyen";
import loppemarkeder from "./loppemarkeder";
import mato from "./mato";
import polomaps from "./polomaps";
import type { Item, Source } from "../types";
import { toItems, type Raw, type SourceDef } from "./source";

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
  kultunaut,
  migogkbh,
  brugbyen,
  loppemarkeder,
  mato,
  polomaps,
  instagram,
};
export type SourceName = keyof typeof ALL;
export const SOURCE_DEFS: Record<SourceName, SourceDef> = ALL;
/** Every source, who leads first. */
export const SOURCES = Object.keys(ALL) as SourceName[];

/** A command's answer to the asked date's items. */
export const itemsOf = (source: Source, raw: Raw, date: string, ...more: unknown[]): Item[] => toItems(source, SOURCE_DEFS[source], raw, date, ...more);
