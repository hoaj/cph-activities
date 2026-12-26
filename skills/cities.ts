/**
 * The cities a CLI answers for: `--city <id>`, the word in the city's address (kbh.hvaskerder.dk). What every CLI needs to
 * know of a city is here, once, and the website reads it too. What one website calls a city (KultuNaut's
 * "Svendborg-storkommune"), or has for it (its own page, its accounts), is in that website's skill.
 *
 * A new city is an entry here. The typecheck then names each skill that must say what its website calls it.
 */
export interface City {
  name: string;
  municipalities: readonly string[];
  /** What an address there calls its town, and the parts of it that stand for the town. */
  towns: readonly string[];
  /** One, or from–to. */
  postcodes: readonly (number | readonly [number, number])[];
  /** For a website that searches around a point. */
  center: { lat: number; lng: number };
  radiusKm: number;
}

export const CITIES = {
  kbh: {
    name: "København",
    municipalities: ["Københavns Kommune", "Frederiksberg Kommune"],
    towns: ["København", "Copenhagen", "Frederiksberg", "Valby", "Vanløse", "Brønshøj", "Christianshavn", "Østerbro", "Nørrebro", "Vesterbro", "Amager"],
    // K, V and Frederiksberg, then Ø, Nordhavn, N, S, NV, SV, Valby, Brønshøj, Vanløse
    postcodes: [[1000, 2000], 2100, 2150, 2200, 2300, 2400, 2450, 2500, 2700, 2720],
    center: { lat: 55.6761, lng: 12.5683 }, // Rådhuspladsen
    radiusKm: 10,
  },
  svendborg: {
    name: "Svendborg",
    municipalities: ["Svendborg Kommune"],
    towns: ["Svendborg", "Thurø", "Tåsinge", "Troense", "Vester Skerninge", "Stenstrup", "Hesselager", "Skårup Fyn", "Skårup", "Vejstrup", "Oure", "Gudme", "Gudbjerg Sydfyn", "Gudbjerg"],
    // Svendborg with Thurø and Tåsinge, then Vester Skerninge, Stenstrup, Hesselager, Skårup, Vejstrup, Oure, Gudme, Gudbjerg
    postcodes: [5700, 5762, 5771, 5874, [5881, 5884], 5892],
    center: { lat: 55.0598, lng: 10.6073 }, // Torvet
    radiusKm: 20,
  },
} as const satisfies Record<string, City>;

export type CityId = keyof typeof CITIES;
/** Every city's. */
export const TOWNS: string[] = Object.values(CITIES).flatMap((c) => c.towns);
/** For a command's `--city` when its website covers them all: `z.enum(CITY_IDS).default("kbh").describe(CITY_HELP)`. */
export const CITY_IDS = Object.keys(CITIES) as [CityId, ...CityId[]];
/** For one whose website has only some of them: the keys of what it has for each. */
export const citiesOf = (table: Partial<Record<CityId, unknown>>): [CityId, ...CityId[]] => Object.keys(table) as [CityId, ...CityId[]];
export const CITY_HELP = "the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)";

/** Whether a postcode is the city's; null when it is no Danish postcode, so another sign must decide. */
export function inCity(city: CityId, postcode: string | number | null | undefined): boolean | null {
  const n = Number(postcode);
  if (postcode === null || postcode === undefined || !Number.isInteger(n) || n < 1000 || n > 9999) return null;
  const own: City["postcodes"] = CITIES[city].postcodes;
  return own.some((p) => (typeof p === "number" ? p === n : p[0] <= n && n <= p[1]));
}
