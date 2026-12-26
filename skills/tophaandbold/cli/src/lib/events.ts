// Pure helpers that turn a match of the league's programme, and its own document, into the command's row.
import type { CityId } from "../../../../cities";

/** A club of the city: the league's path, the site's number for the club, who play, the club's own ticket shop. */
export type Club = { league: string; team: string; players: "kvinder" | "mænd"; ticketUrl: string | null };
export const CLUBS: Partial<Record<CityId, readonly Club[]>> = {
  kbh: [
    { league: "kvindeligaen", team: "16" /* København Håndbold */, players: "kvinder", ticketUrl: "https://kbhbold.eventii.dk/" },
    { league: "1-division-kvinder", team: "45" /* Ajax København */, players: "kvinder", ticketUrl: null },
  ],
  svendborg: [
    { league: "herreligaen", team: "3" /* GOG */, players: "mænd", ticketUrl: "https://gog.eventii.dk/" },
    { league: "1-division-kvinder", team: "51" /* GOG Dame Elite */, players: "kvinder", ticketUrl: null },
  ],
};

/** Their halls, by the site's name for them. A home match may be moved out of town (København Håndbold's to Greve): one in any other hall is left out. */
const HALLS: Partial<Record<CityId, readonly { is: RegExp; venue: string; address: string }[]>> = {
  kbh: [
    { is: /^frederiksberg(?: opvisning|[ -]?hal)/i, venue: "Frederiksberg-Hallerne", address: "Jens Jessens Vej 20, 2000 Frederiksberg" },
    { is: /^bavnehøj/i, venue: "Bavnehøj Arena", address: "Enghavevej 90, 2450 København SV" },
  ],
  svendborg: [
    { is: /^arena svendborg/i, venue: "Arena Svendborg", address: "Ryttervej 70, 5700 Svendborg" },
    { is: /^phønix tag arena/i, venue: "Phønix Tag Arena", address: "Stærkærvej 1, 5884 Gudme" },
  ],
};

export type Entry = { start: string | null; teams: string[]; score: string | null; href: string | null };
export type Detail = { round: number | null; league: { name: string }; bracket: { name: string | null } | null; arena: { name: string | null } | null; status: string | null };
export type Match = { id: string; title: string; date: string; time: string | null; score: string | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: null;
  venue: string;
  address: string;
  area: CityId;
  priceDKK: null;
  free: false | null;
  priceText: null;
  soldOut: null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** `/match/7891` as 7891. */
export const matchId = (href: string | null): string | null => /^\/match\/(\d+)$/.exec(href ?? "")?.[1] ?? null;

/** `13-01-27 18:30` as its day and its time (Copenhagen's, as the page shows it); null without a real day. */
export function startOf(text: string | null): { date: string; time: string | null } | null {
  const m = /^(\d{2})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?$/.exec(text?.trim() ?? "");
  const date = m ? `20${m[3]}-${m[2]}-${m[1]}` : "";
  return isRealDate(date) ? { date, time: m![4] ?? null } : null;
}

/** One entry of the programme; null for one with no readable number, day or teams, which the command counts as unreadable. */
export function toMatch(e: Entry): Match | null {
  const id = matchId(e.href);
  const start = startOf(e.start);
  const [home, away] = e.teams;
  return id && start && home && away ? { id, title: `${home} – ${away}`, ...start, score: e.score } : null;
}

/** No called-off match has been seen on the site, so its words for one are a guess. */
const OFF = /aflys|udsat|udsæt|cancel|postpone/i;

/** A match as a row; "elsewhere" for one in a hall that is not the clubs' own, null for one whose hall is not given. */
export function toRow(m: Match, d: Detail, { players, ticketUrl }: Club, city: CityId): Row | "elsewhere" | null {
  const arena = d.arena?.name?.trim();
  if (!arena) return null;
  const hall = HALLS[city]?.find((h) => h.is.test(arena));
  if (!hall) return "elsewhere";
  return {
    id: m.id,
    title: m.title,
    date: m.date,
    time: m.time,
    endTime: null,
    venue: hall.venue,
    address: hall.address,
    area: city,
    // the site gives no price: a club with a ticket shop is not free, for the other it is not known
    priceDKK: null,
    free: ticketUrl ? false : null,
    priceText: null,
    soldOut: null,
    cancelled: OFF.test(`${d.status ?? ""} ${m.score ?? ""}`),
    url: `https://tophaandbold.dk/match/${m.id}`,
    ticketUrl,
    description: [`Håndbold for ${players}: ${d.league.name}`, d.bracket?.name, d.round ? `runde ${d.round}` : null].filter(Boolean).join(", "),
  };
}
