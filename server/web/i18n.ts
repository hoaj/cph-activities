/** The page's own words in Danish and English. What a source says stays in its own language. */
export type Lang = "da" | "en";

const da = {
  locale: "da-DK",
  title: "cph today",
  description: "Dagens begivenheder i København og på Frederiksberg, på et kort og efter starttidspunkt.",
  other: { lang: "en", short: "EN", name: "English" },
  today: "I dag",
  tonight: "I nat",
  tomorrow: "I morgen",
  /** Above the list after midnight: the night is the day's, `next` the weekday after it. */
  night: (day: string, next: string) => `Natten til ${next}`,
  day: "Dag",
  area: "Område",
  allCity: "Hele byen",
  events: "Begivenheder",
  grip: "Gør listen større eller mindre",
  failed: "Begivenhederne kunne ikke hentes.",
  loading: "Henter begivenheder…",
  none: "Ingen begivenheder her den dag. Prøv en anden dag eller hele byen.",
  retry: "Prøv igen",
  untimed: "Uden tid",
  place: "Stedet",
  list: "Listen",
  chosenEvent: "Valgt begivenhed",
  chosenPlace: "Valgt sted",
  time: "Tid",
  where: "Sted",
  onMaps: "Åbn i Google Maps",
  price: "Pris",
  soldOut: "Udsolgt",
  report: "Meld fejl",
  close: "Luk",
  unnamed: "Sted uden navn",
  noMap: "Kortet kan ikke vises i denne browser.",
  mapTitle: "Kort over København",
  findMe: "Vis hvor jeg er",
  notFound: "Din placering kan ikke findes",
  pin: (n: number) => `${n} ${n === 1 ? "begivenhed" : "begivenheder"}`,
  credit: "© OpenStreetMap m.fl.",
  districts: "Bydele: Københavns Kommune (CC BY)",
  border: "Kommunegrænse: Klimadatastyrelsen, DAGI (CC BY 4.0)",
  and: "og",
  free: "gratis",
  noPrice: "pris ikke oplyst",
  noPlace: "Sted ikke oplyst",
  until: (t: string) => `til ${t}`,
  soldOutShort: "udsolgt",
  notOnMap: "ikke på kortet",
  going: ", i gang nu",
  over: ", er slut",
  seePage: "Tid: se siden",
  at: (t: string) => `Kl. ${t}`,
  more: (host: string) => `Læs mere på ${host}`,
  foundAt: (names: string) => `Fundet hos ${names}`,
  yesterday: "i går",
  old: (on: string, time: string) => ` er sidst hentet ${on} kl. ${time.replace(":", ".")}, så nye begivenheder derfra kan mangle.`,
  missing: " kunne ikke hentes for denne dag.",
};

const en: typeof da = {
  locale: "en-GB",
  title: "cph today",
  description: "Today's events in Copenhagen and Frederiksberg, on a map and by start time.",
  other: { lang: "da", short: "DA", name: "Dansk" },
  today: "Today",
  tonight: "Tonight",
  tomorrow: "Tomorrow",
  night: (day) => `${day} night`,
  day: "Day",
  area: "Area",
  allCity: "Whole city",
  events: "Events",
  grip: "Make the list bigger or smaller",
  failed: "The events could not be fetched.",
  loading: "Fetching events…",
  none: "No events here that day. Try another day or the whole city.",
  retry: "Try again",
  untimed: "No time",
  place: "The place",
  list: "List",
  chosenEvent: "Chosen event",
  chosenPlace: "Chosen place",
  time: "Time",
  where: "Place",
  onMaps: "Open in Google Maps",
  price: "Price",
  soldOut: "Sold out",
  report: "Report an error",
  close: "Close",
  unnamed: "Unnamed place",
  noMap: "The map cannot be shown in this browser.",
  mapTitle: "Map of Copenhagen",
  findMe: "Show where I am",
  notFound: "Your location cannot be found",
  pin: (n) => `${n} ${n === 1 ? "event" : "events"}`,
  credit: "© OpenStreetMap et al.",
  districts: "Districts: City of Copenhagen (CC BY)",
  border: "Municipal border: Klimadatastyrelsen, DAGI (CC BY 4.0)",
  and: "and",
  free: "free",
  noPrice: "price not given",
  noPlace: "Place not given",
  until: (t) => `until ${t}`,
  soldOutShort: "sold out",
  notOnMap: "not on the map",
  going: ", on now",
  over: ", has ended",
  seePage: "Time: see the page",
  at: (t) => `At ${t}`,
  more: (host) => `Read more on ${host}`,
  foundAt: (names) => `Found on ${names}`,
  yesterday: "yesterday",
  old: (on, time) => ` was last fetched ${on} at ${time}, so new events from there may be missing.`,
  missing: " could not be fetched for this day.",
};

export let lang: Lang = "da";
export let t = da;
export function setLang(l: Lang): void {
  lang = l;
  t = l === "en" ? en : da;
}

/** The visitor's own choice, else the first of their browser's languages that is Danish or English, else English. */
export function pickLang(saved: string | null, languages: readonly string[]): Lang {
  if (saved === "da" || saved === "en") return saved;
  for (const l of languages) {
    const primary = l.toLowerCase().split("-")[0];
    if (primary === "da" || primary === "en") return primary;
  }
  return "en";
}
