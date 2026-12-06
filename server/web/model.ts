/** What the page says of a day, as pure functions (hoaj/cph-activities#85). */
import areas from "../data/areas-simple.geojson" with { type: "json" };
import type { Category } from "../src/analyse";
import type { Day, Event, Place, Source } from "../src/api";
import { cleanText } from "../src/collect/normalise";
import { addDays, copenhagen } from "../src/clock";
import { dayOfTime } from "../src/events/showings";
import { t } from "./i18n";

export type { Category, Day, Event, Place };

export const AREAS = areas.features.map((f) => f.properties);
const areaName = (id: string | null): string => AREAS.find((a) => a.id === id)?.name ?? "";

export const SOURCE_NAMES: Record<Source, string> = {
  kulturkbh: "KulturKBH", billetto: "Billetto", kultunaut: "KultuNaut", brugbyen: "Brug Byen", teaterbilletter: "Teaterbilletter",
  kglteater: "Det Kgl. Teater", absalon: "Absalon", visitorservice: "Visitor Service", culturebox: "Culture Box", hangaren: "Hangaren", vega: "VEGA", loppemarkeder: "Loppemarkeder.dk", facebook: "Facebook", migogkbh: "MigogKBH",
};
const and = (names: string[]): string => names.join(", ").replace(/, ([^,]*)$/, ` ${t.and} $1`);

/** Copenhagen's time, "2026-12-05T13:12". Every time here is one, so they are compared as text. */
export type Time = string;
export const timeNow = (): Time => copenhagen(Date.now());
export const todayOf = dayOfTime;
/** Before 05:00, when the day is still yesterday's. */
export const isNight = (now: Time): boolean => todayOf(now) !== now.slice(0, 10);
export const clock = (t: Time): string => t.slice(11);

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "lørdag 5. december", "lørdag 5. dec."; "Saturday 5 December", "Saturday 5 Dec". */
const format = (month: "long" | "short") => new Intl.DateTimeFormat(t.locale, { weekday: "long", day: "numeric", month, timeZone: "UTC" });
const FORMATS: Record<string, Intl.DateTimeFormat> = {};
const named = (date: string, month: "long" | "short"): string => (FORMATS[t.locale + month] ??= format(month)).format(new Date(`${date}T12:00:00Z`)).replace(" den ", " ").replace(",", "");
const weekday = (date: string): string => named(date, "long").split(" ")[0]!;

/** Above the list. Never two lines. */
export const heading = (day: string, now: Time): string => (day === todayOf(now) && isNight(now) ? t.night(weekday(day), weekday(addDays(day, 1))) : capital(named(day, "short")));
/** In the list of days: the day's name ("I dag", "I morgen", "Lørdag") over its date ("5. dec."). */
export function dayChoice(day: string, n: number, now: Time): { main: string; sub: string } {
  const [weekday, ...date] = named(day, "short").split(" ");
  const main = n === 0 ? (isNight(now) ? t.tonight : t.today) : n === 1 && !isNight(now) ? t.tomorrow : capital(weekday!);
  return { main, sub: date.join(" ") };
}
/** On the day button: the chosen day, `n` days from today. After midnight "i morgen" may be either day, so it is named. */
export const dayLabel = (day: string, n: number, now: Time): string => (n === 1 && !isNight(now) ? t.tomorrow : capital(named(day, "short")));

type State = "later" | "going" | "over" | "untimed";
/** `now` is null on another day than today: nothing has begun. One with no end is over when it has begun. */
export function stateOf(e: Event, now: Time | null): State {
  if (e.start === null) return "untimed";
  if (now === null || e.start > now) return "later";
  return e.end !== null && e.end > now ? "going" : "over";
}
/** The events of one start, in the order they have. */
export function groupByStart(events: Event[]): { start: Time | null; events: Event[] }[] {
  const groups: { start: Time | null; events: Event[] }[] = [];
  for (const e of events) {
    const last = groups.at(-1);
    if (last && last.start === e.start) last.events.push(e);
    else groups.push({ start: e.start, events: [e] });
  }
  return groups;
}

/** The events each pin stands for: those that have not begun or go on, and the one that is pressed. */
export function pins(events: Event[], places: Map<string, Place>, now: Time | null, pressed: string | null): Map<string, Event[]> {
  const by = new Map<string, Event[]>();
  for (const e of events) {
    if (!e.placeId || !places.get(e.placeId)?.point) continue;
    if (e.id === pressed || stateOf(e, now) !== "over") (by.get(e.placeId) ?? by.set(e.placeId, []).get(e.placeId)!).push(e);
  }
  return by;
}

export const inArea = (events: Event[], places: Map<string, Place>, area: string): Event[] => (area === "all" ? events : events.filter((e) => e.placeId && places.get(e.placeId)?.area === area));

/** The filters of #145. An event not yet analysed passes all but the categories, «For børn» and «På engelsk». */
export interface Filters {
  q: string;
  kinds: Category[];
  free: boolean;
  kids: boolean;
  english: boolean;
}
export const NO_FILTERS: Filters = { q: "", kinds: [], free: false, kids: false, english: false };
/** In the order of the menu. The page has its words, not the server's module. */
export const KINDS = (): Category[] => Object.keys(t.categories) as Category[];
/** The search counts as one. */
export const filtersOn = (f: Filters): number => (f.q.trim() ? 1 : 0) + f.kinds.length + Number(f.free) + Number(f.kids) + Number(f.english);
/** The price's own word, or the analysis's when the price says nothing. */
export const isFree = (e: Event): boolean => e.price.kind === "free" || (e.price.kind === "unknown" && e.analysis?.free === true);
const words = (q: string): string[] => q.toLocaleLowerCase().split(/\s+/).filter(Boolean);
/** Every word of the search is in the title, the text, the place's name or its address. */
function found(e: Event, p: Place | undefined, w: string[]): boolean {
  if (!w.length) return true;
  const text = [e.title, e.description, p?.name, p?.address].join(" ").toLocaleLowerCase();
  return w.every((x) => text.includes(x));
}
const passes = (e: Event, p: Place | undefined, f: Filters, w: string[]): boolean =>
  found(e, p, w) && (!f.free || isFree(e)) && (!f.kids || e.analysis?.forKids === true) && (!f.english || e.analysis?.language === "en");
export function filtered(events: Event[], places: Map<string, Place>, f: Filters): Event[] {
  const w = words(f.q);
  return events.filter((e) => passes(e, e.placeId ? places.get(e.placeId) : undefined, f, w) && (!f.kinds.length || (!!e.analysis && f.kinds.includes(e.analysis.category))));
}
/** How many of each category the other filters leave. */
export function kindCounts(events: Event[], places: Map<string, Place>, f: Filters): Map<Category, number> {
  const n = new Map<Category, number>();
  for (const e of filtered(events, places, { ...f, kinds: [] })) if (e.analysis) n.set(e.analysis.category, (n.get(e.analysis.category) ?? 0) + 1);
  return n;
}
/** On the category button: "Alle slags", "Koncert", "Koncert +1". */
export const kindsLabel = (kinds: Category[]): string => (!kinds.length ? t.allKinds : t.categories[kinds[0]!] + (kinds.length > 1 ? ` +${kinds.length - 1}` : ""));
/** The small marks under an event in the list. */
export function tags(e: Event): string[] {
  const a = e.analysis;
  // a price that says free is said in the line above
  return [e.price.kind !== "free" && isFree(e) && t.freeTag, a?.forKids && (a.minAge ? t.kidsFrom(a.minAge) : t.kidsTag), a?.adultsOnly && t.adultsTag, a?.language === "en" && t.englishTag].filter((x): x is string => !!x);
}

/** The source's own words, when they hold a number: a lowest price read out of them may be an age. */
export function price(e: Event): string | null {
  const { kind, min, max, text } = e.price;
  if (kind === "free") return t.free;
  if (text && /\d/.test(text)) return text.replace(/\bDKK\b/g, "kr.");
  if (kind === "unknown" || min === null) return null;
  return max !== null && max !== min ? `${min}–${max} kr.` : `${min} kr.`;
}

/** Its address, without the place's own name before a comma or on a line of its own: "Planted Hus, Planted Gade 1". */
const addressOf = (p: Place): string => {
  const a = p.address ?? "";
  if (!p.name || !a.startsWith(p.name)) return a;
  const rest = a.slice(p.name.length);
  return rest === "" || /^\s*[,\n]/.test(rest) ? rest.replace(/^[\s,]+/, "") : a;
};
/** The address begins with the name, so the name is not said again: "Kongens Nytorv" of "Kongens Nytorv 1". */
const inAddress = (p: Place): boolean => !!p.name && /^\s/.test(addressOf(p).startsWith(p.name) ? addressOf(p).slice(p.name.length) : "");
/** In the list: the place and its address, else its area. */
export function where(p: Place | undefined): string {
  if (!p) return t.noPlace;
  return [inAddress(p) ? "" : p.name, addressOf(p).replace(/,? *\d{4}.*$/, "") || areaName(p.area)].filter(Boolean).join(", ");
}
/** Under the place's name: its address and its area. */
export const whereMore = (p: Place | undefined): string => (p ? [addressOf(p), areaName(p.area)].filter(Boolean).join(" · ") : "");

/** In grey under an event in the list. */
export function meta(e: Event, p: Place | undefined): string {
  const cost = price(e);
  return [e.analysis && t.categories[e.analysis.category], e.end && t.until(clock(e.end)), cost && cleanText(cost, 60), e.soldOut && t.soldOutShort, !p?.point && t.notOnMap].filter(Boolean).join(" · ");
}

/** "10:00–17:00", or "10:00" when it has no end. */
const span = (e: Event): string => (e.start ? `${clock(e.start)}${e.end ? `–${clock(e.end)}` : ""}` : "");

/** The maintainer's way to report a wrong event: GitHub's form for a new issue, filled in. It needs a GitHub login. */
export function reportUrl(e: Event, p: Place | undefined, day: string): string {
  const body = [
    `**Begivenhed:** ${e.title}`,
    `**Dag:** ${day}${e.start ? `, kl. ${span(e)}` : ""}`,
    `**Sted:** ${p ? [p.name, p.address].filter(Boolean).join(", ") || "ikke oplyst" : "ikke oplyst"}${p?.point ? "" : " (ikke på kortet)"}`,
    `**Kilder:**`,
    ...e.links.map((l) => `- ${SOURCE_NAMES[l.source]}: ${l.url}`),
    ...(e.home ? [`- Arrangørens side: ${e.home}`] : []),
    `**Id:** \`${e.id}\``,
    "",
    "**Hvad er forkert?**",
    "",
  ].join("\n");
  const q = new URLSearchParams({ title: `Begivenhed: ${e.title}`.slice(0, 200), labels: "event-report", body });
  return `https://github.com/hoaj/cph-activities/issues/new?${q}`;
}

/** The place on Google Maps: by its name and address, else by its pin; none when neither is known. */
export function mapsUrl(p: Place | undefined): string | null {
  const query = p?.address ? [p.name, addressOf(p)].filter(Boolean).join(", ") : p?.point ? `${p.point.lat},${p.point.lng}` : "";
  return query ? `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query })}` : null;
}

interface Detail {
  title: string;
  time: string;
  timeNote: string;
  place: string;
  address: string;
  maps: string | null;
  price: string;
  soldOut: boolean;
  text: string | null;
  link: { url: string; label: string } | null;
  from: string;
}
/** A pressed event. `day` is the day it is on, for one without a time. */
export function detail(e: Event, p: Place | undefined, day: string, now: Time | null): Detail {
  const state = stateOf(e, now);
  // the organiser's own page before a source's
  const first = e.home ? { url: e.home } : e.links[0];
  const host = first && new URL(first.url).hostname.replace(/^www\./, "");
  const going = state === "going" ? t.going : state === "over" && e.end ? t.over : "";
  return {
    title: e.title,
    time: e.start === null ? t.seePage : e.end ? span(e) : t.at(span(e)),
    timeNote: capital(named(e.start?.slice(0, 10) ?? day, "long")) + going,
    place: p?.name || p?.address || t.noPlace,
    address: [whereMore(p), !p?.point && (whereMore(p) ? t.notOnMap : capital(t.notOnMap))].filter(Boolean).join(" · "),
    maps: mapsUrl(p),
    price: capital(price(e) ?? t.noPrice),
    soldOut: e.soldOut,
    text: e.description,
    link: first && host ? { url: first.url, label: t.more(host) } : null,
    from: e.links.length ? t.foundAt(and([...new Set(e.links.map((l) => SOURCE_NAMES[l.source]))])) : "",
  };
}

/** Every date is fetched at least once a day, at 3; that takes less than two hours. */
const OLD_MS = 26 * 3600_000;
/** What the page says of sources whose events are old or missing: the source's names, and the rest of the sentence. */
export function notes(collectedAt: Day["collectedAt"], nowMs: number): { sources: string; text: string }[] {
  const missing = collectedAt.filter((c) => !c.at).map((c) => SOURCE_NAMES[c.source]);
  const today = copenhagen(nowMs).slice(0, 10);
  const old = collectedAt.flatMap(({ source, at }) => {
    if (!at || nowMs - Date.parse(at) <= OLD_MS) return [];
    const [date, time] = copenhagen(at).split("T") as [string, string];
    const on = date === addDays(today, -1) ? t.yesterday : named(date, "long");
    return [{ sources: SOURCE_NAMES[source], text: t.old(on, time) }];
  });
  return [...old, ...(missing.length ? [{ sources: and(missing), text: t.missing }] : [])];
}
