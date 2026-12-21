// Pure helpers that turn a session on Frederiksberg Badene's Halbooking list into the command's row.

export const LIST_URL = "https://frederiksbergbadene.halbooking.dk/newlook/proc_liste.asp?type=266";
export const GUS_URL = "https://frederiksbergbadene.frederiksberg.dk/frederiksberg-svoemmehal/frederiksberg-kurbad/gus-gus-gus";

// The baths' own places, as the list names them ("Frederiksberg Svømmehal: FREDERIKSBERG KURBAD"), and their addresses
// from frederiksbergbadene.frederiksberg.dk. Both are in Frederiksberg Kommune.
const PLACES: { test: RegExp; venue: string; address: string }[] = [
  { test: /flintholm/i, venue: "Flintholm Svømmehal", address: "Bernhard Bangs Alle 41, 2000 Frederiksberg" },
  { test: /frederiksberg (?:svømmehal|kurbad)/i, venue: "Frederiksberg Svømmehal", address: "Helgesvej 29, 2000 Frederiksberg" },
];

export type Entry = { id: string | null; title: string | null; lines: string[] | null };
export type Page = { start: string | null; heading: string | null; about: string | null; more?: string | null; sessions: Entry[] };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "cph";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The day `days` after a YYYY-MM-DD. */
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const DATE = /(?<!\d)(\d{1,2})\.\s*(\p{L}{3,})\.?\s+(\d{4})(?!\d)/u;

/** `Man 21. dec 2026` (or `Mandag 21. december 2026`) as 2026-12-21; null for anything else. */
export function dateOf(text: string | null | undefined): string | null {
  const m = DATE.exec(text ?? "");
  const month = m ? MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1 : 0;
  const iso = m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : "";
  return isRealDate(iso) ? iso : null;
}

/** The list's first day, from its date field (`21-12-2026`); null for anything else. */
export function startOf(text: string | null | undefined): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text?.trim() ?? "");
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : "";
  return isRealDate(iso) ? iso : null;
}

/** How many days after its first the list reaches, from its heading (`Tider fra 21. december og 30 dage frem.`); null when it does not say. */
export function daysOf(heading: string | null | undefined): number | null {
  const m = /(\d+)\s+dage?\s+frem/i.exec(heading ?? "");
  return m ? Number(m[1]) : null;
}

const TIME = /^(\d{1,2})[:.](\d{2})(?:\s*[-–]\s*(\d{1,2})[:.](\d{2}))?$/;
/** `17:00 - 18:05` as its start and its end. */
export function hoursOf(text: string | null | undefined): { time: string | null; endTime: string | null } {
  const m = TIME.exec(text?.trim() ?? "");
  const at = (h?: string, min?: string) => (h && min && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
  return { time: at(m?.[1], m?.[2]), endTime: at(m?.[3], m?.[4]) };
}

/** `DKK  195,00` as 195; null for anything else. */
export function priceOf(text: string | null | undefined): number | null {
  const m = /\bDKK\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?/i.exec(text ?? "");
  return m ? Number(m[1]!.replace(/\./g, "")) + Number(m[2] ?? 0) / 100 : null;
}

/** A session only members or subscribers may book: never a row (the map lists only what anyone can pay for once). */
export const forMembers = (text: string) => /medlem|abonnement|abonnent/i.test(text);

/** One session as a row; null for one with no readable id, title or date, which the command counts as unreadable. */
export function toRow(e: Entry, about: string | null): Row | null {
  const id = /^item(\d+)$/.exec(e.id ?? "")?.[1];
  const raw = (e.title ?? "").replace(/\s+/g, " ").trim();
  const onlineOnly = /\s*[-–]\s*kun online(?:køb|salg)?\s*$/i;
  const title = raw.replace(onlineOnly, "").trim();
  const lines = (e.lines ?? []).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const date = lines.map(dateOf).find(Boolean) ?? null;
  if (!id || !title || !date) return null;
  const { time, endTime } = hoursOf(lines.find((l) => TIME.test(l)));
  const placeLine = lines.find((l) => PLACES.some((p) => p.test.test(l))) ?? lines.find((l) => /:/.test(l) && !TIME.test(l)) ?? null;
  const place = PLACES.find((p) => p.test.test(placeLine ?? ""));
  const places = /(\d+)\s+ledige?\s+plads(?:er)?/i.exec(lines.join("\n"));
  const priceLine = lines.find((l) => priceOf(l) !== null) ?? null;
  const priceDKK = priceOf(priceLine);
  const status = lines.slice(1).join("\n");
  const soldOut = (places && Number(places[1]) === 0) || /udsolgt|ingen ledige|fuldt? booket|optaget|venteliste/i.test(status) ? true : null;
  const description = [about, onlineOnly.test(raw) ? "Kun onlinekøb" : null, places?.[0] ?? null]
    .filter(Boolean)
    .map((s) => `${s!.replace(/[.\s]+$/, "")}.`)
    .join(" ");
  return {
    id,
    title,
    date,
    time,
    endTime,
    venue: place?.venue ?? placeLine?.split(":")[0]?.trim() ?? "Frederiksberg Badene",
    address: place?.address ?? null,
    area: "cph",
    priceDKK,
    free: priceDKK !== null ? priceDKK === 0 : null,
    priceText: priceLine ? priceLine.replace(/\s+/g, " ") : null,
    soldOut,
    cancelled: /aflyst/i.test(`${raw}\n${status}`),
    url: /gus/i.test(title) ? GUS_URL : LIST_URL,
    ticketUrl: LIST_URL,
    description: description || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(page: Page, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of page.sessions) {
    const row = toRow(entry, page.about);
    if (!row) {
      // A session dated outside the period says nothing about it.
      const date = (entry.lines ?? []).map(dateOf).find(Boolean);
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (forMembers(`${entry.title ?? ""}\n${(entry.lines ?? []).join("\n")}`)) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The list holds the sessions from its first day (today) and a number of days on; the days after it are not read.
  const start = startOf(page.start);
  const days = daysOf(page.heading);
  const last = start && days !== null ? addDays(start, days - 1) : null;
  return {
    source: "Frederiksberg Badene (frederiksbergbadene.halbooking.dk)",
    total: rows.length,
    // Today's sessions may leave the list once they are over; a period past the list's last day is not all there,
    // nor is a list whose infinite scroll has a further page to load.
    complete: sel.from > sel.today && !!start && start <= sel.from && !!last && sel.to <= last && !page.more && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
