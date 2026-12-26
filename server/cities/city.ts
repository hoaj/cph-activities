/**
 * What the website has for one city: its sources and its Facebook pages. What a city is (name, postcodes, centre) is in
 * skills/cities.ts, which the CLIs read too: a CLI that covers several cities is asked with `--city`.
 */
import type { CityId } from "../../skills/cities";
import type { Source } from "../src/collect/types";
import type { SourceDef } from "../src/collect/sources/source";

export interface City {
  id: CityId;
  /** Who leads an event first. */
  sources: Partial<Record<Source, SourceDef>>;
  /** The Facebook pages whose events its map shows, chosen by hand: their names in the address. */
  facebookPages: string[];
}
