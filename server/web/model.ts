/** What the page says of a day, as pure functions (hoaj/cph-activities#85). */
import areas from "../data/areas-simple.geojson" with { type: "json" };
import type { Day, Event, Place, Source } from "../src/api";
import { addDays, copenhagen } from "../src/clock";
import { dayOf } from "../src/events/showings";

export type { Day, Event, Place, Source };

export const AREAS = areas.features.map((f) => f.properties);
const areaName = (id: string | null): string => AREAS.find((a) => a.id === id)?.name ?? "";

export const SOURCE_NAMES: Record<Source, string> = {
  kulturkbh: "KulturKBH", billetto: "Billetto", kultunaut: "KultuNaut", brugbyen: "Brug Byen", teaterbilletter: "Teaterbilletter",
  kglteater: "Det Kgl. Teater", absalon: "Absalon", visitorservice: "Visitor Service", culturebox: "Culture Box", hangaren: "Hangaren",
};
export const and = (names: string[]): string => names.join(", ").replace(/, ([^,]*)$/, " og $1");

/** Copenhagen's time, "2026-12-05T13:12". Every time here is one, so they are compared as text. */
export type Time = string;
export const timeNow = (): Time => copenhagen(Date.now());
export const todayOf = (now: Time): string => dayOf(now.slice(0, 10), now.slice(11));
export const isNight = (now: Time): boolean => now.slice(11) < "05:00";
export const clock = (t: Time): string => t.slice(11);

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "lørdag 5. december", "lørdag 5. dec." */
const named = (date: string, month: "long" | "short"): string =>
  new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)).replace(" den ", " ");
const weekday = (date: string): string => named(date, "long").split(" ")[0]!;

/** Above the list. Never two lines. */
export const heading = (day: string, now: Time): string => (day === todayOf(now) && isNight(now) ? `Natten til ${weekday(addDays(day, 1))}` : capital(named(day, "short")));
/** In the choice of days: `n` days from today. After midnight "i morgen" may be either day, so it is named. */
export const dayLabel = (day: string, n: number, now: Time): string => (n === 1 && !isNight(now) ? "I morgen" : capital(named(day, "short")));

export type State = "later" | "going" | "over" | "untimed";
/** `now` is null on another day than today: nothing has begun. One with no end is over when it has begun. */
export function stateOf(e: Event, now: Time | null): State {
  if (e.start === null) return "untimed";
  if (now === null || e.start > now) return "later";
  return e.end !== null && e.end > now ? "going" : "over";
}
/** The events of one start, in the order they have. */
export function byStart(events: Event[]): { start: Time | null; events: Event[] }[] {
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
    if (e.id === pressed || stateOf(e, now) !== "over") by.set(e.placeId, [...(by.get(e.placeId) ?? []), e]);
  }
  return by;
}

export const inArea = (events: Event[], places: Map<string, Place>, area: string): Event[] => (area === "all" ? events : events.filter((e) => e.placeId && places.get(e.placeId)?.area === area));

/** The source's own words, when they hold a number: a lowest price read out of them may be an age. */
export function price(e: Event): string | null {
  const { kind, min, max, text } = e.price;
  if (kind === "free") return "gratis";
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
  if (!p) return "Sted ikke oplyst";
  return [inAddress(p) ? "" : p.name, addressOf(p).replace(/,? *\d{4}.*$/, "") || areaName(p.area)].filter(Boolean).join(", ");
}
/** Under the place's name: its address and its area. */
export const whereMore = (p: Place | undefined): string => (p ? [addressOf(p), areaName(p.area)].filter(Boolean).join(" · ") : "");

/** In grey under an event in the list. */
export function meta(e: Event, p: Place | undefined): string {
  const cost = price(e);
  return [e.end && `til ${clock(e.end)}`, cost && (cost.length > 60 ? cost.slice(0, 59).trimEnd() + "…" : cost), e.soldOut && "udsolgt", !p?.point && "ikke på kortet"].filter(Boolean).join(" · ");
}

/** What there are tiles for: west, south, east, north. */
export const BOX: [number, number, number, number] = [12.42, 55.58, 12.77, 55.75];
/** A point that the map cannot be moved to is none. */
export const reachable = (day: Day): Day => ({
  ...day,
  places: day.places.map((p) => (p.point && (p.point.lng <= BOX[0] || p.point.lng >= BOX[2] || p.point.lat <= BOX[1] || p.point.lat >= BOX[3]) ? { ...p, point: null } : p)),
});

/** The maintainer's way to report a wrong event: GitHub's form for a new issue, filled in. It needs a GitHub login. */
export function reportUrl(e: Event, p: Place | undefined, day: string): string {
  const body = [
    `**Begivenhed:** ${e.title}`,
    `**Dag:** ${day}${e.start ? `, kl. ${clock(e.start)}${e.end ? `–${clock(e.end)}` : ""}` : ""}`,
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

export interface Detail {
  title: string;
  time: string;
  timeNote: string;
  place: string;
  address: string;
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
  const going = state === "going" ? ", i gang nu" : state === "over" && e.end ? ", er slut" : "";
  return {
    title: e.title,
    time: e.start === null ? "Tid: se siden" : e.end ? `${clock(e.start)}–${clock(e.end)}` : `Kl. ${clock(e.start)}`,
    timeNote: capital(named(e.start?.slice(0, 10) ?? day, "long")) + going,
    place: p?.name || p?.address || "Sted ikke oplyst",
    address: [whereMore(p), !p?.point && (whereMore(p) ? "ikke på kortet" : "Ikke på kortet")].filter(Boolean).join(" · "),
    price: capital(price(e) ?? "pris ikke oplyst"),
    soldOut: e.soldOut,
    text: e.description,
    link: first && host ? { url: first.url, label: `Læs mere på ${host}` } : null,
    from: e.links.length ? `Fundet hos ${and([...new Set(e.links.map((l) => SOURCE_NAMES[l.source]))])}` : "",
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
    const on = date === addDays(today, -1) ? "i går" : named(date, "long");
    return [{ sources: SOURCE_NAMES[source], text: ` er sidst hentet ${on} kl. ${time.replace(":", ".")}, så nye begivenheder derfra kan mangle.` }];
  });
  return [...old, ...(missing.length ? [{ sources: and(missing), text: " kunne ikke hentes for denne dag." }] : [])];
}
