// Pure helpers that turn a block on Empire Bio's events page into the command's rows.

export const VENUE = "Empire Bio";
export const ADDRESS = "Guldbergsgade 29F, 2200 København N";
export const PROGRAMME_URL = "https://www.empirebio.dk/events/";

/** One block of the page: `FORPREMIERE / 6. JANUAR KL. 19:00`, the title under it, its text, and its button. */
export type Block = { kicker: string | null; title: string | null; text: string[]; button: string | null; link: string | null };

export type Row = {
  id: string;
  title: string;
  category: string | null;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string;
  area: "kbh";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

const DAY_MS = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const oneLine = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();

// A status before or after a title or a heading, or all there is of it: "UDSOLGT: Die Hard", "Die Hard (AFLYST)", "AFLYST".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|/]*|[-–—:!|/]+|$)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|/]\s*${WORD}(?:\s+(?:pga|på grund af|due to)(?!\p{L}).*|[\s!.]*)|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");

/** The text without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const MONTH = String.raw`(?:${MONTHS.join("|")}|may|oct)\p{L}*`;
const DAY = String.raw`\d{1,2}(?!\d)\.?`;
// not the day of the next date: "kl. 20:00 + 11. maj"
const CLOCK = String.raw`\d{1,2}(?:[.:]\d{2})?(?!\d|\.?\s*${MONTH})`;
// "7. maj kl. 20:00", "14. + 15. dec. kl. 12:30", "7.-10. august", "10. dec. kl. 20:00 + 20:15"
const DASH = "[-–—]";
const JOIN = String.raw`\s*(?:[-–—+&,]|og|and)\s*`;
const DATED = String.raw`(?<![\d.:])(${DAY}(?:${JOIN}${DAY})*)\s*(${MONTH})\.?(?:\s*(20\d{2})(?!\d))?(?:[\s,/]*kl\.?\s*(${CLOCK}(?:${JOIN}${CLOCK})*))?`;

const clock = (s: string): string | null => {
  const [h, m = "00"] = s.split(/[.:]/);
  return Number(h) < 24 && Number(m) < 60 ? `${h!.padStart(2, "0")}:${m}` : null;
};

/** The heading names no year: a date is this year's or next year's, or one just passed, since a block may stay some weeks. */
const PASSED_DAYS = 60;
function resolve(day: number, month: number, year: string | undefined, today: string): string | null {
  const on = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (year) return isRealDate(on(Number(year))) ? on(Number(year)) : null;
  const oldest = addDays(today, -PASSED_DAYS);
  const y = Number(oldest.slice(0, 4));
  return [y, y + 1].map(on).find((d) => isRealDate(d) && d >= oldest) ?? null;
}

/** The longest run of days a heading may name ("28. sep. – 11. okt."): a longer one is misread. */
const MAX_DAYS = 45;
function days(from: string, to: string): string[] | null {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out.length > 0 && out.length <= MAX_DAYS ? out : null;
}

export type Showing = { date: string; time: string | null; endTime: string | null };

/**
 * The showings a block's heading names, and what stands before them. `KONCERTFILM / 7. maj kl. 20:00 + 11. maj kl. 17:00`
 * is two; `17. + 21. september` two, with no clock; `7.-10. august kl. 19:30` one each day; `28. FEB. + 1. MAR. kl. 12:30`
 * two at that time. `showings` is null when the heading has a date that cannot be read, [] when it has none.
 */
export function readHeading(text: string, today: string): { category: string | null; showings: Showing[] | null } {
  const groups = [...text.matchAll(new RegExp(DATED, "giu"))];
  if (groups.length === 0) return { category: text || null, showings: /\d\s*[./]\s*\d|(?<!\p{L})kl\.?\s*\d/iu.test(text) ? null : [] };
  const category = text.slice(0, groups[0]!.index).replace(/[\s/–—-]+$/u, "") || null;

  const read = groups.map((g) => {
    const month = MONTHS.indexOf(g[2]!.slice(0, 3).toLowerCase().replace("may", "maj").replace("oct", "okt")) + 1;
    const dates: string[] = [];
    let ok = true;
    for (const m of g[1]!.matchAll(new RegExp(`(${DASH})?\\s*(\\d{1,2})`, "g"))) {
      const date = resolve(Number(m[2]), month, g[3], today);
      const run = date && m[1] && dates.length ? days(dates.pop()!, date) : date && [date];
      if (run) dates.push(...run);
      else ok = false;
    }
    const clocks = [...(g[4] ?? "").matchAll(/(\d{1,2}(?:[.:]\d{2})?)(?:\s*[-–—]\s*(\d{1,2}(?:[.:]\d{2})?))?/g)].map((m) => ({ time: clock(m[1]!), endTime: m[2] ? clock(m[2]) : null }));
    if (clocks.some((c) => c.time === null)) ok = false;
    return { dates, clocks, ok };
  });

  const showings: Showing[] = [];
  let ok = read.every((g) => g.ok);
  read.forEach((g, i) => {
    const end = groups[i]!.index + groups[i]![0].length;
    const after = text.slice(end, groups[i + 1]?.index);
    // a number that belongs to no date or clock
    if (/\d/.test(after)) ok = false;
    const next = read[i + 1];
    // "28. sep. - 11. okt.": the days between are this group's
    if (next && /^\s*[-–—]\s*$/.test(after) && g.dates.length && next.dates.length) {
      const run = days(g.dates[g.dates.length - 1]!, addDays(next.dates[0]!, -1));
      if (run) g.dates.push(...run.slice(1));
      else ok = false;
    }
    // "28. FEB. + 1. MAR. kl. 12:30": the clock is both dates'
    const clocks = g.clocks.length ? g.clocks : (read.slice(i + 1).find((n) => n.clocks.length)?.clocks ?? [{ time: null, endTime: null }]);
    for (const date of g.dates) for (const c of clocks) showings.push({ date, ...c });
  });
  return { category, showings: ok ? showings : null };
}

/** `TBA`, `Coming soon`: the cinema has announced nothing yet. */
const NOT_YET = /(?<!\p{L})tba(?!\p{L})|^(?:coming soon|kommer snart)[\s.!]*$/iu;
/** Only members get in: "Kun for medlemmer", "eksklusivt for Klub Empire-medlemmer", "members only", "kræver medlemskab". */
const MEMBERS_ONLY =
  /(?<!\p{L})(?:kun|udelukkende|eksklusivt|forbeholdt|only|exclusively|reserved)(?:\s+(?:åben(?:t)?|open|adgang))?\s+(?:(?:for|til)\s+)?(?:[\p{L}'’-]+\s+){0,2}(?:[\p{L}-]*medlemmer(?:ne)?|members)(?!\p{L})|(?<!\p{L})(?:members[\s-]only|\p{L}*medlems(?:visning|(?:for)?premiere)(?:e?n)?|medlemsarrangement(?:et)?|kræver\s+(?:et\s+)?medlemskab|requires\s+(?:a\s+)?membership)(?!\p{L})/iu;
/** What only members get beside the film, at an event open to all: a discount, a free drink. */
const PERK = /rabat|discount|gratis|free|tilbud|offer|pris|price|point|\d\s*kr/iu;
/** Not a perk, though it says "gratis": the showing itself is the members' ("Gratis forpremiere kun for medlemmer"). */
const SHOWING_FOR = /^\s*(?:gratis|free)\s+(?:\p{L}*(?:visning|premiere)|screening|preview|film)(?:\s+er|\s+is)?,?\s+(?:kun|udelukkende|eksklusivt|forbeholdt|only|exclusively|reserved)(?!\p{L})/iu;
const membersOnly = (text: string) => text.split(/[.!?\n]/).some((s) => MEMBERS_ONLY.test(s) && (!PERK.test(s) || SHOWING_FOR.test(s)));

/** A link to a page for the event, not to a front page ("https://empirebio.dk", the ticket shop with no film). */
const pageLink = (link: string | null): URL | null => {
  try {
    const u = new URL(link?.trim() ?? "", PROGRAMME_URL);
    return u.protocol === "https:" && u.pathname !== "/" && u.href !== PROGRAMME_URL ? u : null;
  } catch {
    return null;
  }
};
const SHOP = "billet.empirebio.dk";

/**
 * A block as its rows, one per showing. [] for a block that is no event: the standing ones (Pitchblack Playback, the
 * book club, Empire International), one not announced yet, and one only for members. null for a block that is an event
 * and has no readable date or title, which the command counts as unreadable.
 */
export function toRows(b: Block, today: string): Row[] | null {
  const heading = statusOf(oneLine(b.kicker));
  const named = statusOf(oneLine(b.title));
  const link = pageLink(b.link);
  const tickets = link?.hostname === SHOP ? link.href : null;
  // the page's introduction; with tickets on sale it is an event whose heading and title are gone
  if (!b.kicker && !b.title) return tickets ? null : [];
  const text = b.text.map(oneLine).filter(Boolean);
  if (membersOnly([heading.title, named.title, ...text].join("\n"))) return [];

  const { category, showings } = readHeading(heading.title, today);
  if (NOT_YET.test(named.title) || (showings?.length === 0 && (!tickets || NOT_YET.test(heading.title)))) return [];
  // a cancelled evening may have only "AFLYST" for a title
  const title = named.title || (named.cancelled ? category : null);
  if (!showings?.length || !title) return null;
  const button = statusOf(oneLine(b.button));
  return showings.map((s) => ({
    // the page numbers nothing, and its ticket link changes when the tickets go on sale
    id: [s.date, s.time?.replace(":", ""), fold(title).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")].filter(Boolean).join("-"),
    title,
    category,
    ...s,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh" as const,
    // the page names no price: it is in the ticket shop
    priceDKK: null,
    free: null,
    priceText: null,
    soldOut: heading.soldOut ?? named.soldOut ?? button.soldOut,
    cancelled: heading.cancelled || named.cancelled || button.cancelled,
    url: link && !tickets ? link.href : PROGRAMME_URL,
    ticketUrl: tickets,
    description: text.join("\n") || null,
  }));
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(blocks: readonly Block[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const block of blocks) {
    const found = toRows(block, sel.today);
    if (!found) {
      // A block dated outside the period says nothing about it.
      const dates = (readHeading(statusOf(oneLine(block.kicker)).title, sel.today).showings ?? []).map((s) => s.date);
      if (dates.length === 0 || dates.some((d) => d >= sel.from && d <= sel.to)) unreadable++;
      continue;
    }
    for (const row of found) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.category ?? ""} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Empire Bio (empirebio.dk)",
    total: rows.length,
    // The page is of upcoming events, and may drop today's once it has begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
