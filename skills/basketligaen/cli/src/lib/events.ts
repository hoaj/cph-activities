// Pure helpers that turn a match of the league's programme into the command's row.
import type { CityId } from "../../../../cities";

type Hall = { is: RegExp; venue: string; address: string };
/** A club of the city: the site's code for it, its own ticket shop (as the site's page "Billetter" links it), and its halls in town by the site's names for them. */
export type Club = { code: string; ticketUrl: string; halls: readonly Hall[] };
export const CLUBS: Record<CityId, readonly Club[]> = {
  kbh: [
    {
      code: "BCC" /* BC Copenhagen */,
      ticketUrl: "https://billetto.dk/users/basketball-club-copenhagen",
      halls: [
        { is: /^nørrebrohallen/i, venue: "Nørrebrohallen", address: "Nørrebrogade 208, 2200 København N" },
        { is: /^valby-?hallen/i, venue: "Valbyhallen", address: "Julius Andersens Vej 3, 2450 København SV" },
      ],
    },
  ],
  svendborg: [
    {
      code: "SVE" /* Svendborg Rabbits */,
      ticketUrl: "https://boldbillet.dk/show/team/svendborg-rabbits",
      halls: [{ is: /^(?:rise sparekasse arena|arena svendborg)/i, venue: "Arena Svendborg", address: "Ryttervej 70, 5700 Svendborg" }],
    },
  ],
};

type Team = { code?: string | null; names?: { long?: string | null } | null } | null | undefined;
export type Game = { uuid: string; ssgtUuid: string; startDateTime: string | null; state: string; homeTeamInfo?: Team; awayTeamInfo?: Team; venueInfo?: { name?: string | null } | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  endTime: null;
  venue: string;
  address: string;
  area: CityId;
  priceDKK: null;
  free: false;
  priceText: null;
  soldOut: null;
  cancelled: false;
  url: string;
  ticketUrl: string;
  description: string;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** `2027-01-02 17:00:00` as its day and its time (Copenhagen's, as the site shows it); null when it is no such text. */
export function startOf(text: string): { date: string; time: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/.exec(text);
  return m && isRealDate(m[1]!) ? { date: m[1]!, time: m[2]! } : null;
}

/** The club's own hall of that name; undefined for any other. */
export const hallOf = (code: string, name: string | null | undefined): Hall | undefined =>
  Object.values(CLUBS).flat().find((c) => c.code === code)?.halls.find((h) => h.is.test(name?.trim() ?? ""));

/** The match's teams, as its title. */
export const titleOf = (g: Game): string => `${g.homeTeamInfo?.names?.long ?? "?"} – ${g.awayTeamInfo?.names?.long ?? "?"}`;

/** A club's home match as a row; "elsewhere" for one in a hall that is not the club's in town, null for one whose start, teams or hall are not given. */
export function toRow(g: Game, start: { date: string; time: string } | null, { code, ticketUrl }: Club, playOffs: boolean, city: CityId): Row | "elsewhere" | null {
  if (!start || !g.homeTeamInfo?.names?.long || !g.awayTeamInfo?.names?.long || !g.venueInfo?.name?.trim()) return null;
  const hall = hallOf(code, g.venueInfo.name);
  if (!hall) return "elsewhere";
  return {
    id: g.uuid,
    title: titleOf(g),
    ...start,
    endTime: null,
    venue: hall.venue,
    address: hall.address,
    area: city,
    // the site gives no price; both clubs sell a ticket per match
    priceDKK: null,
    free: false,
    priceText: null,
    soldOut: null,
    // the site has no word for a called-off match: one postponed gets a new day, or none until it is known
    cancelled: false,
    url: `https://www.basketligaen.dk/game-center/${g.uuid}/${g.ssgtUuid}/?state=${g.state}`,
    ticketUrl,
    description: `Basketball for mænd: Basketligaen, ${playOffs ? "slutspil" : "grundspil"}`,
  };
}
