// Reads the calendar page's table back into dated entries. Each week is a row of seven day headers, then rows of cells
// laid out with colspan and rowspan, a day being two columns wide. The cell an entry stands in says its date: an entry
// that runs past midnight is a banner over two days, and its link names only the week it is drawn in.

export const DAY_COLUMNS = 2;
const WEEK_COLUMNS = 7 * DAY_COLUMNS;

export type Cell = {
  colspan: string | null;
  rowspan: string | null;
  day: string | null;
  banner: string | null;
  events: { class: string | null; time: string | null; link: string | null; lines: string[] | null }[];
};
export type PageRow = { class: string | null; cells: Cell[] };

export type Entry = {
  date: string;
  /** How many days its banner covers in this week; 1 for one inside a day. */
  days: number;
  /** The calendar's own colours: Milonga, practica, show_live_music, spec_arrangement, workshop_idag, introduktion, overtegnet, aflyst. */
  kind: string;
  /** `19:00 - 23:59`, as written. */
  time: string | null;
  link: string | null;
  lines: string[];
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const isHeader = (row: PageRow) => /\bDayHeaderRow\b/.test(row.class ?? "");
const dayOf = (cell: Cell) => /[?;&]Date=(\d{4}-\d{2}-\d{2})/.exec(cell.day ?? "")?.[1] ?? "";
const span = (n: string | null) => Math.max(1, Number(n ?? "1") || 1);

export type Calendar = { from: string; to: string; entries: Entry[] };

/** The page's weeks as entries, with the first and the last day it shows; null when the table is not laid out as whole weeks that follow each other. */
export function readCalendar(rows: readonly PageRow[]): Calendar | null {
  const entries: Entry[] = [];
  let first: string | null = null;
  let monday = "";
  // for each column, how many more rows a cell above still fills
  let filled: number[] = [];
  // the banners that reached the last Sunday: they go on in the next week's first cells
  let open = new Set<string>();
  let reaching = new Set<string>();
  for (const row of rows) {
    if (isHeader(row)) {
      const days = row.cells.map(dayOf);
      const start = days[0] ?? "";
      if (filled.some((n) => n > 0) || days.length !== 7 || !isRealDate(start) || days.some((d, i) => d !== addDays(start, i))) return null;
      if (first !== null && start !== addDays(monday, 7)) return null;
      first ??= start;
      monday = start;
      filled = Array(WEEK_COLUMNS).fill(0);
      open = reaching;
      reaching = new Set();
      continue;
    }
    if (first === null) return null;
    let column = 0;
    for (const cell of row.cells) {
      while (filled[column]! > 0) column++;
      const wide = span(cell.colspan);
      if (column + wide > WEEK_COLUMNS || column % DAY_COLUMNS || wide % DAY_COLUMNS) return null;
      const days = wide / DAY_COLUMNS;
      for (const e of cell.events) {
        const time = e.time || null;
        const lines = (e.lines ?? []).filter((l) => l !== time);
        const key = `${popupId(e.link) ?? e.link} ${lines.join(" ")}`;
        if (cell.banner !== null) {
          if (column + wide === WEEK_COLUMNS) reaching.add(key);
          // a banner is never one day's alone, so one on the page's first Monday only began the day before the page does
          if (column === 0 && (open.has(key) || (monday === first && days === 1))) continue;
        }
        entries.push({ date: addDays(monday, column / DAY_COLUMNS), days, kind: /\bc_(\w+)/.exec(e.class ?? "")?.[1] ?? "", time, link: e.link, lines });
      }
      filled.fill(span(cell.rowspan), column, column + wide);
      column += wide;
    }
    if (filled.some((n) => n === 0)) return null;
    filled = filled.map((n) => n - 1);
  }
  return first !== null && filled.every((n) => n === 0) ? { from: first, to: addDays(monday, 6), entries } : null;
}

/** The id in `JavaScript:PopupWindow ('tangodk_mil_kbh', '2027/01/02', '197358578', …)`: the same for every date of a series. */
export const popupId = (link: string | null): string | null => /PopupWindow\s*\(\s*'[^']*',\s*'[^']*',\s*'(\d+)'/.exec(link ?? "")?.[1] ?? null;
