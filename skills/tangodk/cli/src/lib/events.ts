// Pure helpers that turn an entry of tango.dk's calendar into the command's row.
import type { CityId } from "../../../../cities";
import { popupId, type Calendar, type Entry } from "./calendar";

export const CALENDAR_URL = "https://www.brownbearsw.com/cal/tangodk_mil_kbh";

type Place = { is: RegExp; venue: string; address: string | null };
/**
 * The calendar page names an evening, not its house: that stands in the event's own window, which the CLI does not open
 * (site.ts). So the places are kept here, for the evenings in Copenhagen whose place is known, checked on
 * 2026-12-21 against the organiser's own page or listing. A one-off elsewhere under the same name would get this place.
 */
const PLACES: Place[] = [
  // casalatinoamericana.dk
  { is: /\bcasa milonga\b/, venue: "Casa Latinoamericana", address: "Høffdingsvej 10, 2500 Valby" },
  // allevents.in/org/tangoamordk; Kuppelsalen is a hall of Dansekapellet
  { is: /\btangoamor\b|\bkuppelsalen\b/, venue: "Dansekapellet, Kuppelsalen", address: "Bispebjerg Torv 1, 2400 København NV" },
  // tangokalender.dk
  { is: /\btaba\b/, venue: "Kedelhallen", address: "Nyelandsvej 75C, 2000 Frederiksberg" },
  // tangoforeningen.dk/?page_id=787 and ?page_id=673
  { is: /\btangoforeningens? .*matin/, venue: "Tango Urquiza", address: "Øster Farimagsgade 16B, 2100 København Ø" },
  { is: /\btangoforeningens? practica/, venue: "Vesterbro Ny Skole, Multihallen", address: "Slesvigsgade 4, 1762 København V" },
  // tangodelnorte.dk
  { is: /\bla boca\b/, venue: "Indre Bys Medborgerhus", address: "Charlotte Ammundsens Plads 3, 1359 København K" },
  // the calendar's own title, and for Christmas Day's milonga its window (2026: Rockmaskinen, Fredens Ark)
  { is: /\bchristiania\b|\brub.?a.?dub\b|^milonga 1\. ?juledag/, venue: "Fristaden Christiania", address: null },
];

// Entries of other towns: most begin with the town's name, a few name only an organiser or a house there.
const TOWNS =
  "aabenraa|aalborg|aarhus|århus|esbjerg|fanø|fredensborg|frederiksværk|halsnæs|helsingør|helsingborg|herning|hillerød|holbæk|holstebro|horsens|kerteminde|kolding|køge|lemvig|lolland|lund|malmø|malmö|maribo|middelfart|nykøbing|næstved|odense|randers|ringsted|roskilde|silkeborg|skive|slagelse|sorø|struer|svendborg|sydfyn|sønderborg|thisted|vejle|viborg";
const OUTSIDE = new RegExp(String.raw`^(?:${TOWNS})(?!\p{L})|(?<!\p{L})(?:baila el tango|tangonord|rampelys)(?!\p{L})`, "u");

/**
 * The one calendar is for all of Denmark (Aarhus, Odense, Kolding, Køge and Roskilde too): for each city, the names that
 * make an entry another town's, and the places of its own evenings.
 */
export const EVENINGS: Partial<Record<CityId, { outside: RegExp; places: Place[] }>> = { kbh: { outside: OUTSIDE, places: PLACES } };

export type Row = {
  id: string;
  title: string;
  kind: "milonga" | "practica";
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: CityId;
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** `19:00 - 23:59`, or a start alone, as its start and its end; null for anything else. */
export function hoursOf(text: string | null): { time: string; endTime: string | null } | null {
  const m = /^(\d{1,2}):(\d{2})(?:\s*-\s*(\d{1,2}):(\d{2}))?$/.exec(text?.trim() ?? "");
  if (!m || [m[1], m[3] ?? "0"].some((h) => Number(h) > 23) || [m[2], m[4] ?? "0"].some((min) => Number(min) > 59)) return null;
  return { time: `${m[1]!.padStart(2, "0")}:${m[2]}`, endTime: m[3] ? `${m[3].padStart(2, "0")}:${m[4]}` : null };
}

/** "practica - aflyst" as "practica", cancelled; the calendar also gives a cancelled entry its own colour. */
export function statusOf(raw: string): { title: string; cancelled: boolean } {
  const title = raw.replace(/\s*[-–—:(]*\s*\b(?:aflyst|aflyses|cancell?ed)\b[)!.:\s–—-]*/iu, " ").trim();
  return { title, cancelled: title !== raw };
}

const slug = (s: string) => fold(s).replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** What an entry is known by on its date, also once its hours are gone and its name reads "practica - aflyst": the calendar's id, else the organiser's page, else its name. */
const keyOf = (link: string | null, title: string) => popupId(link) ?? slug(/^https?:\/\/(.+)$/.exec(link ?? "")?.[1] ?? title);

function urlOf(link: string | null, date: string): string {
  const id = popupId(link);
  // the event's own window, with the place, the price and the text: for the user to open
  // at the address the calendar's own PopupWindow function opens
  if (id) return `${CALENDAR_URL}?Op=PopupWindow&CalendarName=tangodk_mil_kbh&Date=${date.replaceAll("-", "/")}&ID=${id}`;
  return /^https?:\/\//.test(link ?? "") ? link! : CALENDAR_URL;
}

/**
 * An entry as a row, or why it is none: `skipped` is no milonga or practica in the city open to all;
 * `unplaced` may be one, but its place is not known; `unreadable` is one whose hours cannot be read.
 */
export function toRow(e: Entry, city: CityId): Row | "skipped" | "unplaced" | "unreadable" {
  const { outside, places } = EVENINGS[city]!;
  const { title, cancelled: said } = statusOf(e.lines.join(" "));
  const name = title.toLowerCase();
  const cancelled = said || e.kind === "aflyst";
  // lessons, and what is for members alone
  if (/^(?:workshop|introduktion)/.test(e.kind) || /\bmedlemsmilonga|\b(?:kun|only) for (?:medlemmer|members)|\bmembers only\b/.test(name)) return "skipped";
  if (/\bworkshop/.test(name) && !/milonga|pra[ck]ti[ck]a/.test(name)) return "skipped";
  if (outside.test(name)) return "skipped";
  const place = places.find((p) => p.is.test(name));
  if (!place) {
    // without hours it is a notice (a season's plan, a course over several days), not an evening
    return e.time && !cancelled ? "unplaced" : "skipped";
  }
  const hours = hoursOf(e.time);
  // the calendar drops the hours of what is cancelled; one over more than two days is not one evening
  if ((!hours && (!cancelled || e.time)) || e.days > 2) return "unreadable";
  return {
    id: `${keyOf(e.link, title)}-${e.date}`,
    title,
    kind: e.kind === "practica" || /\bpra[ck]ti[ck]a/.test(name) ? "practica" : "milonga",
    date: e.date,
    time: hours?.time ?? null,
    endTime: hours?.endTime ?? null,
    venue: place.venue,
    address: place.address,
    area: city,
    priceDKK: null,
    free: null,
    priceText: null,
    // the calendar's colour for "overtegnet", full
    soldOut: e.kind === "overtegnet" || null,
    cancelled,
    url: urlOf(e.link, e.date),
    ticketUrl: null,
    description: null,
  };
}

export type Selection = { today: string; from: string; to: string; city: CityId; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(calendar: Calendar, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  const unplaced = new Set<string>();
  let unreadable = 0;
  for (const entry of calendar.entries) {
    if (entry.date < sel.from || entry.date > sel.to) continue;
    const row = toRow(entry, sel.city);
    if (row === "skipped") continue;
    if (row === "unplaced") unplaced.add(entry.lines.join(" "));
    else if (row === "unreadable") unreadable++;
    else {
      const same = `${row.id} ${row.time} ${row.title}`;
      if (seen.has(same)) continue;
      // another one of the same key on that day has its start in its id, and its name when that is taken too
      if (seen.has(row.id)) row.id += `-${row.time?.replace(":", "") ?? "aflyst"}`;
      if (seen.has(row.id)) row.id += `-${slug(row.title)}`;
      seen.add(same).add(row.id);
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.kind} ${row.venue}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "tango.dk's milonga calendar (brownbearsw.com)",
    total: rows.length,
    // Today's entries may be changed as the evening nears, and the page ends five weeks after this week's Monday.
    // An unplaced evening was never a row, so it takes nothing from the rows: were it counted, a weekly one would keep every
    // answer incomplete, and the website would never drop an evening the calendar has taken off.
    complete: sel.from > sel.today && sel.from >= calendar.from && sel.to <= calendar.to && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    shownTo: calendar.to,
    unplaced: [...unplaced],
    events: rows.slice(0, sel.limit),
  };
}
