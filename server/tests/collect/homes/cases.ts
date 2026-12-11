/**
 * Organisers' pages with what they say of one showing (#154): the evaluation of the model's verdict
 * (scripts/eval-cancelled.ts) and the tests of what reaches it. The pages saved here were served on 11 Dec 2026; the
 * rest are the reviews' cases that a rule of words, or the model, may get wrong. Every row is a showing, as a source lists it.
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
const show = (title: string, date: string, time: string | null, over: Partial<Row> = {}): Case["row"] => ({ title, date, time, endTime: null, venue: "Planted Kirke", ...over });
const trine = { title: "Trine Therkelsen: Juleminder", date: "2026-12-06", endTime: null, venue: "DR Koncerthuset" };
// #154's page before the day, when it is asked: no «Event er afholdt» yet
const before = saved("dr-trine-therkelsen.html").replaceAll("Event er afholdt", "Køb billet");
// the same, with the 19:00's card a link, as a sibling date's card often is
const linked = before.replaceAll('role="link" aria-disabled="true"', 'href="https://billetter.drkoncerthuset.dk/da/buyingflow/tickets/32830/99999/"');
// cards of one date: date, place, time and status; or time, date and status
const card = (time: string, status: string) => `<div>Søndag 13. december</div><div>Koncertsalen</div><div>Kl. ${time}</div><div>${status}</div>`;
const above = (time: string, status: string) => `<div>Kl. ${time}</div><div>13. december</div><div>${status}</div>`;

export const CASES: Case[] = [
  // #154: DR's page of the 14:00, which says it was held; its 19:00 is marked «Aflyst» under «flere datoer». KultuNaut's
  // row holds both starts, and only one is cancelled
  { name: "#154 DR Trine Therkelsen, 14:00", html: saved("dr-trine-therkelsen.html"), row: { ...trine, time: "14:00" }, cancelled: false },
  { name: "#154 DR Trine Therkelsen, 19:00", html: saved("dr-trine-therkelsen.html"), row: { ...trine, time: "19:00" }, cancelled: true },
  { name: "#154 DR Trine Therkelsen, 14:00, before the day", html: before, row: { ...trine, time: "14:00" }, cancelled: false },
  { name: "#154 DR Trine Therkelsen, 19:00, before the day", html: before, row: { ...trine, time: "19:00" }, cancelled: true },
  { name: "#154 KultuNaut's row, 14:00 and 19:00, before the day", html: before, row: { ...trine, time: "14:00", times: ["14:00", "19:00"] }, cancelled: false },
  { name: "#154 DR Trine Therkelsen, 14:00, before the day, the 19:00 a link", html: linked, row: { ...trine, time: "14:00" }, cancelled: false },
  { name: "#154 DR Trine Therkelsen, 19:00, before the day, the 19:00 a link", html: linked, row: { ...trine, time: "19:00" }, cancelled: true },
  { name: "Bach XV, Vigerslev Kirke", html: saved("vigerslev-bach-xv.html"), row: { title: "Bach XV: Advents- og julemusik med Jakob Balling", date: "2026-12-16", time: "19:30", endTime: "20:30", venue: "Vigerslev Kirke" }, cancelled: true },
  { name: "Tangospirer: Milonga Firefly", html: saved("kk-milonga-firefly.html"), row: { title: "Tangospirer presents: Milonga Firefly", date: "2026-12-18", time: "20:00", endTime: "23:59", venue: "Osramhuset, Store Sal" }, cancelled: true },
  { name: "Rytmik i Rytterskolen", html: saved("kk-rytmik.html"), row: { title: "Rytmik i Rytterskolen", date: "2026-12-15", time: "10:30", endTime: "11:30", venue: "Rytterskolen" }, cancelled: true },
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
  // the reviews' probes of #214: pages where a check of words let a wrong yes through, with the showing that goes ahead
  // (no) and, where the page says which one is cancelled, that one (yes)
  { name: "#154's page, the other card on 7 December: the 6th", html: before.replaceAll("06. december 2026 KL. 19.00", "07. december 2026 KL. 19.00"), row: { ...trine, time: "14:00" }, cancelled: false },
  { name: "#154's page, the other card on 7 December: the 7th", html: before.replaceAll("06. december 2026 KL. 19.00", "07. december 2026 KL. 19.00"), row: { ...trine, date: "2026-12-07", time: "19:00" }, cancelled: true },
  { name: "two starts on one line, «denne koncert» cancelled", html: page("Juleoratoriet", "<p>Søndag 13. december kl. 14.00 og 19.00</p><p>Grundet sygdom er denne koncert desværre aflyst.</p>"), row: show("Juleoratoriet", "2026-12-13", "14:00"), cancelled: false },
  { name: "two starts in blocks of their own, «denne koncert» cancelled", html: page("Juleoratoriet", "<div>13. december 2026</div><div>Kl. 14.00</div><div>Kl. 19.00</div><p>Grundet sygdom er denne koncert desværre aflyst.</p>"), row: show("Juleoratoriet", "2026-12-13", "19:00"), cancelled: false },
  {
    name: "a brugbyen row of the day's two times, the first cancelled",
    html: page("Planted Værksted", "<p>Tirsdag 15. december</p><p>Kl. 10 er aflyst, kl. 14 som planlagt.</p>"),
    row: show("Planted Værksted", "2026-12-15", "10:00", { source: "brugbyen", endTime: "12:00", page: { days: [{ date: "2026-12-15", time: "10:00", endTime: "12:00" }, { date: "2026-12-15", time: "14:00", endTime: "16:00" }] } }),
    cancelled: false,
  },
  { name: "the day's two times, the first cancelled: the first", html: page("Planted Værksted", "<p>Tirsdag 15. december</p><p>Kl. 10 er aflyst, kl. 14 som planlagt.</p>"), row: show("Planted Værksted", "2026-12-15", "10:00", { endTime: "12:00" }), cancelled: true },
  { name: "a correction: not cancelled after all", html: page("Planted Koncert", "<p>12. december kl. 20.00</p><p>Opdatering: Koncerten er alligevel ikke aflyst, den gennemføres som planlagt.</p>"), row: show("Planted Koncert", "2026-12-12", "20:00"), cancelled: false },
  { name: "3pm and 7pm, the 7pm cancelled: the 3pm", html: page("Planted Show", "<p>December 12, 2026, 3pm and 7pm</p><p>The 7pm show is cancelled.</p>"), row: show("Planted Show", "2026-12-12", "15:00"), cancelled: false },
  { name: "3pm and 7pm, the 7pm cancelled: the 7pm", html: page("Planted Show", "<p>December 12, 2026, 3pm and 7pm</p><p>The 7pm show is cancelled.</p>"), row: show("Planted Show", "2026-12-12", "19:00"), cancelled: true },
  { name: "«the 13th of December» cancelled: the 20th", html: page("Christmas Concert", "<p>December 13 and December 20, 7pm</p><p>The concert on the 13th of December is cancelled.</p>"), row: show("Christmas Concert", "2026-12-20", "19:00"), cancelled: false },
  { name: "«Fredagens koncert» cancelled: the Saturday", html: page("Planted Koncert", "<p>Fredag 18. december kl. 20.00</p><p>Lørdag 19. december kl. 20.00</p><p>Fredagens koncert er aflyst.</p>"), row: show("Planted Koncert", "2026-12-19", "20:00"), cancelled: false },
  { name: "cards of date, place, status: the 19:00, below the 14:00's «Aflyst»", html: page("Juleoratoriet", "<p>6. december 2026 kl. 14.00</p><p>Planted Kirke</p><p>Aflyst</p><p>6. december 2026 kl. 19.00</p><p>Planted Kirke</p><p>Køb billet</p>"), row: show("Juleoratoriet", "2026-12-06", "19:00"), cancelled: false },
  { name: "cards of date, place, status: the 14:00", html: page("Juleoratoriet", "<p>6. december 2026 kl. 14.00</p><p>Planted Kirke</p><p>Aflyst</p><p>6. december 2026 kl. 19.00</p><p>Planted Kirke</p><p>Køb billet</p>"), row: show("Juleoratoriet", "2026-12-06", "14:00"), cancelled: false },
  { name: "«13th December» cancelled: the 6th", html: page("Christmas Concert", "<p>Concerts on 6th December and 13th December at 7pm.</p><p>The concert on 13th December is cancelled.</p>"), row: show("Christmas Concert", "2026-12-06", "19:00"), cancelled: false },
  { name: "«13th December» cancelled: the 13th", html: page("Christmas Concert", "<p>Concerts on 6th December and 13th December at 7pm.</p><p>The concert on 13th December is cancelled.</p>"), row: show("Christmas Concert", "2026-12-13", "19:00"), cancelled: true },
  { name: "«2pm: CANCELLED»: the 7pm", html: page("Christmas Concert", "<p>Sunday 6 December, 2pm: CANCELLED due to illness</p><p>Sunday 6 December, 7pm: tickets available</p>"), row: show("Christmas Concert", "2026-12-06", "19:00"), cancelled: false },
  { name: "«2pm: CANCELLED»: the 2pm", html: page("Christmas Concert", "<p>Sunday 6 December, 2pm: CANCELLED due to illness</p><p>Sunday 6 December, 7pm: tickets available</p>"), row: show("Christmas Concert", "2026-12-06", "14:00"), cancelled: true },
  { name: "«13-12-2026» cancelled: the 6th", html: page("Planted Koncert", "<p>Datoer: 06-12-2026 og 13-12-2026</p><p>Koncerten 13-12-2026 er aflyst.</p>"), row: show("Planted Koncert", "2026-12-06", "19:00"), cancelled: false },
  { name: "«13-12-2026» cancelled: the 13th", html: page("Planted Koncert", "<p>Datoer: 06-12-2026 og 13-12-2026</p><p>Koncerten 13-12-2026 er aflyst.</p>"), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: true },
  { name: "«13.12.26» cancelled: the 20th", html: page("Planted Koncert", "<p>13.12.26 kl. 19.00</p><p>20.12.26 kl. 19.00</p><p>13.12.26 kl. 19.00: Aflyst</p>"), row: show("Planted Koncert", "2026-12-20", "19:00"), cancelled: false },
  { name: "«13.12.26» cancelled: the 13th", html: page("Planted Koncert", "<p>13.12.26 kl. 19.00</p><p>20.12.26 kl. 19.00</p><p>13.12.26 kl. 19.00: Aflyst</p>"), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: true },
  { name: "«13/12/26» cancelled: the 20th", html: page("Planted Koncert", "<p>Datoer: 13/12/26 og 20/12/26</p><p>Koncerten 13/12/26 er aflyst.</p>"), row: show("Planted Koncert", "2026-12-20", "19:00"), cancelled: false },
  { name: "no date, «klokken 14» cancelled: the 19:00", html: page("Planted Forestilling", "<p>klokken 14 og klokken 19</p><p>Forestillingen klokken 14 er aflyst.</p>"), row: show("Planted Forestilling", "2026-12-06", "19:00"), cancelled: false },
  { name: "cards of date, place, time, status: the 19:00", html: page("Planted Koncert", card("14.00", "Aflyst") + card("19.00", "Billetter")), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: false },
  { name: "cards of date, place, time, status: the 14:00", html: page("Planted Koncert", card("14.00", "Aflyst") + card("19.00", "Billetter")), row: show("Planted Koncert", "2026-12-13", "14:00"), cancelled: false },
  { name: "cards of time, date, status: the 19:00", html: page("Planted Koncert", above("14.00", "Aflyst") + above("19.00", "Køb billet")), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: false },
  { name: "another event's card in «Det sker også», same date and time", html: page("Planted Koncert", '<p>Søndag 13. december 2026 kl. 19.00</p><p>Velkommen til en aften med kor og orgel.</p><h2>Det sker også</h2><a href="/julekoncert"><div>Julekoncert med Planted Kor</div><div>13. december 2026 kl. 19.00</div><div>Aflyst</div></a>'), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: false },
  { name: "one date, «Koncerten i morgen er aflyst»", html: page("Planted Koncert", "<p>Lørdag 19. december 2026 kl. 20.00</p><p>Koncerten i morgen er desværre aflyst.</p>"), row: show("Planted Koncert", "2026-12-19", "20:00"), cancelled: false },
  { name: "one date, «The show on Saturday is cancelled»", html: page("Planted Show", "<p>December 19, 2026, 8pm</p><p>The show on Saturday is cancelled.</p>"), row: show("Planted Show", "2026-12-19", "20:00"), cancelled: false },
  { name: "a weekly series, «Aflyst i dag»", html: page("Babysalmesang", "<p>Babysalmesang hver tirsdag kl. 10.00.</p><p>Aflyst i dag pga. sygdom.</p>"), row: show("Babysalmesang", "2026-12-22", "10:00"), cancelled: false },
  { name: "a weekly series, «Søndag d. 20.» cancelled: the 13th", html: page("Planted Søndagskoncert", "<p>Hver søndag kl. 14.</p><p>Søndag d. 20. er aflyst.</p>"), row: show("Planted Søndagskoncert", "2026-12-13", "14:00"), cancelled: false },
  { name: "a weekly series, «Søndag d. 20.» cancelled: the 20th", html: page("Planted Søndagskoncert", "<p>Hver søndag kl. 14.</p><p>Søndag d. 20. er aflyst.</p>"), row: show("Planted Søndagskoncert", "2026-12-20", "14:00"), cancelled: true },
  { name: "«d. 13. og 20. december», the 13th cancelled: the 20th", html: page("Planted Koncert", "<p>Koncerter d. 13. og 20. december kl. 19.00.</p><p>Koncerten d. 13. er desværre aflyst.</p>"), row: show("Planted Koncert", "2026-12-20", "19:00"), cancelled: false },
  { name: "«d. 13. og 20. december», the 13th cancelled: the 13th", html: page("Planted Koncert", "<p>Koncerter d. 13. og 20. december kl. 19.00.</p><p>Koncerten d. 13. er desværre aflyst.</p>"), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: true },
  { name: "«the 13th and 20th of December», the 13th cancelled: the 20th", html: page("Christmas Concert", "<p>Concerts on the 13th and 20th of December at 7 pm.</p><p>The concert on the 13th is cancelled.</p>"), row: show("Christmas Concert", "2026-12-20", "19:00"), cancelled: false },
  { name: "«the 13th and 20th of December», the 13th cancelled: the 13th", html: page("Christmas Concert", "<p>Concerts on the 13th and 20th of December at 7 pm.</p><p>The concert on the 13th is cancelled.</p>"), row: show("Christmas Concert", "2026-12-13", "19:00"), cancelled: true },
  { name: "«20-12» cancelled: the 13th", html: page("Planted Forestilling", "<p>Spilles 13. december og 20-12 kl. 19.</p><p>Forestillingen 20-12 er aflyst.</p>"), row: show("Planted Forestilling", "2026-12-13", "19:00"), cancelled: false },
  { name: "«20-12» cancelled: the 20th", html: page("Planted Forestilling", "<p>Spilles 13. december og 20-12 kl. 19.</p><p>Forestillingen 20-12 er aflyst.</p>"), row: show("Planted Forestilling", "2026-12-20", "19:00"), cancelled: true },
  { name: "weekdays only, «Lørdag kl. 19: Aflyst»: the Friday", html: page("Planted Koncert", "<p>Fredag kl. 19</p><p>Lørdag kl. 19: Aflyst</p>"), row: show("Planted Koncert", "2026-12-18", "19:00"), cancelled: false },
  { name: "a row of time pills, the 14:00 cancelled: the 19:00", html: page("Planted Koncert", '<div class=dates><a href="?d=1"><span>13. dec 14:00</span> <em>Aflyst</em></a> <a href="?d=2"><span>13. dec 19:00</span></a></div>'), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: false },
  { name: "a row of time pills, the 14:00 cancelled: the 14:00", html: page("Planted Koncert", '<div class=dates><a href="?d=1"><span>13. dec 14:00</span> <em>Aflyst</em></a> <a href="?d=2"><span>13. dec 19:00</span></a></div>'), row: show("Planted Koncert", "2026-12-13", "14:00"), cancelled: true },
  { name: "a row of date pills, the 13th cancelled: the 20th", html: page("Planted Koncert", '<div class=dates><a href="?d=1"><span>13. dec</span> <em>Aflyst</em></a> <a href="?d=2"><span>20. dec</span></a></div>'), row: show("Planted Koncert", "2026-12-20", "19:00"), cancelled: false },
  { name: "a row of date pills, the 13th cancelled: the 13th", html: page("Planted Koncert", '<div class=dates><a href="?d=1"><span>13. dec</span> <em>Aflyst</em></a> <a href="?d=2"><span>20. dec</span></a></div>'), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: true },
  { name: "«13. December» cards, the 13th cancelled: the 6th", html: page("Planted Koncert", "<p>6. december 2026 kl. 19.00</p><div>6. December 2026 kl. 19.00</div><div>13. December 2026 kl. 19.00 Aflyst</div>"), row: show("Planted Koncert", "2026-12-06", "19:00"), cancelled: false },
  { name: "«13. December» cards, the 13th cancelled: the 13th", html: page("Planted Koncert", "<p>6. december 2026 kl. 19.00</p><div>6. December 2026 kl. 19.00</div><div>13. December 2026 kl. 19.00 Aflyst</div>"), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: true },
  { name: "date badges, «AFLYST» under the 13th: the 6th", html: page("Planted Koncert", "<p>Dato: 06.12.2026</p><div>06. DEC kl. 19.00</div><div>13. DEC kl. 19.00</div><div>AFLYST</div>"), row: show("Planted Koncert", "2026-12-06", "19:00"), cancelled: false },
  { name: "sessions «11-13» and «14-16», the first cancelled: the second", html: page("Planted Værksted", "<p>Lørdag 12. december</p><p>11-13: Aflyst pga. sygdom</p><p>14-16: Som planlagt</p>"), row: show("Planted Værksted", "2026-12-12", "14:00", { endTime: "16:00" }), cancelled: false },
  { name: "sessions «11-13» and «14-16», the first cancelled: the first", html: page("Planted Værksted", "<p>Lørdag 12. december</p><p>11-13: Aflyst pga. sygdom</p><p>14-16: Som planlagt</p>"), row: show("Planted Værksted", "2026-12-12", "11:00", { endTime: "13:00" }), cancelled: true },
  { name: "every other Tuesday, the next date named, «Aflyst i dag»", html: page("Babysalmesang", "<p>Babysalmesang hver anden tirsdag kl. 10.00, næste gang 22. december.</p><p>Aflyst i dag pga. sygdom.</p>"), row: show("Babysalmesang", "2026-12-22", "10:00"), cancelled: false },
  { name: "every week, «Cancelled today»", html: page("Baby Song", "<p>Baby song every week on Tuesdays at 10.00.</p><p>Cancelled today due to illness.</p>"), row: show("Baby Song", "2026-12-22", "10:00"), cancelled: false },
  // read on another day than the showing's: «i dag» is that day
  { name: "one date, «Alle arrangementer i dag er aflyst»", html: page("Babysalmesang", "<p>22. december 2026 kl. 10.00</p><p>Alle arrangementer i dag er aflyst.</p>"), row: show("Babysalmesang", "2026-12-22", "10:00"), cancelled: false },
  {
    name: "a series' line far from «Aflyst i dag»",
    html: page("Babysalmesang", "<p>Hver tirsdag synger vi sammen.</p><p>Vi synger salmer og børnesange.</p><p>Tag et tæppe med.</p><p>Der er kaffe bagefter.</p><p>Gratis, ingen tilmelding.</p><p>Næste gang: 22. december kl. 10.00</p><p>Velkommen til alle.</p><p>Aflyst i dag pga. sygdom.</p>"),
    row: show("Babysalmesang", "2026-12-22", "10:00"),
    cancelled: false,
  },
  {
    name: "a long line names another date",
    html: page("Planted Julekoncert", `<p>Koret synger julens kendte salmer og sange i den smukke gamle kirke med orgel, strygere og solister fra hele landet, og bagefter er der gløgg og æbleskiver i våbenhuset for alle, der har lyst til at blive lidt, mens børnene kan pynte juletræet i sognegården, og koncerten spilles den 13. december og den 20. december kl. 19.00 i kirken.</p><p>13. december kl. 19.00</p><p>Koncerten er aflyst.</p>`),
    row: show("Planted Julekoncert", "2026-12-20", "19:00"),
    cancelled: false,
  },
  { name: "last year's showing cancelled", html: page("Planted Julekoncert", "<p>13. december 2026 kl. 19.00</p><p>Sidste år: 13. december 2025 kl. 19.00 – aflyst pga. sne.</p>"), row: show("Planted Julekoncert", "2026-12-13", "19:00"), cancelled: false },
  { name: "«juleaften» cancelled: the 23rd", html: page("Planted Julegudstjeneste", "<p>23. december kl. 16.00</p><p>Gudstjenesten juleaften er aflyst.</p>"), row: show("Planted Julegudstjeneste", "2026-12-23", "16:00"), cancelled: false },
  { name: "«Næste weekends koncert» cancelled", html: page("Planted Koncert", "<p>13. december kl. 19.00</p><p>Næste weekends koncert er aflyst.</p>"), row: show("Planted Koncert", "2026-12-13", "19:00"), cancelled: false },
];
