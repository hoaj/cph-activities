/** The website's cities, by the first word of their address: svendborg.hvaskerder.dk. */
import { join } from "node:path";
import type { CityId } from "../../skills/cities";
import type { City } from "./city";
import kbh from "./kbh";
import svendborg from "./svendborg";

export type { City } from "./city";
export const cities: Record<CityId, City> = { kbh, svendborg };

/** Whose page an address is; an address of no city (Railway's own, localhost) is the first's. */
export function cityAt(host: string): City {
  const id = host.split(".")[0]!;
  return Object.hasOwn(cities, id) ? cities[id as CityId] : kbh;
}
export const originOf = (city: City): string => `https://${city.id}.hvaskerder.dk`;
/** Where the server keeps what it has collected of a city. The first one's lies where it did before there were more. */
export const dirOf = (dataDir: string, city: City): string => (city === kbh ? dataDir : join(dataDir, city.id));
