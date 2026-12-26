// Pure helpers that turn Inipi's sessions into the command's rows.

export const VENUE = "Inipi Amagerstrand";
export const ADDRESS = "Havkajakvej 8, 2300 København S";
/** The booking page: it lists the coming sessions, and a session has no page of its own. */
export const BOOKING = "https://www.inipi.dk/sessions?type=Fyraftensgus";

type Text = string | null | undefined;
export type Session = {
  id: string;
  name: string;
  description?: Text;
  date: string;
  time: string;
  duration?: number | null;
  price?: number | null;
  max_participants?: number | null;
  current_participants?: number | null;
  block_new_bookings?: boolean | null;
  location?: Text;
  group_types: { is_private: boolean };
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "kbh";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: false;
  url: string;
  ticketUrl: string;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const plain = (s: Text) => (s ?? "").replace(/\s+/g, " ").trim() || null;

function endOf(time: string, minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const end = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes;
  return `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** One session as a row; null for a private one, "unreadable" for one without a name, a real date or a start. */
export function toRow(s: Session): Row | null | "unreadable" {
  if (s.group_types.is_private) return null;
  const title = plain(s.name);
  const time = /^((?:[01]\d|2[0-3]):[0-5]\d)(?::\d\d)?$/.exec(s.time)?.[1];
  if (!title || !time || !isRealDate(s.date)) return "unreadable";
  const price = s.price ?? null;
  const full = s.max_participants != null && s.current_participants != null && s.current_participants >= s.max_participants;
  return {
    id: s.id,
    title,
    date: s.date,
    time,
    endTime: endOf(time, s.duration),
    venue: VENUE,
    // Every session is at the sauna on Havkajakvej; one that names another place is not put there.
    address: !s.location || /havkajakvej|amager ?strand/i.test(s.location) ? ADDRESS : s.location,
    area: "kbh",
    priceDKK: price,
    free: price === null ? null : price === 0,
    priceText: price === null ? null : price === 0 ? "Gratis" : `${price} kr.`,
    // block_new_bookings: Inipi has closed the session for booking with places left.
    soldOut: full || s.block_new_bookings ? true : null,
    cancelled: false,
    url: BOOKING,
    ticketUrl: BOOKING,
    description: plain(s.description),
  };
}

export type Selection = { query?: string; limit: number; pageSize: number };

export function selectEvents(sessions: readonly Session[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const all = sessions.map(toRow);
  const unreadable = all.filter((r) => r === "unreadable").length;
  const rows = all
    .filter((r): r is Row => r !== null && r !== "unreadable")
    .filter((r) => words.every((w) => fold(`${r.title} ${r.description ?? ""}`).includes(w)))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return {
    source: "Inipi Amagerstrand",
    total: rows.length,
    // Today's sessions stay in the answer after they have begun, so a period with today in it can be complete.
    complete: unreadable === 0 && sessions.length < sel.pageSize && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
