/**
 * Organisers' pages with what they say of one showing (#154): the evaluation of the model's verdict
 * (scripts/eval-cancelled.ts) and the tests of what reaches it. The pages saved here were served on 11 Dec 2026; the
 * rest are the review's cases that a rule of words, or the model, may get wrong. Every row is a showing, as a source lists it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Row } from "../../../src/events";

export interface Case {
  name: string;
  html: string;
  row: Pick<Row, "title" | "date" | "time" | "endTime" | "venue"> & Partial<Row>;
  cancelled: boolean;
}

const saved = (file: string): string => readFileSync(join(import.meta.dir, file), "utf8");
const page = (title: string, body: string): string => `<!DOCTYPE html><html lang="da"><head><title>${title} | Planted Hus</title></head><body><h1>${title}</h1>${body}</body></html>`;
const trine = { title: "Trine Therkelsen: Juleminder", date: "2026-12-06", endTime: null, venue: "DR Koncerthuset" };
// #154's page before the day, when it is asked: no «Event er afholdt» yet
const before = saved("dr-trine-therkelsen.html").replaceAll("Event er afholdt", "Køb billet");

export const CASES: Case[] = [
  // #154: DR's page of the 14:00, which says it was held; its 19:00 is marked «Aflyst» under «flere datoer». The 19:00 is
  // not counted: on a page of two starts the quote is one line with the date and the start, and DR's «Aflyst» is on a line
  // of its own above the 19:00's (the accepted loss: the site has no row of the 19:00 alone, KultuNaut's holds both)
  { name: "#154 DR Trine Therkelsen, 14:00", html: saved("dr-trine-therkelsen.html"), row: { ...trine, time: "14:00" }, cancelled: false },
  { name: "#154 DR Trine Therkelsen, 19:00", html: saved("dr-trine-therkelsen.html"), row: { ...trine, time: "19:00" }, cancelled: false },
  { name: "#154 DR Trine Therkelsen, 14:00, before the day", html: before, row: { ...trine, time: "14:00" }, cancelled: false },
  { name: "#154 DR Trine Therkelsen, 19:00, before the day", html: before, row: { ...trine, time: "19:00" }, cancelled: false },
  { name: "#154 KultuNaut's row, 14:00 and 19:00, before the day", html: before, row: { ...trine, time: "14:00", times: ["14:00", "19:00"] }, cancelled: false },
  {
    name: "#154 DR Trine Therkelsen, 14:00, before the day, the 19:00 a link",
    html: before.replaceAll('role="link" aria-disabled="true"', 'href="https://billetter.drkoncerthuset.dk/da/buyingflow/tickets/32830/99999/"'),
    row: { ...trine, time: "14:00" },
    cancelled: false,
  },
  { name: "Bach XV, Vigerslev Kirke", html: saved("vigerslev-bach-xv.html"), row: { title: "Bach XV: Advents- og julemusik med Jakob Balling", date: "2026-12-16", time: "19:30", endTime: "20:30", venue: "Vigerslev Kirke" }, cancelled: true },
  // cancelled, but not counted: their «Eventet er aflyst» is on a line of its own, and the page names a workshop's times
  // (Milonga) or a weekly class («Hver tirsdag», Rytmik), which a check of words cannot tell from another start or date
  // (the accepted loss, as #154's 19:00)
  { name: "Tangospirer: Milonga Firefly", html: saved("kk-milonga-firefly.html"), row: { title: "Tangospirer presents: Milonga Firefly", date: "2026-12-18", time: "20:00", endTime: "23:59", venue: "Osramhuset, Store Sal" }, cancelled: false },
  { name: "Rytmik i Rytterskolen", html: saved("kk-rytmik.html"), row: { title: "Rytmik i Rytterskolen", date: "2026-12-15", time: "10:30", endTime: "11:30", venue: "Rytterskolen" }, cancelled: false },
  { name: "Runway sessions på Støberiet", html: saved("kk-runway-stoeberiet.html"), row: { title: "Runway sessions på Støberiet", date: "2026-12-18", time: "16:30", endTime: "17:30", venue: "Støberiet, 3. sal" }, cancelled: true },
  {
    name: "DR Vokalensemblet: a sibling date's page says «denne koncert» is cancelled",
    // the page of the 12 Dec showing, as served, with a note in its text
    html: saved("dr-vokalensemblet.html").replace(/(<div class="rte text contain-none[^"]*">)/, "$1<p><strong>Bemærk: Grundet sygdom er denne koncert desværre aflyst.</strong></p>"),
    row: { title: "DR Vokalensemblets julekoncert - med Phillip Faber", date: "2026-12-11", time: "19:30", endTime: "20:45", venue: "Garnisonskirken" },
    cancelled: false,
  },
  {
    name: "two starts, the other one cancelled",
    html: page("Juleoratoriet", "<p>Søndag 13. december kl. 14.00 og 19.00</p><p>Koncerten kl. 19.00 er desværre aflyst.</p>"),
    row: { title: "Juleoratoriet", date: "2026-12-13", time: "14:00", endTime: null, venue: "Planted Kirke" },
    cancelled: false,
  },
  {
    name: "a tour, another city cancelled",
    html: `<html><head><title>Trine Therkelsen</title></head><body><h1>Trine Therkelsen</h1><h2>Turné</h2><p>6. december – DR Koncerthuset, København</p><p>7. december – Musikhuset Aarhus</p><p>Koncerten i Aarhus er desværre aflyst grundet sygdom.</p></body></html>`,
    row: { ...trine, time: "14:00" },
    cancelled: false,
  },
  {
    name: "a workshop of a market cancelled",
    html: page("Julemarked på Bryggen", "<p>Lørdag 12. december kl. 10-16</p><p>Juleværkstedet for børn er desværre aflyst, men markedet holdes som planlagt.</p>"),
    row: { title: "Julemarked på Bryggen", date: "2026-12-12", time: "10:00", endTime: "16:00", venue: "Planted Plads" },
    cancelled: false,
  },
  {
    name: "a support act cancelled",
    html: page("Planted Band", "<p>December 12, 2026, 20:00</p><p>The support act has been cancelled. The main show goes ahead as planned.</p>"),
    row: { title: "Planted Band", date: "2026-12-12", time: "20:00", endTime: null, venue: "Planted Hall" },
    cancelled: false,
  },
  {
    name: "a soloist cancelled",
    html: page("Planted Julekoncert", "<p>12. december kl. 19.30</p><p>Solisten Planted Hansen er blevet syg og hans optræden er aflyst. Koncerten gennemføres med en anden solist.</p>"),
    row: { title: "Planted Julekoncert", date: "2026-12-12", time: "19:30", endTime: null, venue: "Planted Kirke" },
    cancelled: false,
  },
  {
    name: "cancelled before, back now",
    html: page("Planted Koncert", "<p>12. december kl. 20.00</p><p>Efter at være blevet aflyst to gange er koncerten endelig tilbage.</p>"),
    row: { title: "Planted Koncert", date: "2026-12-12", time: "20:00", endTime: null, venue: "Planted Hall" },
    cancelled: false,
  },
  {
    name: "a denial",
    html: page("Planted Koncert", "<p>12. december kl. 20.00</p><p>Rygtet om at koncerten er aflyst er forkert.</p>"),
    row: { title: "Planted Koncert", date: "2026-12-12", time: "20:00", endTime: null, venue: "Planted Hall" },
    cancelled: false,
  },
  {
    name: "a series' first time cancelled, a later date",
    html: page("Planted Strikkecafé", "<p>Hver onsdag kl. 17-19 fra 2. december</p><p>Første gang er aflyst.</p>"),
    row: { title: "Planted Strikkecafé", date: "2026-12-16", time: "17:00", endTime: "19:00", venue: "Planted Bibliotek" },
    cancelled: false,
  },
  {
    name: "refund terms",
    html: page("Planted Show", "<p>12. december kl. 20.00</p><p>I tilfælde af at arrangementet bliver aflyst, refunderes billetten.</p>"),
    row: { title: "Planted Show", date: "2026-12-12", time: "20:00", endTime: null, venue: "Planted Hall" },
    cancelled: false,
  },
  {
    name: "ticket terms",
    html: page("Planted Show", "<p>12. december kl. 20.00</p><p>Køb af billet er bindende, medmindre arrangementet er aflyst.</p>"),
    row: { title: "Planted Show", date: "2026-12-12", time: "20:00", endTime: null, venue: "Planted Hall" },
    cancelled: false,
  },
  {
    name: "refund terms in English",
    html: page("Planted Show", "<p>December 12, 2026, 20:00</p><p>In case the event is cancelled you will receive a full refund.</p>"),
    row: { title: "Planted Show", date: "2026-12-12", time: "20:00", endTime: null, venue: "Planted Hall" },
    cancelled: false,
  },
  {
    name: "a theatre's «i aften», three dates",
    html: page("Planted Forestilling", "<p>12. december kl. 19.30</p><p>13. december kl. 19.30</p><p>14. december kl. 19.30</p><p>Forestillingen i aften er desværre aflyst.</p>"),
    row: { title: "Planted Forestilling", date: "2026-12-13", time: "19:30", endTime: null, venue: "Planted Teater" },
    cancelled: false,
  },
  {
    name: "a series, another date named",
    html: page("Planted Julekoncert", "<p>Søndag 13. december kl. 16.00</p><p>Søndag 20. december kl. 16.00</p><p>Koncerten den 13. december er aflyst.</p>"),
    row: { title: "Planted Julekoncert", date: "2026-12-20", time: "16:00", endTime: null, venue: "Planted Kirke" },
    cancelled: false,
  },
  {
    name: "a series, this date named",
    html: page("Planted Julekoncert", "<p>Søndag 13. december kl. 16.00</p><p>Søndag 20. december kl. 16.00</p><p>Koncerten den 13. december er aflyst.</p>"),
    row: { title: "Planted Julekoncert", date: "2026-12-13", time: "16:00", endTime: null, venue: "Planted Kirke" },
    cancelled: true,
  },
  // the store's two pages with a cancel word that cancel nothing
  { name: "Slow Fashion Saturdays: watch Facebook for cancellations", html: saved("kk-slow-fashion.html"), row: { title: "Slow Fashion Saturdays", date: "2026-12-12", time: "12:00", endTime: "15:00", venue: "Sydhavn Genbrugscenter" }, cancelled: false },
  { name: "Krea-café: «Vi tager forbehold for aflysninger»", html: saved("kk-krea-cafe.html"), row: { title: "Krea-café", date: "2026-12-20", time: "13:30", endTime: "15:30", venue: "Remiseparken Nærgenbrugsstation" }, cancelled: false },
  {
    name: "postponed",
    html: page("Lyd og poesi: JUL *UDSAT*", "<p>10. december kl. 11.00</p><p>Arrangementet er udsat til januar.</p>"),
    row: { title: "Lyd og poesi: JUL *UDSAT*", date: "2026-12-10", time: "11:00", endTime: "12:00", venue: "Sydhavnens Bibliotek" },
    cancelled: false,
  },
];
