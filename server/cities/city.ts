/**
 * What the website has for one city: its sources, its Facebook pages, its map and its words. All that is the same in every
 * city (the page, its design, its pages for search engines, the collector) is in web/ and src/ and names no city. What a city
 * is (name, postcodes, centre) is in skills/cities.ts, which the CLIs read too: a CLI that covers several cities is asked
 * with `--city`.
 */
import type { CityId } from "../../skills/cities";
import type { SourceDef } from "../src/collect/sources/source";
import type { Source } from "../src/collect/types";
import type { CityWords, Lang } from "../web/i18n";
import type { Box } from "../web/view";

export interface City {
  id: CityId;
  /** Who leads an event first. */
  sources: Partial<Record<Source, SourceDef>>;
  /** The Facebook pages whose events its map shows, chosen by hand: their names in the address. */
  facebookPages: string[];
  words: Record<Lang, CityWords>;
  /** Its parts, which the page filters by, or the whole city as one: then there is nothing to choose. The full boundaries: an event outside them is not on the map. */
  areas: GeoJson;
  /** The area of a postcode, for a place with an address and no point; null where a postcode is several. */
  areaOfPostcode: (postcode: string) => string | null;
  /** Houses the geocoders do not know or get wrong, and the fixed venues. Checked by hand. */
  places: PlaceEntry[];
  /** What is drawn over the map: `areas` simplified, the stations, and the lines between them. */
  drawn: { areas: GeoJson; stations: GeoJson; lines: GeoJson };
  /** The release that has its tiles and fonts (scripts/make-map.ts), and the tiles' file in it. */
  map: { tag: string; sha256: string; tiles: string };
  /** What there are tiles for: west, south, east, north. Outside it the map is empty. */
  box: Box;
  /** The zoom each picture of the map is made at (scripts/make-pictures.ts), near the one its screens open at. */
  zooms: { phone: number; desk: number };
  /** Names the tiles have that nobody uses any more. */
  oldNames: string[];
}

export interface PlaceEntry {
  key: string;
  /** Only for this source's rows: a name that another house has too. */
  source?: string;
  name?: string;
  lat?: number;
  lng?: number;
  /** Instead of a point: why it has none (several branches, no fixed place, no address to be found). */
  none?: string;
}

export interface GeoJson {
  type: string;
  features: { type: string; properties: any; geometry: any }[];
}
