/** Shared types: the seventy-seven sources and the normalised Item. */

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
  "vega",
  "loppemarkeder",
  "facebook",
  "migogkbh",
  "parken",
  "salsaacademy",
  "icc",
  "thepond",
  "rort",
  "jernbanecafeen",
  "pylonen",
  "rallys",
  "femoeren",
  "ffi",
  "bellacenter",
  "bartof",
  "citizen",
  "dyremark",
  "parkrun",
  "cykom",
  "sydhavnensvinbar",
  "forelsketienfart",
  "mojo",
  "nationalmuseet",
  "rust",
  "smk",
  "knockknock",
  "tivoli",
  "salsavida",
  "rundetaarn",
  "sjaellandsgadebad",
  "centralhjornet",
  "ungdomshuset",
  "stengade",
  "tapperietbrus",
  "dialektbar",
  "cafebopa",
  "kayakbar",
  "taphouse",
  "dortheasbar",
  "kareten",
  "nordhus",
  "yogo",
  "frederiksbergbadene",
  "dgibyen",
  "kbhbadeklub",
  "saunasvala",
  "luma",
  "bodenhoffs",
  "amagerrecords",
  "cafeen",
  "mato",
  "polomaps",
  "kellervenner",
  "quizforliv",
  "kappabar",
  "theglobe",
  "dac",
  "designmuseum",
  "nordatlantens",
  "vartov",
  "swingshoes",
  "tangodk",
  "empirebio",
  "tophaandbold",
  "kbhallen",
  "inipi",
] as const;
export type Source = (typeof SOURCES)[number];

export const AUDIENCES = ["børn", "unge", "voksne"] as const;
export type Audience = (typeof AUDIENCES)[number];

export type ItemKind = "event" | "show";

export interface Point {
  lat: number;
  lng: number;
}

/** What a source adds beyond the common fields. Every key is optional. */
export interface ItemExtra {
  description?: string;
  /** The organiser's own page, when the source links to it (Visitor Service). */
  home?: string | null;
  /** The whole text, when it is longer than the description. Kept, not served. */
  text?: string;
  alsoAt?: unknown[];
  /** false: sold out. */
  onSale?: boolean | null;
  cancelled?: boolean;
  slots?: unknown;
  /** brugbyen: the date the row shows, when the source gives one. Another than `date` when the event recurs. */
  shownDate?: string;
  /** The time is another date's of the same event. */
  timeMayDiffer?: boolean;
  recurring?: boolean;
  group?: string;
  premiere?: boolean;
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
  /** When the source gives one. */
  point?: Point | null;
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
  /** The several start times of one Billetto or KultuNaut event; `endTime` is then the last one's. */
  times?: string[];
  /** KultuNaut: the end of each of `times`. */
  endTimes?: (string | null)[];
  extra: ItemExtra;
}
