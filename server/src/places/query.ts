/** What a row's text says of where it is: a house number, or only a name. Rooms and floors are no part of it. */
import type { Row } from "../events";
import { memo, norm } from "../events/text";

export interface PlaceQuery {
  /** The same for every row of one house: its street and number, else its name. */
  key: string;
  /** What the geocoder is asked. */
  text: string;
  kind: "address" | "name";
  /** The house number asked for, "8" of "Kigkurren 8 D". */
  number?: string;
  /** The street or the name, normalised. */
  name: string;
}

const SHORT: [RegExp, string][] = [
  [/(?<!\p{L})gl\.?(?=\s)/giu, "Gammel"],
  [/(?<!\p{L})kgs\.?(?=\s)/giu, "Kongens"],
  [/(?<!\p{L})(?:skt|sct)\.?(?=\s)/giu, "Sankt"],
  [/(?<!\p{L})pl\.(?=\s*\d|\s*$|,)/giu, "Plads"],
  [/(?<!\p{L})kbh\.?(?!\p{L})/giu, "København"],
];
const spelled = (s: string) => SHORT.reduce((t, [re, full]) => t.replace(re, full), s).replace(/\s+/g, " ").trim();

/** "Kigkurren 8 D", "Valgårdsvej 4-8", "Nørregade 39 2.": the street and the first number. A floor has none of its own. */
const HOUSE = /^(.*?\p{L}\.?)\s+(\d{1,3})(?:\s?([A-Za-z])(?![\p{L}\d]))?(?:\s*[-–/]\s*\d{1,3}\s?[A-Za-z]?)?(?:\s|$|\.|\/)/u;
const FLOOR = /^\s*(?:\d+\.?\s*(?:sal|etage)|st(?:uen)?\.?|kld?\.?|kælder(?:en)?)(?!\p{L})/iu;

/** The part of an address that names a street and a number, with the town after it. */
export const addressQuery = memo((address: string): PlaceQuery | null => {
  const parts = spelled(address).split(/,|\s\/\s|\|/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const m = FLOOR.test(part) || /^\d{4}\s/.test(part) ? null : HOUSE.exec(part);
    if (!m) continue;
    const street = m[1]!.trim();
    const number = m[2]!;
    const letter = m[3]?.toUpperCase() ?? "";
    const name = norm(street);
    if (name.length < 3) continue;
    const town = parts.slice(parts.indexOf(part) + 1).find((p) => !FLOOR.test(p));
    return { key: `a:${name} ${number}${letter.toLowerCase()}`, text: [`${street} ${number}${letter}`, town].filter(Boolean).join(", "), kind: "address", number, name };
  }
  return null;
});

/** Names that say nothing about which house it is. */
const VAGUE = new Set(
  "københavn|københavn k|københavn n|københavn s|københavn v|københavn ø|københavn nv|københavn sv|frederiksberg|indre by|østerbro|nørrebro|vesterbro|valby|vanløse|brønshøj|husum|bispebjerg|amager|online|biblioteket|kulturhuset|kirken|teatret|hele byen|flere steder|diverse steder".split("|"),
);
/** The house of a venue's text: what stands before the first comma, "|" or room. */
export const houseName = memo((venue: string): string => spelled(venue).split(/,|\||\\/)[0]!.trim());

export const nameQuery = memo((venue: string): PlaceQuery | null => {
  const house = houseName(venue);
  const name = norm(house);
  return name.length < 3 || VAGUE.has(name) ? null : { key: `n:${name}`, text: house, kind: "name", name };
});

/** The street address, else the name; null when the row says neither. */
export function placeQuery(row: Pick<Row, "address" | "venue" | "page">): PlaceQuery | null {
  for (const a of [row.address, row.page?.address]) {
    const q = a ? addressQuery(a) : null;
    if (q) return q;
  }
  for (const v of [row.venue, row.address, row.page?.address]) {
    const q = v ? nameQuery(v) : null;
    if (q) return q;
  }
  return null;
}
