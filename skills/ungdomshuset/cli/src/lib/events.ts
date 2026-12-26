// Pure helpers that read the calendar out of Ungdomshuset's front page and turn each item into the command's row.

export const VENUE = "Ungdomshuset";
export const ADDRESS = "Dortheavej 61, 2400 København NV";
export const ORIGIN = "https://www.ungdomshuset.dk";

type Text = string | null | undefined;
/** A Portable Text block of the CMS (Sanity): a paragraph's spans, and its links. */
export type Block = { children?: { text?: Text }[] | null; markDefs?: { href?: Text }[] | null };
/** One calendar item as the page's data holds it, with its event type's name as `category`. */
export type Entry = {
  _id: string;
  title?: Text;
  date?: Text /* lørdag 26. dec. 2026 kl. 20:00 */;
  place?: Text /* the room: Salen, Dødsmaskinen */;
  price?: Text /* 60 DKK */;
  slug?: { current?: Text } | null /* kalender/75132811144480449864 */;
  category?: Text;
  introduction?: Block[] | null;
  content?: Block[] | null;
  outro?: Block[] | null;
};

export type Row = {
  id: string;
  title: string;
  category: string | null;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  room: string | null;
  address: string | null;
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

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const oneLine = (s: Text) => (s ?? "").replace(/\s+/g, " ").trim();

/**
 * The text the page's `self.__next_f.push([1, "…"])` scripts carry, joined: the data (React Server Components) the
 * page was rendered from. Other scripts give nothing.
 */
export function flightOf(scripts: readonly string[]): string {
  let out = "";
  for (const script of scripts) {
    const m = /^\s*self\.__next_f\.push\((\[[\s\S]*\])\)\s*;?\s*$/.exec(script);
    if (!m) continue;
    try {
      const chunk = JSON.parse(m[1]!) as unknown[];
      if (chunk[0] === 1 && typeof chunk[1] === "string") out += chunk[1];
    } catch {
      // a script that only looks like one: not the data
    }
  }
  return out;
}

/** The JSON array that follows the first `"<key>":` in the data, parsed; undefined when there is none. */
export function arrayAt(flight: string, key: string): unknown[] | undefined {
  const at = flight.indexOf(`"${key}":[`);
  if (at < 0) return undefined;
  const start = at + key.length + 3;
  let depth = 0;
  let inString = false;
  for (let i = start; i < flight.length; i++) {
    const c = flight[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "[" || c === "{") depth++;
    else if ((c === "]" || c === "}") && --depth === 0) {
      try {
        const value = JSON.parse(flight.slice(start, i + 1)) as unknown;
        return Array.isArray(value) ? value : undefined;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

// A status the house puts before or after the title: "AFLYST: The Band", "THE BAND – UDSOLGT", "THE BAND (CANCELLED)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
// In capitals it needs no mark beside it: "AFLYST THE BAND".
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT|SOLD OUT|CANCELLED|POSTPONED)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT|SOLD OUT|CANCELLED|POSTPONED)[\s!.]*$/u;
// Between runs of marks, with words of its own: "!!AFLYST OG FLYTTET!!", "/// AFLYST ///", "---UDSKUDT - Ny dato kommer snart---".
const MARKED = new RegExp(String.raw`(?:^|\s)([!*/=#~-]{2,}|[!*/=#~-](?=\s*${WORD}))\s*${WORD}.*?\1(?:\s|$)`, "iu");
// Anywhere in the title, as a word of its own: the house writes it in many ways (Sanity's calendar since 2021).
const ANY_SOLD = /(?<!\p{L})(?:udsolgt|sold[\s-]?out)(?!\p{L})/iu;
const ANY_OFF = /(?<!\p{L})(?:aflyst|cancell?ed|udskudt|postponed)(?!\p{L})/iu;
// A line that is only status words: "CANCELLED", "CANCELLED/AFLYST!".
const ONLY = new RegExp(String.raw`^[^\p{L}]*${WORD}(?:[^\p{L}]+${WORD})*[^\p{L}]*$`, "iu");

/**
 * The title without its status words, and the status they gave. A status word anywhere in the title or the price
 * field ("!!AFLYST!!", "CANCELLED/AFLYST!") counts; a line of the title that is only the status is left out.
 */
export function statusOf(raw: string, price?: Text): { title: string; soldOut: true | null; cancelled: boolean } {
  const said = `${raw} ${price ?? ""}`;
  const soldOut: true | null = ANY_SOLD.test(said) ? true : null;
  const cancelled = ANY_OFF.test(said);
  const lines = raw.split(/\n/).map((line) => {
    let t = oneLine(line);
    for (;;) {
      const m = MARKED.exec(t) ?? LEADING.exec(t) ?? TRAILING.exec(t) ?? CAPITALS.exec(t);
      if (!m) break;
      t = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).trim();
    }
    return ONLY.test(t) ? "" : t.replace(/^[\s!*/=#~:.-]+$/, "");
  });
  const title = oneLine(lines.filter(Boolean).join(" "));
  return { title: title || oneLine(raw), soldOut, cancelled };
}

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/**
 * `lørdag 26. dec. 2026 kl. 20:00`, as the page shows it, in Copenhagen time, as its day and its start. The house
 * gives a day with no hour as `kl. 00:00` (the three days of a LAN party): that start is null.
 */
export function startOf(text: Text): { date: string; time: string | null } | null {
  const m = /(\d{1,2})\.\s*(\p{L}{3})\p{L}*\.?\s+(\d{4})(?:\s+kl\.?\s*(\d{1,2})[:.](\d{2}))?/iu.exec(text ?? "");
  const month = m ? MONTHS.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  const date = m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : "";
  if (!isRealDate(date)) return null;
  const hour = Number(m![4] ?? 0);
  const minute = Number(m![5] ?? 0);
  const time = m![4] && hour < 24 && minute < 60 && hour + minute > 0 ? `${m![4].padStart(2, "0")}:${m![5]}` : null;
  return { date, time };
}

// A web address where the price would be ("lanuary.dk/tilmelding"): a sign-up, not a price.
const ADDRESS_ONLY = /^(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/i;

/** The link a price field holds instead of a price, as a full URL; null for a price. */
export function signUpOf(text: Text): string | null {
  const t = oneLine(text);
  if (!ADDRESS_ONLY.test(t)) return null;
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

/**
 * `60 DKK`, `80DKK (NOTAFLOK)`, `50kr` or a bare `80` as its amount. Two prices (`70 / 200 kr (valgfri)`) give no
 * amount: the text has them. `free` is true only for a plain `Gratis` (open to all); a condition leaves it null.
 */
export function priceOf(text: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = oneLine(text) || null;
  if (!priceText || signUpOf(priceText)) return { priceDKK: null, free: null, priceText: null };
  const amount = /^\d+$/.test(priceText)
    ? priceText
    : /(?<!\d(?:\s?[-–/]\s?|[.,\s])?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?:oner)?\b|dkk\b|,-)/i.exec(priceText)?.[1];
  if (amount) {
    const priceDKK = Number(amount.replace(/\./g, ""));
    return { priceDKK, free: priceDKK > 0 ? false : null, priceText };
  }
  const free = /^(?:gratis|free)(?: (?:og åbent )?for alle| adgang| entré| entry| entrance)?[.!]?$/i.test(priceText);
  return { priceDKK: free ? 0 : null, free: free || null, priceText };
}

// The house's own rooms and names: an item in one of them is at Dortheavej 61.
const ROOMS = /(?<!\p{L})(?:salen|d[øö]dsmaskinen|svederen|caf[eé]en?|hele huset|barrikaden|distro ?61|lab ?61|gården|baren|kælderen|ungdomshuset|d61|dortheavej)(?!\p{L})/iu;

// A place outside the house: a square, a part of town, a park, a street, or one not yet known ("A PLACE ON NØRREBRO,
// TBA", "Blågårdsplads", "DEN RØDE PLADS", "Bispebjerg"). Any other name is a room, however it is spelt ("Krea",
// "Kitchen", "Whole House", "Dødsmaksinen", "Overalt": the calendar since 2019).
const OUTSIDE = /(?<!\p{L})(?:tba|tbc|tbd)(?!\p{L})|plads|nørrebro|vesterbro|østerbro|amager|bispebjerg|nordvest|valby|christiania|park(?:en)?(?!\p{L})|vej(?:en)?(?!\p{L})|gade(?:n)?(?!\p{L})|torv(?:et)?(?!\p{L})/iu;

/** Where an item is: in the house, in the room the page names, or the other place it names (a demonstration). */
export function placeOf(place: Text): Pick<Row, "venue" | "room" | "address"> {
  const room = oneLine(place) || null;
  if (!room || ROOMS.test(room) || !OUTSIDE.test(room)) return { venue: VENUE, room, address: ADDRESS };
  return { venue: room, room: null, address: null };
}

const linesOf = (blocks: Block[] | null | undefined): string[] =>
  (blocks ?? []).map((b) => oneLine((b.children ?? []).map((c) => c.text ?? "").join(""))).filter(Boolean);

// Where a ticket is sold, among the links in an item's text.
const TICKETS = /^https?:\/\/(?:[\w-]+\.)*(?:billetto|nortic|tix|ticketmaster|place2book|eventbrite|ticketbutler|billetlugen|safeticket)\./i;

/** One calendar item as a row; null for one with no readable date or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const start = startOf(e.date);
  const { title, ...status } = statusOf(e.title ?? "", e.price);
  if (!start || !title) return null;
  const path = oneLine(e.slug?.current).replace(/^\/+/, "");
  const blocks = [...(e.introduction ?? []), ...(e.content ?? []), ...(e.outro ?? [])];
  const links = blocks.flatMap((b) => (b.markDefs ?? []).map((d) => d.href ?? ""));
  const text = [...linesOf(e.introduction), ...linesOf(e.content), ...linesOf(e.outro)];
  return {
    // the page's own number for the item, as in its address; each day of a festival is an item of its own
    id: /^kalender\/[\w-]+$/.test(path) ? path.slice("kalender/".length) : e._id,
    title,
    category: oneLine(e.category) || null,
    date: start.date,
    time: start.time,
    endTime: null,
    ...placeOf(e.place),
    area: "kbh",
    ...priceOf(e.price),
    ...status,
    url: path ? `${ORIGIN}/${path}` : `${ORIGIN}/`,
    ticketUrl: links.find((l) => TICKETS.test(l)) ?? signUpOf(e.price),
    description: text.join("\n") || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    const row = toRow(entry);
    if (!row) {
      // An entry dated outside the period says nothing about it.
      const date = startOf(entry.date)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.category ?? ""} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Ungdomshuset (ungdomshuset.dk)",
    total: rows.length,
    // The calendar is of upcoming items, and may drop today's once they have begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
