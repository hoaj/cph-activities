// Pure helpers that turn a production's booking page, in either layout, into the command's shows.

export type Page = {
  rows: { showId: string; name: string; date: string; time: string; price: string | null }[];
  events: { Id: number; Name: string; DateOfShowStandard: string; TimeOfShowString: string; SoldOut: boolean; Cancelled: boolean }[] | null;
};

export type Show = { productionId: string; showId: string; title: string; date: string; time: string; soldOut: boolean; cancelled: boolean };

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/** "tir 15. dec 2026" as 2026-12-15; null when it is no such date. */
export function danishDate(s: string): string | null {
  const m = /(\d{1,2})\.\s*([a-zæøå]{3})[a-zæøå]*\.?\s+(\d{4})/i.exec(s);
  const month = m ? MONTHS.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  if (!m || !month) return null;
  return `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
}

const hhmm = (s: string) => s.trim().padStart(5, "0");
const title = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The page's coming shows, soonest first. The list layout says sold out only with "Udsolgt!" in the price cell (its red
 * availability mark also means nearly sold out) and shows no cancelled state. null when the page has neither layout,
 * or a list row's date cannot be read: the page has changed.
 */
export function toShows(productionId: string, page: Page): Show[] | null {
  let shows: Show[];
  if (page.rows.length) {
    const rows = page.rows.map((r) => ({ r, date: danishDate(r.date) }));
    if (rows.some((x) => !x.date)) return null;
    shows = rows.map(({ r, date }) => ({
      productionId, showId: r.showId, title: title(r.name), date: date!, time: hhmm(r.time), soldOut: (r.price ?? "").trim() === "Udsolgt!", cancelled: false,
    }));
  } else if (page.events) {
    shows = page.events.map((e) => ({
      productionId, showId: String(e.Id), title: title(e.Name), date: e.DateOfShowStandard, time: hhmm(e.TimeOfShowString), soldOut: e.SoldOut, cancelled: e.Cancelled,
    }));
  } else return null;
  return shows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.showId.localeCompare(b.showId));
}
