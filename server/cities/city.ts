/**
 * What a city is to the collector: its sources, and which places are in it. A skill knows its website, and the city knows
 * the place, so one skill serves every city: it is asked for the city in the website's own terms, says where each event
 * is (`point`, `postcode`, or an address with one), and never has to know which city asks.
 */
import type { Item, Point, Source } from "../src/collect/types";
import type { SourceDef } from "../src/collect/sources/source";

export interface City {
  id: string;
  /** Its sources as this city asks them, who leads an event first. */
  sources: Partial<Record<Source, SourceDef>>;
  /** The Facebook pages whose events its map shows, chosen by hand: their names in the address. */
  facebookPages: string[];
  /** Its postcodes, one or from–to. */
  postcodes: readonly (number | readonly [number, number])[];
  /** Whether a point is in it. */
  contains: (p: Point) => boolean;
}

/** A source asked for the city: what its command takes for that (`--area`, `--page` …). A row that does not say where it is counts as the city's. */
export const at = (def: SourceDef, ...args: string[]): SourceDef => ({ ...def, args });
/** A source whose answer reaches beyond the city (a list of the whole country, a circle on the map): only a row that says it is in the city counts. */
export const only = (def: SourceDef, ...args: string[]): SourceDef => ({ ...def, args, onlyHere: true });

/** Every number that can be a postcode: "Assensvej 13, 5771 Stenstrup", "DK-2100", "2200N". A house number or a year can be among them. */
const postcodesIn = (text: string | null | undefined): number[] => [...(text ?? "").matchAll(/(?<!\d)[1-9]\d{3}(?!\d)/g)].map(Number);
/** Those of an address: each before a town's name. */
const inAddress = (address: string | null): number[] => postcodesIn([...(address ?? "").matchAll(/(?<!\d)\d{4}(?=\s+\p{L})/gu)].join(" "));

/**
 * The items that are in the city: by their point or by a postcode, as either can be off along the border. One whose
 * postcodes are all another town's is not; one that gives none is, unless its source reaches beyond the city (`only`).
 * What `only` keeps is the city's, whatever the skill calls its area: "outside" in a skill is outside Copenhagen.
 */
export function here(city: City, source: Source, items: Item[]): Item[] {
  const { onlyHere } = city.sources[source]!;
  const has = (n: number) => city.postcodes.some((p) => (typeof p === "number" ? p === n : p[0] <= n && n <= p[1]));
  const kept = items.filter((i) => {
    const own = postcodesIn(i.postcode);
    const codes = own.length ? own : inAddress(i.address);
    return (!!i.point && city.contains(i.point)) || (codes.length ? codes.some(has) : !onlyHere);
  });
  return onlyHere ? kept.map((i) => ({ ...i, area: city.id })) : kept;
}
