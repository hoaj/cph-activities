/** Shared types: the ten sources and the normalised Item. */

export const SOURCES = [
  "kulturkbh",
  "billetto",
  "kultunaut",
  "brugbyen",
  "teaterbilletter",
  "kglteater",
  "absalon",
  "visitorservice",
  "culturebox",
  "hangaren",
] as const;
export type Source = (typeof SOURCES)[number];

export const AUDIENCES = ["børn", "unge", "voksne"] as const;
export type Audience = (typeof AUDIENCES)[number];

export type ItemKind = "event" | "show";

/** What a source adds beyond the common fields. Every key is optional. */
export interface ItemExtra {
  description?: string;
  alsoAt?: unknown[];
  /** false: sold out. Billetto has sold-out events where it is true. */
  onSale?: boolean | null;
  cancelled?: boolean;
  slots?: unknown;
  /** brugbyen: the date the row shows, when the source gives one. Another than `date` when the event recurs. */
  shownDate?: string;
  timeMayDiffer?: boolean;
  recurring?: boolean;
  group?: string;
  premiere?: boolean;
  fetch?: string;
}

/** One row of any source in one shape. `time` is "HH:MM" or null; prices are DKK. */
export interface Item {
  id: string;
  source: Source;
  kind: ItemKind;
  title: string;
  /** YYYY-MM-DD. */
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string | null;
  address: string | null;
  area: string;
  priceText: string | null;
  priceMin: number | null;
  priceMax: number | null;
  free: boolean | null;
  ageFrom: number | null;
  audience: string[];
  categories: string[];
  /** true indoors, false outdoors, null unknown. */
  indoor: boolean | null;
  url: string | null;
  /** The several start times of one Billetto event. */
  times?: string[];
  extra: ItemExtra;
}
