// Pure helpers that turn the museum's calendar into the command's rows.
import type { Calendar } from "../operations/listEvents";

export const VENUE = "Nationalmuseet";
export const ADDRESS = "Ny Vestergade 10, 1471 København K";
const ORIGIN = "https://nationalmuseet.dk";
export const CALENDAR_URL = `${ORIGIN}/kalender`;

type Entry = Calendar["dates"][number]["events"][number];

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  endTime: string | null;
  venue: string;
  address: string;
  area: "cph";
  types: string[];
  signup: boolean;
  url: string;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** `12/20/2026`, the month first, as 2026-12-20; null when there is no such day. */
export function dateOf(id: string): string | null {
  const [month, day, year] = id.split("/");
  const iso = `${year}-${month!.padStart(2, "0")}-${(day ?? "").padStart(2, "0")}`;
  return isRealDate(iso) ? iso : null;
}

/** `11:00` or `11.00`; null for anything else. */
export function timeOf(text: string): string | null {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(text.trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

/** When something that starts at `time` and lasts `1 time`, `1,5 time` or `1 time 30 min.` ends; null when the text says no length, or past midnight. */
export function endOf(time: string, length: string | null | undefined): string | null {
  const hours = /(\d+(?:[.,]\d+)?)\s*tim/i.exec(length ?? "")?.[1];
  const mins = /(\d+)\s*min/i.exec(length ?? "")?.[1];
  const lasts = Math.round(Number((hours ?? "0").replace(",", ".")) * 60) + Number(mins ?? 0);
  const end = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + lasts;
  return lasts > 0 && end < 24 * 60 ? `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}` : null;
}

const slug = (s: string) => fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const isAllDay = (e: Entry) => !e.entries?.length && !!e.timeframes?.some((t) => /hele dagen/i.test(t ?? ""));

/** A row for each start of the event that day; a start that cannot be read is null. */
export function toRows(e: Entry, date: string): (Row | null)[] {
  const title = e.title.replace(/\s+/g, " ").trim();
  const path = e.link?.url.startsWith("/") ? e.link.url : null;
  return (e.entries ?? []).map(({ key, value }) => {
    const time = timeOf(key);
    if (!time || !title) return null;
    return {
      id: `${slug(path?.split("/").at(-1) ?? title)}-${date}-${time.replace(":", "")}`,
      title,
      date,
      time,
      endTime: endOf(time, value),
      venue: VENUE,
      address: ADDRESS,
      area: "cph" as const,
      types: (e.tags ?? []).map((t) => t.trim()).filter(Boolean),
      signup: /tilmelding/i.test(e.specialTag ?? ""),
      url: path ? ORIGIN + path : CALENDAR_URL,
      description: e.description?.trim() || null,
    };
  });
}

export type Selection = { from: string; to: string; query?: string; limit: number };

export function selectEvents(calendar: Calendar, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  const allDay = new Set<string>();
  let unreadable = 0;
  for (const day of calendar.dates) {
    const date = dateOf(day.id);
    if (!date) unreadable += day.events.length;
    if (!date || date < sel.from || date > sel.to) continue;
    for (const e of day.events) {
      if (isAllDay(e)) {
        allDay.add(e.title.trim());
        continue;
      }
      const found = toRows(e, date);
      if (found.length === 0) unreadable++;
      for (const row of found) {
        if (!row) unreadable++;
        else if (!seen.has(row.id) && words.every((w) => fold(`${row.title} ${row.types.join(" ")} ${row.description ?? ""}`).includes(w))) {
          seen.add(row.id);
          rows.push(row);
        }
      }
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  // The page shows today and about a month on; past that it has more, behind a button.
  const covered = sel.from >= calendar.window.from && (sel.to <= calendar.window.to || !calendar.hasMore);
  return {
    source: "Nationalmuseet (nationalmuseet.dk)",
    total: rows.length,
    complete: covered && unreadable === 0 && rows.length <= sel.limit,
    shownTo: calendar.window.to,
    unreadable,
    allDay: [...allDay],
    events: rows.slice(0, sel.limit),
  };
}
