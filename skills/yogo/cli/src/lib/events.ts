// Pure helpers that turn the classes of the sauna studios in YOGO's public schedule into the command's rows.
import type { CityId } from "../../../../cities";

/**
 * The studios this CLI reads in each city: saunas that book their gus through YOGO and sell a single ticket for it.
 * `client` is the studio's id at YOGO (its app at https://<app>.yogo.dk); each place is in the city. A studio
 * with saunas at several addresses is listed once per address, next to each other; `skips` leaves out what is in another room.
 */
export type Studio = { client: string; app: string; venue: string; address: string; url: string; skips?: (room: string) => boolean };
export const STUDIOS: Partial<Record<CityId, readonly Studio[]>> = {
  kbh: [
    {
      client: "1172",
      app: "butchersheat",
      venue: "Butchers Heat",
      address: "Vindmøllevej 9, 2300 København S",
      url: "https://butchersheat.dk/saunagus",
      // Its SaunaTruck and sauna tent also pop up elsewhere (Svanemølle, Havnegade, Ebeltoft, Bornholm): only a room at
      // Margretheholm, the stationary sauna or the truck beside it, is at the address.
      skips: (room) => !/margretheholm/i.test(room),
    },
    { client: "1671", app: "sidstesauna", venue: "Sidste Mole", address: "Sydløbsvej 3, 2450 København SV", url: "https://sidstemole.dk" },
    { client: "2294", app: "hitayasaunagus", venue: "Hitaya Sauna", address: "Ved Slusen 21, 2300 København S", url: "https://hitaya.dk" },
    // Its saunas on the roof in Sydhavnen and Vanløse. Not its breathing and yoga classes (other rooms), nor its sauna in Kongens Lyngby.
    { client: "321", app: "innercise", venue: "Innercise Sydhavn", address: "Bådehavnsgade 12, 2450 København SV", url: "https://innercise.dk/pages/booking-klasser", skips: (room) => !/^sauna.*bådehavnsgade 12(?!\d)/i.test(room) },
    { client: "321", app: "innercise", venue: "Innercise Vanløse", address: "Jernbane Allé 45, 2720 Vanløse", url: "https://innercise.dk/pages/booking-klasser", skips: (room) => !/^sauna.*jernbane allé 45(?!\d)/i.test(room) },
    // Its open sauna is a slot every hour, all day: sauna time, not a session.
    { client: "1651", app: "saunayard", venue: "Sauna Yard", address: "Otto Busses Vej 7X, 2450 København SV", url: "https://www.saunayard.dk/book-saunagus", skips: (room) => /open sauna/i.test(room) },
    { client: "1917", app: "saunaclubsydhavn1", venue: "Sauna Club Sydhavn", address: "Christian Langes Plads 7, 2450 København SV", url: "https://saunaclubsydhavn.dk/saunagus/" },
    { client: "1134", app: "analogsauna", venue: "Analog Sauna", address: "Færgehavnsvej 35, 2150 Nordhavn", url: "https://analogsauna.dk" },
  ],
  svendborg: [
    { client: "1264", app: "oesauna", venue: "Ø Sauna", address: "Østre Havnevej 16, 5700 Svendborg", url: "https://oesauna.dk" },
  ],
};
/** The studios as the answer's source names them. */
const NAMES: Partial<Record<CityId, string>> = {
  kbh: "Butchers Heat, Sidste Mole, Hitaya Sauna, Innercise, Sauna Yard, Sauna Club Sydhavn and Analog Sauna",
  svendborg: "Ø Sauna",
};
export const bookingUrl = (s: Studio) => `https://${s.app}.yogo.dk/frontend/index.html#/schedule`;

type Text = string | null | undefined;
export type Class = {
  id: number;
  date: string;
  start_time: string;
  end_time?: Text;
  subtitle?: Text;
  seats: number;
  cancelled?: boolean | null;
  free?: boolean | null;
  archived?: boolean | number | null;
  studio_attendance_enabled?: boolean | null;
  class_type_id: number;
  class_type?: { id: number; name: string; description?: Text } | null;
  room?: { name?: Text } | null;
  signup_count?: number | null;
};
export type PassType = { id: number; name?: Text; archived?: boolean | number | null; pass_type: string; number_of_classes?: number | null; price?: number | null; latest_valid_until_date?: Text; class_types?: { id: number }[] | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: CityId;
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

/** Text on one line, without the stars and signs the studios dress their names in (★ ❉ ✪); null when empty. */
export function plain(s: Text): string | null {
  return (s ?? "").replace(/[\p{So}]/gu, " ").replace(/\s+/g, " ").trim() || null;
}

const clock = (s: Text) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(s?.trim() ?? "") ? s!.trim() : null);

/** A session kept for a group: YOGO's "PRIVATE EVENT" and "Privat hold", or one with no seat for the public. */
const PRIVATE = /(?<!\p{L})priva(?:te|t)(?!\p{L})/iu;

/** A pass for one class that is not the ordinary ticket: a member's ("1 klip -Daily", "PLUS medlem"), a gift card, or an offer for a while. */
const SPECIAL = /(?<!\p{L})(?:klip|medlem|member|gavekort|gift ?card|offer|tilbud)/iu;

/**
 * The single tickets each class type is sold with on a date: a pass for one class, at a price, that is still valid then
 * (a summer ticket is not, in December). A class type no such ticket covers is booked with a membership or a punch card
 * only, and is no row.
 */
export function ticketPrices(passes: readonly PassType[], date: string): Map<number, number[]> {
  const prices = new Map<number, number[]>();
  for (const p of passes) {
    if (p.archived || p.pass_type !== "fixed_count" || p.number_of_classes !== 1 || !(typeof p.price === "number" && p.price > 0) || SPECIAL.test(p.name ?? "")) continue;
    if (p.latest_valid_until_date && p.latest_valid_until_date < date) continue;
    for (const t of p.class_types ?? []) prices.set(t.id, [...(prices.get(t.id) ?? []), p.price]);
  }
  return prices;
}

/** One class as a row; null for one the command leaves out on purpose (private, members only, in a room the studio skips), "unreadable" for one it cannot read. */
export function toRow(studio: Studio, city: CityId, c: Class, passes: readonly PassType[]): Row | null | "unreadable" {
  const title = plain(c.class_type?.name);
  const time = clock(c.start_time);
  if (!title || !isRealDate(c.date) || !time) return "unreadable";
  if (c.archived || c.studio_attendance_enabled === false) return null;
  if (c.seats <= 0 || PRIVATE.test(`${title} ${c.subtitle ?? ""}`)) return null;
  if (studio.skips?.(c.room?.name ?? "")) return null;
  const prices = [...new Set(ticketPrices(passes, c.date).get(c.class_type_id) ?? [])].sort((a, b) => a - b);
  if (!c.free && prices.length === 0) return null;
  const free = c.free === true;
  const priceDKK = free ? 0 : prices[0]!;
  return {
    id: `${studio.app}-${c.id}`,
    title,
    date: c.date,
    time,
    endTime: clock(c.end_time),
    venue: studio.venue,
    address: studio.address,
    area: city,
    priceDKK,
    free,
    priceText: free ? "Gratis" : `${prices.length > 1 ? "fra " : ""}${priceDKK} kr.`,
    soldOut: typeof c.signup_count === "number" && c.signup_count >= c.seats ? true : null,
    cancelled: c.cancelled === true,
    url: studio.url,
    ticketUrl: bookingUrl(studio),
    description: plain([c.subtitle, c.class_type?.description].filter(Boolean).join(" ")),
  };
}

export type StudioAnswer = { studio: Studio; classes: readonly Class[]; passes: readonly PassType[] };
export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; city: CityId; limit: number };

export function selectEvents(answers: readonly StudioAnswer[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const { studio, classes, passes } of answers) {
    for (const c of classes) {
      const row = toRow(studio, sel.city, c, passes);
      if (row === "unreadable") {
        // A class dated outside the period says nothing about it.
        if (!isRealDate(c.date) || (c.date >= sel.from && c.date <= sel.to)) unreadable++;
        continue;
      }
      if (!row || seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.venue.localeCompare(b.venue));
  return {
    source: `YOGO (the booking of ${NAMES[sel.city]})`,
    total: rows.length,
    // The schedule may drop today's classes once they have begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
