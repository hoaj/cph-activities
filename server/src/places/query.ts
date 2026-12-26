/** What a row's text says of where it is: a house number, or only a name. Rooms and floors are no part of it. */
import { TOWNS } from "../../../skills/cities";
import type { Row } from "../events";
import { COMMON, memo, norm } from "../events/text";

export interface PlaceQuery {
  /** The same for every row of one house: its street and number, else its name. */
  key: string;
  /** What the geocoder is asked: a street, a number and a town, or a name. Nothing else of the row's text. */
  text: string;
  kind: "address" | "name";
  /** The house number asked for, "8" of "Kigkurren 8D", and its letter. */
  number?: string;
  letter?: string;
  postcode?: string;
  /** The street or the name, normalised. */
  name: string;
}

const SHORT: [RegExp, string][] = [
  [/(?<!\p{L})[Gg]l\.?(?=\s)/gu, "Gammel"],
  [/(?<!\p{L})[Kk]gs\.?(?=\s)/gu, "Kongens"],
  [/(?<!\p{L})[Ss](?:k|c)t\.?(?=\s)/gu, "Sankt"],
  [/(?<!\p{L})St\.?(?=\s(?:Kongensgade|Kannikestræde|Strandstræde|Regnegade|Søndervoldstræde))/gu, "Store"],
  [/(?<!\p{L})St\.(?=\s\p{Lu})/gu, "Sankt"],
  [/(?<!\p{L})[Pp]l\.(?=\s*\d|\s*$|,)/gu, "Plads"],
  [/(?<=\p{L}\s)Alle(?=\s+\d|\s*$|,)/gu, "Allé"],
  [/(?<!\p{L})[Kk]bh\.?(?!\p{L})/gu, "København"],
  [/(?<!\p{L})Ole Rømersvej(?!\p{L})/gu, "Ole Rømers Vej"],
];
const spelled = (s: string) => SHORT.reduce((t, [re, full]) => t.replace(re, full), s).replace(/\s+/g, " ").trim();

/** "Kigkurren 8 D", "Valgårdsvej 4-8", "Nørregade 39 2.": the street, the first number with its letter, and the rest. */
const HOUSE = /^(\p{Lu}.*?\p{L}\.?)\s+(\d{1,3})(?:\s?([A-Za-z])(?![\p{L}\d]))?(?:\s*[-–/+]\s*\d{0,3}\s?[A-Za-z]?(?![\p{L}\d]))?(?![\p{L}\d])(.*)$/u;
/** How most streets end. */
export const STREET = /(?:vej|gade|allé|plads|pladsen|torv|torvet|kanal|stræde|boulevard|vænge|vænget|brygge|kaj|stien|parken|haven|høj|højen|vang|toften)$/iu;
/** What a text names that has a number and is no street: a room, a building, a time. */
const ROOM = /(?<!\p{L})(?:sal|salen|hal|hallen|lokale|lokalet|\p{L}*lokalet?|\p{L}*værksted(?:et)?|\p{L}*rummet|rum|bygning|opgang|stuen?|etage|kælder(?:en)?|terminal|port|gate|room|hall|floor|level|studio|scenen?|pakhus|ankomst|åbent|shared|hold|del|uge|kl|torsdag|fredag|lørdag|søndag|mandag|tirsdag|onsdag)(?!\p{L})/iu;
const NEXT_IS_ROOM = /^\.?\s*(?:sal|etage|floor|hour|time|min)/iu;
/** After a number that is a house's only a floor, a door or nothing follows. */
const CLEAN_REST = /^\.?\s*(?:(?:\d+|st|kl|kld)\.?(?:\s?sal)?)?\s*(?:(?:th|tv|mf)\.?)?\s*$/iu;
const TOWN = new RegExp(`^(?:(\\d{4})(?!\\d))?\\s*((?:${TOWNS.join("|")})(?:\\s(?:K|V|N|S|Ø|C|F|NV|SV))?)?\\.?$`, "u");

/**
 * The part of an address that names a street and a number, and the town after it. `strict` is for a source whose text
 * may be anything: only what ends as streets do. Else a name with no such end is one too, when a town follows it.
 */
const read = (address: string, strict: boolean): PlaceQuery | null => {
  const parts = spelled(address).split(/,|\s\/\s|\|/).map((p) => p.trim()).filter(Boolean);
  const found = parts.flatMap((part, i) => {
    const m = HOUSE.exec(part);
    if (!m || NEXT_IS_ROOM.test(m[4]!) || ROOM.test(m[1]!) || PERSONAL.test(m[1]!)) return [];
    const town = parts.slice(i + 1).map((p) => TOWN.exec(p)).find((t) => t && (t[1] || t[2]));
    const street = STREET.test(m[1]!);
    return street || (!strict && town && CLEAN_REST.test(m[4]!)) ? [{ m, town, street }] : [];
  });
  const best = found.find((f) => f.street) ?? found[0];
  if (!best) return null;
  const { m, town } = best;
  const [name, number, letter] = [norm(m[1]!), m[2]!, m[3]?.toUpperCase() ?? ""];
  return {
    key: `a:${name} ${number}${letter.toLowerCase()}`,
    text: [`${m[1]} ${number}${letter}`, town?.[0].trim()].filter(Boolean).join(", "),
    kind: "address", number, letter, name, ...(town?.[1] && { postcode: town[1] }),
  };
};
const loose = memo((a: string) => read(a, false));
const strict = memo((a: string) => read(a, true));

/** Names that say nothing about which house it is, beside those the merge passes over. */
const VAGUE = new Set(
  "online|online event|webinar|zoom|teams|tba|copenhagen|kobenhavn|denmark|danmark|hele byen|flere steder|diverse steder|diverse|her|haven|gården|parken|torvet|pladsen|skolen|hallen|cafe|café|christiania|refshaleøen|kødbyen|amagerbro|hemmelig lokation|secret location|to be announced|butikken".split("|"),
);
/** What makes a name a person's, or a message: it must not leave the server. */
const PERSONAL = /\S@\S+\.\S|(?<!\p{L})(?:v\/|v\.\s|c\/o|(?:hos|tlf|telefon|mobil|privat)(?!\p{L}))|(?:\d[\s.-]?){8}/iu;

/** The house of a venue's text: what stands before the first comma, "|" or room. */
export const nameQuery = memo((venue: string): PlaceQuery | null => {
  // the text stays as it is written: it is what is shown
  const house = venue.split(/,|\||\\/)[0]!.trim();
  const name = norm(spelled(house));
  return name.length < 3 || name.length > 60 || VAGUE.has(name) || COMMON.has(name) || PERSONAL.test(house) ? null : { key: `n:${name}`, text: house, kind: "name", name };
});

type Located = Pick<Row, "address" | "venue" | "page" | "source">;

/** Organisers write Billetto's venues and addresses as they like. */
const addressOf = (a: string, source: Row["source"]): PlaceQuery | null => (source === "billetto" ? strict : loose)(a);

/** The street and the number, when the row or its page gives them, with the text they stand in. */
export function readAddress(row: Pick<Row, "address" | "page" | "source">): { q: PlaceQuery; text: string } | null {
  for (const text of [row.address, row.page?.address]) {
    const q = text ? addressOf(text, row.source) : null;
    if (q) return { q, text: text! };
  }
  return null;
}
export const addressQuery = (row: Pick<Row, "address" | "page" | "source">): PlaceQuery | null => readAddress(row)?.q ?? null;

/** The street address, else the name; null when the row says neither. */
export function placeQuery(row: Located): PlaceQuery | null {
  const address = addressQuery(row);
  if (address) return address;
  for (const v of [row.venue, row.address, row.page?.address]) {
    const q = v ? nameQuery(v) : null;
    if (q) return q;
  }
  return null;
}

/** Billetto's and KultuNaut's texts are the organisers' own and may hold a private address or a person: never sent. */
export const maySend = (row: Pick<Row, "source">): boolean => row.source !== "billetto" && row.source !== "kultunaut";
