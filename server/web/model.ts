/** What the page says of a day, as pure functions (hoaj/hvaskerder#85). */
import { city } from "./city";
import type { Category } from "../src/analyse";
import type { Day, Event, Place, Source } from "../src/api";
import { cleanText } from "../src/collect/normalise";
// run when the page is bundled: the page holds the names, not the sources' code
import { sourceNames } from "../src/collect/sources/names" with { type: "macro" };
import { addDays, copenhagen, days } from "../src/clock";
import { dayOfTime } from "../src/events/showings";
import { t } from "./i18n";

export type { Category, Day, Event, Place };

/** None in a city that is not divided. */
export const AREAS = city.areas;
export const areaName = (id: string | null): string => AREAS.find((a) => a.id === id)?.name ?? "";

export const SOURCE_NAMES = sourceNames();
const and = (names: string[]): string => names.join(", ").replace(/, ([^,]*)$/, ` ${t.and} $1`);

/** Copenhagen's time, "2026-12-05T13:12". Every time here is one, so they are compared as text. */
export type Time = string;
export const timeNow = (): Time => copenhagen(Date.now());
export const todayOf = dayOfTime;
/** Before 05:00, when the day is still yesterday's. */
export const isNight = (now: Time): boolean => todayOf(now) !== now.slice(0, 10);
export const clock = (t: Time): string => t.slice(11);
/** Its start's clock, or a dash when it has none. */
export const startClock = (e: Event): string => (e.start ? clock(e.start) : "–");

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "lørdag 5. december", "lørdag 5. dec."; "Saturday 5 December", "Saturday 5 Dec". */
const format = (month: "long" | "short") => new Intl.DateTimeFormat(t.locale, { weekday: "long", day: "numeric", month, timeZone: "UTC" });
const FORMATS: Record<string, Intl.DateTimeFormat> = {};
const named = (date: string, month: "long" | "short"): string => (FORMATS[t.locale + month] ??= format(month)).format(new Date(`${date}T12:00:00Z`)).replace(" den ", " ").replace(",", "");
const weekday = (date: string): string => named(date, "long").split(" ")[0]!;

/** Above the list. Never two lines. */
export const heading = (day: string, now: Time): string => (day === todayOf(now) && isNight(now) ? t.night(weekday(day), weekday(addDays(day, 1))) : capital(named(day, "short")));
/** Over a day of a place's coming days: "I dag · Søndag 6. dec.", "Mandag 7. dec.". */
export function dayTitle(day: string, n: number, now: Time): string {
  const full = capital(named(day, "short"));
  const { main } = dayChoice(day, n, now);
  return full.startsWith(main) ? full : `${main} · ${full}`;
}
/** In the list of days: the day's name ("I dag", "I morgen", "Lørdag") over its date ("5. dec."). */
export function dayChoice(day: string, n: number, now: Time): { main: string; sub: string } {
  const [weekday, ...date] = named(day, "short").split(" ");
  const main = n === 0 ? (isNight(now) ? t.tonight : t.today) : n === 1 && !isNight(now) ? t.tomorrow : capital(weekday!);
  return { main, sub: date.join(" ") };
}
/** On the day button: the chosen day, `n` days from today. After midnight "i morgen" may be either day, so it is named. */
export const dayLabel = (day: string, n: number, now: Time): string => (n === 1 && !isNight(now) ? t.tomorrow : capital(named(day, "short")));

type State = "later" | "going" | "started" | "over" | "untimed";
/** How long one with no end is taken to go on after it begins: a concert, a quiz, a talk. */
export const OPEN_MINUTES = 180;
/** Minutes from one time to a later one. */
const between = (a: Time, b: Time): number => (Date.parse(`${b}Z`) - Date.parse(`${a}Z`)) / 60_000;
/** `now` is null on another day than today: nothing has begun. One with no end has «started» for OPEN_MINUTES, then it is over. */
export function stateOf(e: Event, now: Time | null): State {
  if (e.start === null) return "untimed";
  if (now === null || e.start > now) return "later";
  if (e.end !== null) return e.end > now ? "going" : "over";
  return between(e.start, now) < OPEN_MINUTES ? "started" : "over";
}
/** Whether it has begun and goes on, or may: «startet» beside its time. */
export const begun = (e: Event, now: Time | null): boolean => ["going", "started"].includes(stateOf(e, now));
/** The time chosen, in minutes after the day's midnight: from 05:00 to 05:00 the next morning, as the day runs. */
export const MIN = 300;
export const MAX = 1740;
/** "19:30" of 1170, "01:00" of 1500. */
export const hm = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** The minute of `day` that a time is, after midnight the next morning too. */
/** The first time «Resten af dagen» starts from: now, on the quarter's grid, within the day's minutes. */
export const startMinute = (now: Time): number => Math.min(Math.max(minutes(todayOf(now), now), MIN), MAX - 15);
export const minutes = (day: string, at: Time): number => (at.slice(0, 10) === day ? 0 : 1440) + Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16));
export const timeAt = (day: string, m: number): Time => `${m < 1440 ? day : addDays(day, 1)}T${hm(m)}`;
/** The times to choose between under «Hvornår?»: «Resten af dagen» today, «Hele dagen» another day, each alone; or parts of the day, one or more. */
export type Slot = "all" | "now" | "morning" | "day" | "evening" | "night";
export const PARTS: Slot[] = ["morning", "day", "evening", "night"];
const SPANS: Record<Exclude<Slot, "now">, [number, number]> = { all: [MIN, MAX], morning: [MIN, 600], day: [600, 1020], evening: [1020, 1380], night: [1380, MAX] };
/** The first and last minutes of the times chosen, earliest first. None chosen is the rest of today, or the whole of another day. */
export function slotSpans(times: Slot[], nowMinute: number, today: boolean): [number, number][] {
  if (!times.length) return [today ? [nowMinute, MAX] : SPANS.all];
  return times.map((s): [number, number] => (s === "now" ? [nowMinute, MAX] : SPANS[s])).toSorted((a, b) => a[0] - b[0]);
}
/** A time pressed: «Hele dagen» and «Resten af dagen» alone, or off again; a part of the day added or taken away. */
export function toggleSlot(times: Slot[], s: Slot): Slot[] {
  if (s === "all" || s === "now") return times.includes(s) ? [] : [s];
  return times.includes(s) ? times.filter((x) => x !== s) : PARTS.filter((p) => p === s || times.includes(p));
}
/** In the time chosen: it begins in it, or goes on at its start. One with no time always is. */
export const inWindow = (e: Event, from: Time, to: Time, live = false): boolean =>
  e.start === null || (e.start < to && (e.start >= from || (e.end !== null && e.end > from) || (live && stateOf(e, from) === "started")));
/** The parts of the list: what goes on at the start of the time chosen, what begins later, what has no time. */
export function sections(events: Event[], from: Time): { going: Event[]; later: Event[]; untimed: Event[] } {
  return { going: events.filter((e) => e.start !== null && e.start < from), later: events.filter((e) => e.start !== null && e.start >= from), untimed: events.filter((e) => e.start === null) };
}

/** An event's place, under the event's own name where the place is named after another event there (#309). */
export const placeAs = (e: Event, p: Place | undefined): Place | undefined => (p && e.venue ? { ...p, name: e.venue } : p);

/** The events each pin stands for: those with a point. */
export function pins(events: Event[], places: Map<string, Place>): Map<string, Event[]> {
  const by = new Map<string, Event[]>();
  for (const e of events) if (e.placeId && places.get(e.placeId)?.point) (by.get(e.placeId) ?? by.set(e.placeId, []).get(e.placeId)!).push(e);
  return by;
}

/** An id in the page's address, written as the browser keeps it. */
export const inAddressBar = (id: string): string => encodeURIComponent(id).replace(/%3A/g, ":").replace(/%40/g, "@").replace(/'/g, "%27");
/** The areas of a shared address, ?a=<id>,<id>, in their own order; one there is not is left out. */
export const areasFrom = (param: string | null): string[] => AREAS.map((a) => a.id).filter((id) => param?.split(",").includes(id));
/** The events in the areas chosen; none chosen is the whole city. */
export const inArea = (events: Event[], places: Map<string, Place>, areas: string[]): Event[] => (areas.length ? events.filter((e) => areas.includes((e.placeId && places.get(e.placeId)?.area) || "")) : events);

/** The filters of #145. An event not yet analysed passes all but the categories, «For børn» and «For voksne», which is what is not for children, not only what is 18+. */
export interface Filters {
  q: string;
  /** Categories chosen whole. */
  kinds: Category[];
  /** Kinds chosen inside a category not chosen whole, as "scene/comedy". */
  subs: string[];
  free: boolean;
  kids: boolean;
  adults: boolean;
  /** With «For børn», the youngest child's age and the oldest's, the same for one child; 0 is under 1, 12 is 12 or older. */
  ages: [number, number] | null;
}
export const NO_FILTERS: Filters = { q: "", kinds: [], subs: [], free: false, kids: false, adults: false, ages: null };
/** «For børn» and «For voksne» turn each other off: no event is both. «For børn» off forgets the ages. */
export function toggled(f: Filters, key: "kids" | "adults" | "free"): Filters {
  const r = { ...f, ...(key === "kids" && { adults: false }), ...(key === "adults" && { kids: false }), [key]: !f[key] };
  return r.kids ? r : { ...r, ages: null };
}
/** A slider in the age box moved to `a`, under 0 for all ages. With one child that is its age; with more, the youngest's slider (0) stops at the oldest's (1), and the other way. */
export function slideAge(ages: [number, number] | null, child: 0 | 1 | null, a: number): [number, number] | null {
  if (a < 0) return null;
  if (!ages || child === null) return [a, a];
  return child === 0 ? [Math.min(a, ages[1]), ages[1]] : [ages[0], Math.max(a, ages[0])];
}
/** "<1", "4", "12+". */
export const ageName = (a: number): string => (a === 0 ? "<1" : a === 12 ? "12+" : String(a));
/** "1–4 år", "4 år", "<1 år". */
export const agesLabel = ([lo, hi]: [number, number]): string => t.ages(lo === hi ? ageName(lo) : `${ageName(lo)}–${ageName(hi)}`);
/** No age given: neither the youngest's nor the oldest's. */
const noAge = (a: { minAge: number | null; maxAge: number | null }): boolean => a.minAge === null && a.maxAge === null;
/** The oldest age; one under the youngest is a wrong answer, read as none. */
const oldest = (a: { minAge: number | null; maxAge: number | null }): number | null => (a.maxAge !== null && a.maxAge >= (a.minAge ?? 0) ? a.maxAge : null);
/** An event fits the ages when it is for all of them: from the youngest age or younger, and to the oldest or older.
 * An oldest age under the youngest is a wrong answer, read as none. One with neither age always fits: its card says the age is not given. */
export function fitsAges(a: { minAge: number | null; maxAge: number | null } | null, ages: [number, number] | null): boolean {
  if (!ages) return true;
  if (!a) return false;
  if (noAge(a)) return true;
  const hi = oldest(a);
  return (a.minAge ?? 0) <= ages[0] && (hi === null || hi >= ages[1]);
}
/** What is chosen under «Hvornår?», «Hvor?» and the filters, as a shared address has it. */
export interface Choice {
  /** The day, or a period's first; null: today, whichever day that is. */
  chosen: string | null;
  until: string | null;
  everyDay: boolean;
  times: Slot[];
  areas: string[];
  filters: Filters;
}
/** The address of what is chosen: ?d=<day>, <first>,<last> or all; t=<times>; k=<categories and kinds>; f=<flags>; age=<youngest>-<oldest>; a=<areas>. Only what is chosen is in it; with nothing it is empty. */
export function choiceLink({ chosen, until, everyDay, times, areas, filters: f }: Choice, today: string): string {
  const parts = {
    d: everyDay ? "all" : until ? `${chosen ?? today},${until}` : (chosen ?? ""),
    t: times.join(","),
    k: [...f.kinds, ...f.subs].join(","),
    f: FLAG_KEYS.filter((x) => f[x]).join(","),
    age: f.ages?.join("-") ?? "",
    a: areas.join(","),
  };
  const query = Object.entries(parts).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&");
  return query && `?${query}`;
}
const FLAG_KEYS = ["free", "kids", "adults"] as const;
/** What a shared address chose; null when it has none of it. What there is not is left out, and a day gone by is today. */
export function choiceFrom(params: URLSearchParams, today: string): Choice | null {
  if (!["d", "t", "k", "f", "age", "a"].some((k) => params.has(k))) return null;
  const list = (k: string) => params.get(k)?.split(",") ?? [];
  const [first = "", last = first] = list("d");
  const from = first < today ? today : first;
  const all = days(today);
  const known = all.includes(from) && all.includes(last) && last >= from;
  const everyDay = first === "all";
  const chosen = known && from !== today ? from : null;
  const until = known && last > from ? last : null;
  const t = list("t");
  const alone = t.includes("all") ? "all" : t.includes("now") && !chosen && !until && !everyDay ? "now" : null;
  const k = list("k");
  const kinds = KINDS().filter((c) => k.includes(c));
  const subs = KINDS().filter((c) => !kinds.includes(c)).flatMap((c) => SUBS(c).map((s) => subKey(c, s))).filter((x) => k.includes(x));
  const f = list("f");
  const kids = f.includes("kids");
  const [, lo, hi] = /^(\d+)-(\d+)$/.exec(params.get("age") ?? "")?.map(Number) ?? [];
  const ages: Filters["ages"] = kids && lo !== undefined && hi !== undefined && lo <= hi && hi <= 12 ? [lo, hi] : null;
  return {
    chosen, until, everyDay,
    times: alone ? [alone] : PARTS.filter((p) => t.includes(p)),
    areas: areasFrom(params.get("a")),
    filters: { ...NO_FILTERS, kinds, subs, free: f.includes("free"), kids, adults: !kids && f.includes("adults"), ages },
  };
}
/** In the order of the chips. The page has its words, not the server's module. */
export const KINDS = (): Category[] => Object.keys(t.categories) as Category[];
/** Each category's colour, light and dark (style.css). */
export const COLORS = Object.fromEntries((["koncert", "klub", "scene", "kunst", "marked", "mad", "workshop", "wellness", "sport", "spil", "leg", "andet"] satisfies Category[]).map((c) => [c, `var(--${c})`])) as Record<Category, string>;
/** A category's kinds, in the order of their chips. */
export const SUBS = (c: Category): string[] => Object.keys(t.subcategories[c] ?? {});
/** "scene/comedy": a kind in the filters. */
export const subKey = (c: Category, s: string): string => `${c}/${s}`;
/** How much of a category is chosen: whole, some of its kinds (how many), or none. */
export function kindChosen(f: Filters, c: Category): { whole: boolean; some: number } {
  return { whole: f.kinds.includes(c), some: f.subs.filter((k) => k.startsWith(`${c}/`)).length };
}
/** The whole category on or off; either way none of its kinds is chosen on its own. */
export function toggleWhole(f: Filters, c: Category): Filters {
  const subs = f.subs.filter((k) => !k.startsWith(`${c}/`));
  return { ...f, kinds: f.kinds.includes(c) ? f.kinds.filter((k) => k !== c) : [...f.kinds, c], subs };
}
/** One kind on or off. Off in a category chosen whole leaves its other kinds; all its kinds on is the category whole. */
export function toggleSub(f: Filters, c: Category, s: string): Filters {
  const all = SUBS(c).map((x) => subKey(c, x));
  const mine = f.kinds.includes(c) ? all : f.subs.filter((k) => k.startsWith(`${c}/`));
  const key = subKey(c, s);
  const next = mine.includes(key) ? mine.filter((k) => k !== key) : [...mine, key];
  const others = f.subs.filter((k) => !k.startsWith(`${c}/`));
  const kinds = f.kinds.filter((k) => k !== c);
  return next.length === all.length ? { ...f, kinds: [...kinds, c], subs: others } : { ...f, kinds, subs: [...others, ...next] };
}
/** An event is of the categories and kinds chosen; none chosen is every one. */
const ofKind = (e: Event, f: Filters): boolean =>
  (!f.kinds.length && !f.subs.length) || (!!e.analysis && (f.kinds.includes(e.analysis.category) || (!!e.analysis.subcategory && f.subs.includes(subKey(e.analysis.category, e.analysis.subcategory)))));
/** One not yet analysed is grey. */
export const colorOf = (e: Event | undefined): string => (e?.analysis ? COLORS[e.analysis.category] : "var(--none)");
/** The search counts as one. */
export const filtersOn = (f: Filters): number => (f.q.trim() ? 1 : 0) + f.kinds.length + f.subs.length + Number(f.free) + Number(f.kids) + Number(f.adults);
/** The price's own word, or the analysis's when the price says nothing. */
export const isFree = (e: Event): boolean => e.price.kind === "free" || (e.price.kind === "unknown" && e.analysis?.free === true);
const words = (q: string): string[] => q.toLocaleLowerCase().split(/\s+/).filter(Boolean);
/** Every word of the search is in the title, the text, the place's name or its address. */
function found(e: Event, p: Place | undefined, w: string[]): boolean {
  if (!w.length) return true;
  const text = [e.title, e.description, p?.name, e.venue, p?.address].join(" ").toLocaleLowerCase();
  return w.every((x) => text.includes(x));
}
const passes = (e: Event, p: Place | undefined, f: Filters, w: string[]): boolean =>
  found(e, p, w) && (!f.free || isFree(e)) && (!f.kids || (e.analysis?.forKids === true && fitsAges(e.analysis, f.ages))) && (!f.adults || e.analysis?.forKids === false);
export function filtered(events: Event[], places: Map<string, Place>, f: Filters): Event[] {
  const w = words(f.q);
  return events.filter((e) => passes(e, e.placeId ? places.get(e.placeId) : undefined, f, w) && ofKind(e, f));
}
/** On the pill over the map, the days chosen: "I dag", "I morgen", "Lør 19. dec.", "18.–20. dec.", or the 14, "Alle 14 dage". */
export function periodLabel(from: string, to: string, all: boolean, now: Time): string {
  if (all) return t.everyDay;
  if (from !== to) {
    const f = (d: string, o: Intl.DateTimeFormatOptions) => (RANGE[t.locale + o.month] ??= new Intl.DateTimeFormat(t.locale, { ...o, timeZone: "UTC" })).format(new Date(`${d}T12:00:00Z`));
    // "18.–20. dec.", and the month twice only when they are two
    return `${from.slice(0, 7) === to.slice(0, 7) ? f(from, { day: "numeric" }) : f(from, { day: "numeric", month: "short" })}–${f(to, { day: "numeric", month: "short" })}`;
  }
  const today = todayOf(now);
  if (from === today) return isNight(now) ? t.tonight : t.today;
  if (from === addDays(today, 1) && !isNight(now)) return t.tomorrow;
  const [weekday, ...date] = named(from, "short").split(" ");
  return `${capital(weekday!.slice(0, 3))} ${date.join(" ")}`;
}
const RANGE: Record<string, Intl.DateTimeFormat> = {};
/** Under the days on the pill, the times chosen: none is «Resten af dagen» today (`fromNow`) and «Hele dagen» otherwise; one by its name; parts of the day together, "Dag og aften". */
export function slotLabel(times: Slot[], fromNow: boolean): string {
  if (!times.length) return t.slots[fromNow ? "now" : "all"][0]!;
  if (times.length === 1) return t.slots[times[0]!][0]!;
  return capital(new Intl.ListFormat(t.locale, { type: "conjunction" }).format(times.map((s) => t.slotWord[s])));
}
/** A day pressed in the calendar: that day alone, or, pressed after another (`pending`), the days from the one to the other. A third press begins again. */
export function pressDay(pending: string | null, d: string): { from: string; to: string; pending: string | null } {
  if (pending && pending !== d) return { from: pending < d ? pending : d, to: pending < d ? d : pending, pending: null };
  return { from: d, to: d, pending: d };
}
/** The 14 days from `first` in weeks from Monday: null for the days before it in its week. */
export const weeks = (first: string): (string | null)[] => [...Array<null>((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7).fill(null), ...days(first)];
/** The days of the week from Monday, short: "M", "T"... over the calendar. */
export const weekdays = (): string[] => [...Array(7).keys()].map((i) => capital(new Intl.DateTimeFormat(t.locale, { weekday: "narrow", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 11, 7 + i, 12)))));
/** The answer to «Hvor skal det være?»: the first area chosen and how many more, or the whole city. */
export const whereLabel = (areas: string[]): string => (areas.length ? areaName(areas[0]!) + (areas.length > 1 ? ` +${areas.length - 1}` : "") : t.allCity);
/** «For børn», or with ages «Børn 1–4 år». */
export const kidsName = (f: Filters): string => (f.ages ? t.kidsAges(agesLabel(f.ages)) : t.kidsFilter);
/** The answer to «Hvad?»: the first category and how many more, then «for børn» or «for voksne», and «gratis»; nothing chosen is everything. */
export function whatLabel(f: Filters): string {
  const names = [...f.kinds.map((c) => t.categories[c]), ...f.subs.map((k) => { const [c, s] = k.split("/") as [Category, string]; return t.subcategories[c]?.[s] ?? k; })];
  const parts = [names.length ? names[0]! + (names.length > 1 ? ` +${names.length - 1}` : "") : "", f.kids ? kidsName(f) : "", f.adults ? t.adultsFilter : "", f.free ? t.freeFilter : ""].filter(Boolean);
  return parts.length ? parts.map((p, i) => (i ? p.toLocaleLowerCase(t.locale) : p)).join(", ") : t.everything;
}
/** "Børn 1–3 år", "Børn <1 år", "Børn 3+", "Børn · alle aldre", "Børn · alder ikke oplyst". */
function kidsTag(a: { minAge: number | null; maxAge: number | null }): string {
  if (noAge(a)) return t.kidsTag;
  const hi = oldest(a);
  if (hi !== null) return t.kidsAges(agesLabel([a.minAge ?? 0, hi]));
  return a.minAge ? t.kidsFrom(a.minAge) : t.kidsAll;
}
export type Tag = { text: string; kind: "sold" | "kids" | "adults" };
/** The small marks under an event in the list and on its card, each with its own colour. */
export function tags(e: Event): Tag[] {
  const a = e.analysis;
  // free is said by the price
  const all: (Tag | false | null | undefined)[] = [
    e.soldOut && { text: t.soldOut, kind: "sold" },
    a?.forKids && { text: kidsTag(a), kind: "kids" },
    a?.adultsOnly && { text: t.adultsTag, kind: "adults" },
  ];
  return all.filter((x): x is Tag => !!x);
}

/**
 * The source's own words, when they hold a number (a lowest price read out of them may be an age) or say on what
 * condition it is free («Gratis med entrébillet»). When no source gives
 * a price, what the analysis read in the event's text: that it is free, else the lowest adult price.
 */
export function price(e: Event): string | null {
  const { kind, min, max, text } = e.price;
  if (kind === "free") return t.free;
  if (text && /\d|\bgratis\b/i.test(text)) return text.replace(/\bDKK\b/g, "kr.");
  if (kind !== "unknown" && min !== null) return max !== null && max !== min ? `${min}–${max} kr.` : `${min} kr.`;
  if (isFree(e)) return t.free;
  const read = e.analysis?.lowestPrice;
  return read ? `${read} kr.` : null;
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

/** The name of an event's kind inside its category, "Stand-up og comedy"; "" when it has none. */
export const subName = (a: Event["analysis"]): string => (a?.subcategory && t.subcategories[a.category]?.[a.subcategory]) || "";
/** In grey under an event in the list, after its category's dot: its kind, else its category; sold out is one of its marks. */
export function meta(e: Event, p: Place | undefined): string {
  const cost = price(e);
  return [e.analysis && (subName(e.analysis) || t.categories[e.analysis.category]), e.end && t.until(clock(e.end)), cost && cleanText(cost, 60), !p?.point && t.notOnMap].filter(Boolean).join(" · ");
}

/** "10:00–17:00", or "10:00" when it has no end. */
const span = (e: Event): string => (e.start ? `${clock(e.start)}${e.end ? `–${clock(e.end)}` : ""}` : "");

/** Which city's page a report is from: "København (kbh.hvaskerder.dk)". */
const from = (host: string): string => `**By:** ${city.words.da.name} (${host})`;

/** The map's «Meld fejl eller manglende begivenhed»: GitHub's form for a new issue, as «Meld fejl» on an event, with what was looked at; in Danish, for the maintainer. */
export function anyReportUrl(host: string, day: string, answers: string[]): string {
  const body = [from(host), "", "**Hvad er galt, eller hvad mangler?**", "", "**Begivenheden, hvis det gælder en (navn, dag, sted, link):**", "", "---", `Set på siden: ${[day, ...answers].join(" · ")}`].join("\n");
  const q = new URLSearchParams({ title: "Fejl eller manglende begivenhed: ", labels: "event-report", body });
  return `https://github.com/hoaj/hvaskerder/issues/new?${q}`;
}

/** The maintainer's way to report a wrong event: GitHub's form for a new issue, filled in. It needs a GitHub login. */
export function reportUrl(host: string, e: Event, p: Place | undefined, day: string): string {
  const body = [
    from(host),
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
  return `https://github.com/hoaj/hvaskerder/issues/new?${q}`;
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
/**
 * Where an event card's back button goes: to its pin's events when it has several and was not pressed in the list on a phone;
 * else, on a phone, to what the sheet showed: the search, or a list, which a place's every day is too; from the map alone, nowhere.
 */
export function cardBack(o: { phone: boolean; pinEvents: number; fromRow: boolean; view: "map" | "list" | "search"; venue: boolean }): "place" | "list" | "search" | null {
  if (o.pinEvents > 1 && !(o.phone && o.fromRow)) return "place";
  if (!o.phone) return null;
  if (o.venue) return "list";
  return o.view === "map" ? null : o.view;
}

export function detail(e: Event, p: Place | undefined, day: string, now: Time | null): Detail {
  const state = stateOf(e, now);
  // the organiser's own page before a source's
  const first = e.home ? { url: e.home } : e.links[0];
  const host = first && new URL(first.url).hostname.replace(/^www\./, "");
  const going = state === "going" ? t.going : state === "over" && e.end ? t.over : "";
  return {
    title: e.title,
    time: e.start === null ? t.seePage : e.end ? span(e) : t.at(span(e)) + (state === "started" ? ` · ${t.started}` : ""),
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

/**
 * How old a date's last whole fetch may be before the page says so. When the last try failed or was incomplete, 30
 * hours: many venues' today is always incomplete, and was last whole the evening before. When it succeeded, the date is
 * only waiting its turn, at most 3 days (WAIT_MAX in src/collect/schedule.ts): older than that, nothing is fetched.
 */
const OLD_MS = { failed: 30 * 3600_000, ok: 76 * 3600_000 };
/** What the page says of sources whose events are old or missing: the source's names, and the rest of the sentence. */
export function notes(collectedAt: Day["collectedAt"], nowMs: number): { sources: string; text: string }[] {
  const missing = collectedAt.filter((c) => !c.at).map((c) => SOURCE_NAMES[c.source]);
  const today = copenhagen(nowMs).slice(0, 10);
  const old = collectedAt.flatMap(({ source, at, ok }) => {
    if (!at || nowMs - Date.parse(at) <= (ok ? OLD_MS.ok : OLD_MS.failed)) return [];
    const [date, time] = copenhagen(at).split("T") as [string, string];
    const on = date === addDays(today, -1) ? t.yesterday : named(date, "long");
    return [{ sources: SOURCE_NAMES[source], text: t.old(on, time) }];
  });
  return [...old, ...(missing.length ? [{ sources: and(missing), text: t.missing }] : [])];
}
