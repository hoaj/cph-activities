// Parses KultuNaut's date text, e.g. "Ons. 18. nov. 2026 kl. 06.50-07.50, Nørrebrohallen".
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, maj: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dec: 12 };

export type When = { startDate: string | null; endDate: string | null; startTime: string | null; endTime: string | null; multiDay: boolean };

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (h: string | undefined, m: string | undefined): string | null => {
  if (h === undefined) return null;
  const hh = Number(h);
  const mm = m === undefined ? 0 : Number(m);
  return hh <= 23 && mm <= 59 ? `${pad(hh)}:${pad(mm)}` : null;
};

const DATE = /(\d{1,2})\.(?!\d)(?:\s*(jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)\b\.?)?(?:\s*(\d{4})\b)?/gi;
const CLOCK_KL = /(\d{1,2})(?:[.:](\d{2}))?(?:\s*-\s*(\d{1,2})(?:[.:-](\d{2}))?)?/;
const CLOCK_MIN = /(\d{1,2})[.:](\d{2})(?:\s*-\s*(\d{1,2})[.:-](\d{2}))?/;

/** The text up to its dates' end, and what follows; the venue at the text's end is neither. */
function split(text: string, venue: string | null): { head: string; tail: string } {
  let t = text.trim();
  if (venue && t.endsWith(`, ${venue}`)) t = t.slice(0, -(venue.length + 2));

  // Dates are everything up to the last 4-digit year (or up to "kl." when there is none).
  const years = [...t.matchAll(/\b\d{4}\b/g)];
  const lastYear = years[years.length - 1];
  const dateEnd = lastYear ? lastYear.index! + 4 : (t.search(/\bkl\./i) >= 0 ? t.search(/\bkl\./i) : t.length);
  return { head: t.slice(0, dateEnd), tail: t.slice(dateEnd) };
}

export type Showing = { time: string; endTime: string | null };

/** A further time after "&", "og" or ",": not a number that a word or an ordinal's point follows ("3. sal"). */
const NEXT = /^\s*(?:&|,|og\b)\s*(?:kl\.\s*)?(\d{1,2})(?:[.:](\d{2}))?(?:\s*-\s*(\d{1,2})(?:[.:-](\d{2}))?)?(?![\d:-]|\.\s*\S|\s*(?!og\b)\p{L})/iu;

/** The showings in the text after the dates, in its order. */
function clocks(tail: string): Showing[] {
  const kl = tail.match(/\bkl\.\s*/i);
  const from = kl ? tail.slice(kl.index! + kl[0].length) : tail;
  const out: Showing[] = [];
  let m = from.match(kl ? CLOCK_KL : CLOCK_MIN);
  let rest = from;
  while (m) {
    const time = hhmm(m[1], m[2]);
    if (!time) break;
    out.push({ time, endTime: hhmm(m[3], m[4]) });
    rest = rest.slice(m.index! + m[0].length);
    m = rest.match(NEXT);
  }
  return out;
}

/** Every showing in a date text ("kl. 15.30-18.30 & 19.30-22.30"), the list's or the event page's. */
export const parseTimes = (text: string | null, venue: string | null): Showing[] => (text ? clocks(split(text, venue).tail) : []);

export function parseWhen(text: string | null, venue: string | null): When {
  const none: When = { startDate: null, endDate: null, startTime: null, endTime: null, multiDay: false };
  if (!text) return none;
  const { head, tail } = split(text, venue);

  const dates: { d: number; m?: number; y?: number; inheritedY?: boolean }[] = [];
  for (const m of head.matchAll(DATE)) {
    dates.push({ d: Number(m[1]), m: m[2] ? MONTHS[m[2].toLowerCase()] : undefined, y: m[3] ? Number(m[3]) : undefined });
  }
  for (let i = dates.length - 2; i >= 0; i--) {
    const cur = dates[i]!;
    const next = dates[i + 1]!;
    if (cur.m === undefined) cur.m = next.m;
    if (cur.y === undefined && next.y !== undefined) {
      cur.y = next.y;
      if (cur.m !== undefined && next.m !== undefined && cur.m > next.m) cur.y -= 1;
    }
  }
  const iso = (x: (typeof dates)[number] | undefined) =>
    x && x.m !== undefined && x.y !== undefined ? `${x.y}-${pad(x.m)}-${pad(x.d)}` : null;
  const startDate = iso(dates[0]);
  const endDate = iso(dates[dates.length - 1]);

  const first = clocks(tail)[0];
  const startTime = first?.time ?? null;
  const endTime = first?.endTime ?? null;

  return { startDate, endDate, startTime, endTime, multiDay: startDate !== null && endDate !== startDate };
}
