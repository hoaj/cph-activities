/**
 * The places of the 14 days' events that have no pin, kept in one GitHub issue for the maintainer routine, which looks
 * them up and adds them to the city's places.json. The issue follows the list, and closes when it is empty.
 */
import type { City } from "../../cities/city";
import { analysesOf } from "../api";
import { days } from "../clock";
import { inTable, placedDay } from "../places";
import { maySend, placeQuery } from "../places/query";
import type { Store } from "../store";

export const PINS_TITLE = "places: events without a pin";
export const PINS_LABEL = "pins";
/** So many are listed; the rest come as these are placed. */
const LISTED = 40;
const EXAMPLES = 3;

export interface MissingPin {
  /** The house's key, as places.json has it. */
  key: string;
  name: string;
  events: { day: string; url: string }[];
}

/**
 * Only of events that the website shows, and of houses the geocoders have been asked for. `analysed`: an event is not
 * counted before the analysis has said whether it belongs. The issue is public: a house that only Billetto's or
 * KultuNaut's rows name is left out, since the organisers' own text may hold a private address or a person's name.
 */
export async function missingPins(store: Store, first: string, analysed: boolean): Promise<MissingPin[]> {
  const known = store.places();
  const found = new Map<string, MissingPin>();
  for (const day of days(first)) {
    // a day takes about 0.1 s: the website answers in between
    await Bun.sleep(0);
    const placed = placedDay(store, day);
    const analyses = analysesOf(store, placed);
    const points = new Map(placed.places.map((p) => [p.id, p.point]));
    placed.events.forEach((e, i) => {
      const a = analyses[i];
      if (a ? a.belongs === false : analysed) return;
      if (points.get(placed.placeIds[i] ?? "")) return;
      const houses = e.rows.flatMap((row) => {
        const q = placeQuery(row);
        return q ? [{ row, q }] : [];
      });
      if (houses.some(({ row, q }) => inTable(store.city, row, q) === null)) return;
      const told = houses.filter(({ row }) => maySend(row));
      if (!told.length || told.some(({ q }) => !known.has(q.key))) return; // not to be told, or still to be asked for
      const { q, row } = told[0]!;
      const pin = found.get(q.key) ?? { key: q.key, name: [...new Set([row.venue, row.address].filter(Boolean))].join(", ") || q.text, events: [] };
      const url = e.links.find((l) => l.source === row.source)?.url;
      if (url && !pin.events.some((x) => x.url === url)) pin.events.push({ day, url });
      found.set(q.key, pin);
    });
  }
  return [...found.values()];
}

/** As code, so that a name can neither mention anybody nor link anywhere. */
const code = (s: string) => `\`${s.replace(/[`\s]+/g, " ").trim().slice(0, 120)}\``;

/** Null when there is none: the issue closes. No time in it: the same list is the same text. */
export const pinsBody = (city: City, missing: MissingPin[]): string | null =>
  !missing.length ? null : [
    "These places have events on the website in the next 14 days, but no pin on the map: neither the source nor OpenStreetMap gave a point.",
    "",
    ...missing.slice(0, LISTED).map((m) => `- ${code(m.key)}: ${code(m.name)}: ${m.events.slice(0, EXAMPLES).map((e) => `${e.day} <${e.url}>`).join(", ")}`),
    ...(missing.length > LISTED ? [`- and ${missing.length - LISTED} more, listed as these are placed`] : []),
    "",
    `For each, find the address (the event's page, the venue's own site), look its point up, and add it to \`server/cities/${city.id}/places.json\`, as \`server/README.md\` says under Places:`,
    "",
    "- found: `{ \"key\": \"n:the name\", \"name\": \"Venue, Street 1\", \"lat\": 55.67, \"lng\": 12.56 }`. Never guess: the address must be this venue's, in this city;",
    "- no one place (several branches, moves about, outside the map), or no address to be found: `{ \"key\": \"n:the name\", \"none\": \"why\" }`, and it is not listed again.",
    "",
    "When many of one source are missing, or a name is only spelt otherwise than OpenStreetMap's, fix how places are read instead (After a fix).",
    "",
    "Kept up to date by the website's collector, which closes it when every place has a pin or a `none`.",
  ].join("\n");
