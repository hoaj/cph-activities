// Pure helpers that turn the events on Caféen?'s front page (its Facebook events, and events written on the site
// itself) into the command's rows.

export const VENUE = "Caféen?";
export const ADDRESS = "Universitetsparken 15C, 2100 København Ø";
export const SITE = "https://cafeen.org";
/** How many Facebook events the site mirrors at most, latest start first: Facebook's own page size. */
export const FB_PAGE = 25;

type Text = string | null | undefined;
export type Place = { name?: Text; location?: { street?: Text; zip?: Text; city?: Text } | null } | null | undefined;
export type FbEvent = {
  id: string;
  name: string;
  start_time: string;
  end_time?: Text;
  description?: Text;
  place?: Place;
  // a recurring event: each time has its own id and page
  event_times?: { id: string; start_time: string; end_time?: Text }[] | null;
  is_canceled?: boolean | null;
};
export type SiteEvent = { id: number | string; title: string; startDate: string; endDate?: Text; description?: Text };
export type Front = { events: SiteEvent[]; fbEvents: FbEvent[] };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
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

/** Text on one line; null when empty. */
export function plain(s: Text): string | null {
  return (s ?? "").replace(/\s+/g, " ").trim() || null;
}

const CPH = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** A moment (`2027-01-13T17:15:00+0100`, as Facebook writes it, or ISO) as its Copenhagen date and clock time; null when it is none. */
export function momentOf(text: Text): { date: string; time: string; ms: number } | null {
  const iso = (text ?? "").trim().replace(/([+-]\d\d)(\d\d)$/, "$1:$2");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const p = Object.fromEntries(CPH.formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, ms };
}

/** The Copenhagen day of a date the site writes for a whole day (`2026-02-02`, or noon of it as `2026-02-02T11:00:00.000Z`). */
export function dayOf(text: Text): string | null {
  const t = (text ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return isRealDate(t) ? t : null;
  return momentOf(t)?.date ?? null;
}

// A status put before or after the title: "AFLYST: Julebingo", "Pub Quiz – CANCELLED", "UDSOLGT Julefrokost".
const WORD = String.raw`(udsolgt|sold out|aflyst|udskudt|cancelled|canceled|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
const CAPITALS = /^(UDSOLGT|SOLD OUT|AFLYST|UDSKUDT|CANCELLED|CANCELED|POSTPONED)\s+|\s+(UDSOLGT|SOLD OUT|AFLYST|UDSKUDT|CANCELLED|CANCELED|POSTPONED)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title) ?? CAPITALS.exec(title);
    if (!m) break;
    if (/^(udsolgt|sold out)/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/**
 * The price, from the text: Facebook events carry no price field. Only free entry is read ("fri entré", "gratis
 * entré", "free entry"); free on a condition ("fri entré for medlemmer", "free entry before 22") is free: null with
 * the text, and "no free entry" says nothing. Amounts are not read: the texts name the bar's prices too (a beer, a pitcher), not only a ticket.
 */
export function priceOf(text: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const m = /(?<!\p{L})(?<!(?<!\p{L})(?:no|not|ikke|ingen)\s+)(?:fri entr[ée]|gratis (?:entr[ée]|adgang)|free (?:entry|entrance|admission))(?!\p{L})([^.!?\n()*]{0,60}(?:\([^.!?\n()*]{0,60}\))?)/iu.exec(text ?? "");
  if (!m) return { priceDKK: null, free: null, priceText: null };
  const rest = m[1]!;
  const priceText = plain(m[0].replace(/[\s,;:–—-]+$/, ""))!;
  const condition = /(?<!\p{L})(?:for|med|with|før|before|indtil|until|efter|after|til|to)(?!\p{L})/iu.test(rest) && !/(?<!\p{L})(?:for alle|for all|for everyone|til alle)(?!\p{L})/iu.test(rest);
  return condition ? { priceDKK: null, free: null, priceText } : { priceDKK: 0, free: true, priceText };
}

// The association's own meetings, and what a text says is for members or for the students of a study only.
const MEETING = /bestyrelsesmøde|generalforsamling|board meeting|general assembly/i;
const MEMBERS_ONLY =
  /(?<!\p{L})(?:members?[- ]only|(?:for )?(?:[\p{L}-]+ )?students only|only for (?:[\p{L}-]+ )?(?:members|students)|for members only|kun for (?:[\p{L}-]+ )?(?:medlemmer|[\p{L}-]*studerende)|kun (?:[\p{L}-]*studerende|medlemmer)|forbeholdt (?:[\p{L}-]+ )?(?:medlemmer|[\p{L}-]*studerende))(?!\p{L})/giu;
// What stands right before such words when they do not close the event: "not only for students", "discount only for members".
const NOT_CLOSED = /(?<!\p{L})(?:(?:ikke|not|never|isn['’]t|aren['’]t)(?: a| en| et)?|(?:rabat(?:ten)?|discount|tilbud(?:det)?|offer|shots?|øl|beers?|drinks?|priser?|prices?)(?: (?:is|are|er|gælder))?)\s+$/iu;

/** Whether an event is not open to all: the association's own meetings, or one for members or one study's students only. */
export function notForAll(title: string, description: Text): boolean {
  const text = `${title}\n${description ?? ""}`;
  return MEETING.test(title) || [...text.matchAll(MEMBERS_ONLY)].some((m) => !NOT_CLOSED.test(text.slice(0, m.index)));
}

const CPH_ZIP = (zip: number) => (zip >= 1000 && zip <= 2450) || zip === 2500 || zip === 2700 || zip === 2720;

/** Where a Facebook event is: Caféen? itself, another place in Københavns or Frederiksberg Kommune, or null for a place outside them or one with no postcode. */
export function placeOf(place: Place): { venue: string; address: string | null } | null {
  const name = plain(place?.name)?.replace(/,\s*(?:Denmark|Danmark)$/i, "") ?? null;
  const loc = place?.location;
  const zipText = plain(loc?.zip) ?? /(?<!\d)(\d{4})(?!\d)\s+\p{L}/u.exec(name ?? "")?.[1] ?? null;
  const ours = !name || /caf[ée]en|universitetsparken 15/i.test(name);
  if (ours && (!zipText || zipText === "2100")) return { venue: VENUE, address: ADDRESS };
  if (!zipText || !CPH_ZIP(Number(zipText))) return null;
  const street = plain(loc?.street);
  const address = street ? `${street}, ${zipText} ${plain(loc?.city) ?? ""}`.trim() : name && /\d/.test(name.split(",")[0]!) ? name : null;
  return { venue: name?.split(",")[0]!.trim() || VENUE, address };
}

/** The time a showing ends, when it ends within a day of its start (a party until 02:00); else null. */
function endOf(start: { ms: number }, end: Text): string | null {
  const e = momentOf(end);
  return e && e.ms > start.ms && e.ms - start.ms <= 24 * 3600_000 ? e.time : null;
}

/** The rows of one Facebook event: one per time it is on. A time that cannot be read is null in the list, and one at a place outside the two kommuner "outside". */
export function fbRows(e: FbEvent): (Row | null | "outside")[] {
  const name = statusOf(plain(e.name) ?? "");
  const description = plain(e.description);
  const at = placeOf(e.place);
  const times = e.event_times?.length ? e.event_times : [{ id: e.id, start_time: e.start_time, end_time: e.end_time }];
  return times.map((t) => {
    const start = momentOf(t.start_time);
    if (!start || !name.title) return null;
    if (!at) return "outside";
    return {
      id: `fb-${t.id}`,
      title: name.title,
      date: start.date,
      time: start.time,
      endTime: endOf(start, t.end_time),
      venue: at.venue,
      address: at.address,
      area: "kbh",
      ...priceOf(description),
      soldOut: name.soldOut,
      cancelled: name.cancelled || e.is_canceled === true,
      url: `${SITE}/event/fb-${t.id}`,
      ticketUrl: null,
      description,
    };
  });
}

/** The rows of an event written on the site itself: a whole day, or each day of one that runs over several, as the calendar shows it. */
export function siteRows(e: SiteEvent): (Row | null)[] {
  const name = statusOf(plain(e.title) ?? "");
  const first = dayOf(e.startDate);
  const last = e.endDate ? dayOf(e.endDate) : first;
  if (!first || !last || last < first || !name.title) return [null];
  const description = plain(e.description);
  const days: string[] = [];
  for (let d = first; d <= last && days.length < 31; d = new Date(Date.parse(`${d}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10)) days.push(d);
  return days.map((date) => ({
    id: days.length > 1 ? `${e.id}-${date}` : String(e.id),
    title: name.title,
    date,
    // the site keeps only the day: its clock time is noon of it
    time: null,
    endTime: null,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(description),
    soldOut: name.soldOut,
    cancelled: name.cancelled,
    url: `${SITE}/event/${e.id}`,
    ticketUrl: null,
    description,
  }));
}

/** Whether any event on the page can be read: a page none of whose events can is a changed site. */
export const anyReadable = (f: Front) => f.fbEvents.some((e) => fbRows(e).some(Boolean)) || f.events.some((e) => siteRows(e).some(Boolean));

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(front: Front, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  type Read = [Row | null | "outside", string | null];
  const all: Read[] = [
    ...front.fbEvents.flatMap((e) => fbRows(e).map((r, i): Read => [r, momentOf((e.event_times?.length ? e.event_times[i]! : e).start_time)?.date ?? null])),
    ...front.events.flatMap((e) => siteRows(e).map((r): Read => [r, dayOf(e.startDate)])),
  ];
  for (const [row, start] of all) {
    // A place outside Københavns and Frederiksberg Kommune: not for the map.
    if (row === "outside") continue;
    if (!row) {
      // A row dated outside the period says nothing about it.
      if (!start || (start >= sel.from && start <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    // For members or one study's students only, or the association's own meeting: not for the map.
    if (notForAll(row.title, row.description)) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The site mirrors the latest FB_PAGE Facebook events by start: when it shows that many, those that start before
  // the earliest of them may be cut off.
  const starts = front.fbEvents.map((e) => momentOf(e.start_time)?.date).filter((d): d is string => !!d).sort();
  const cut = front.fbEvents.length >= FB_PAGE && !(starts[0] !== undefined && starts[0] < sel.from);
  return {
    source: "Caféen? (cafeen.org)",
    total: rows.length,
    // The period takes in today: a showing that is over may be gone.
    complete: sel.from > sel.today && unreadable === 0 && !cut && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
