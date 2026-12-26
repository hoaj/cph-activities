/** The city the page is for, as the server wrote it into the page (src/site.ts): the page's own code names no city. */
import type { CityWords, Lang } from "./i18n";
import type { Box } from "./view";

export interface CityPage {
  id: string;
  /** Every city there is a page for, itself too: its name, and its page. */
  cities: { id: string; name: Record<Lang, string>; url: string }[];
  words: Record<Lang, CityWords>;
  /** Its parts, in the order the page lists them; none when there is nothing to choose. */
  areas: { id: string; name: string; frame: Box }[];
  /** Where its map opens. */
  frame: Box;
  /** What there are tiles for: west, south, east, north. Outside it the map is empty. */
  box: Box;
  /** The map's files: the folder of the fonts and the tiles, and what is drawn over them. */
  map: { root: string; tiles: string; areas: string; stations: string; lines: string };
  /** The map before it is live, and the zoom it is made at (picture.ts). */
  pictures: Record<"phone" | "desk", { zoom: number; light: string; dark: string }>;
  /** Names the tiles have that nobody uses any more. */
  oldNames: string[];
}
export const city: CityPage = JSON.parse(document.getElementById("city")!.textContent!);
