/** The website's cities, by the first word of their address: svendborg.hvaskerder.dk. */
import type { CityId } from "../../skills/cities";
import type { City } from "./city";
import kbh from "./kbh";
import svendborg from "./svendborg";

export type { City } from "./city";
export const cities: Record<CityId, City> = { kbh, svendborg };

/** Whose page an address is; an address of no city (Railway's own, localhost) is the first's. */
export const cityAt = (host: string): City => cities[host.split(".")[0] as CityId] ?? kbh;
export const originOf = (city: City): string => `https://${city.id}.hvaskerder.dk`;
