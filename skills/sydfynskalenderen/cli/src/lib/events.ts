// Pure helpers that turn an event on the front page into the command's row.
import { CITIES, inCity, TOWNS, type CityId } from "../../../../cities";
import type { SiteEvent } from "../operations/listEvents";

export const ORIGIN = "https://sydfynskalenderen.dk";

/** The cities it covers. The rest of what it has is on Langeland and Ærø and in Faaborg-Midtfyn. */
export const COVERED = { svendborg: true } as const satisfies Partial<Record<CityId, true>>;

export type Row = {
  id: string;
  title: string;
  category: string | null;
  date: string;
  time: string;
  endTime: string | null;
  venue: string | null;
  address: string | null;
  area: CityId;
  priceMinDKK: number | null;
  priceMaxDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  link: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A time in UTC as Copenhagen's day and hour. */
export function copenhagen(utc: string): { date: string; time: string } {
  const [date, time] = new Date(utc).toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" }).split(" ");
  return { date: date!, time: time!.slice(0, 5) };
}

const plain = (s: string | null | undefined): string | null => s?.replace(/[^\S\n]+/g, " ").trim() || null;

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The site writes every title in capitals: as a sentence, with the names that its place, its towns and its text spell. */
export function titleOf(e: Pick<SiteEvent, "name" | "place" | "description">): string {
  const name = plain(e.name) ?? "";
  if (/\p{Ll}/u.test(name)) return name;
  // words with a capital inside a sentence are a name: "mod BC Copenhagen"
  const inText = (e.description ?? "").match(/(?<=[\p{Ll}\d,] )\p{Lu}[\p{L}\d]*(?: \p{Lu}[\p{L}\d]*)*/gu)?.filter((n) => /\p{Ll}/u.test(n)) ?? [];
  const names = [...inText, ...TOWNS, e.place?.city, e.place?.name].flatMap((n) => plain(n) ?? []);
  const sentence = name.toLocaleLowerCase("da").replace(/(^|[:.!?]\s+)(\P{L}*)(\p{Ll})/gu, (_, before, marks, c) => before + marks + c.toLocaleUpperCase("da"));
  return names.reduce((t, n) => t.replace(new RegExp(`(?<!\\p{L})${escaped(n)}(?!\\p{L})`, "giu"), n.replaceAll("$", "$$$$")), sentence);
}

/** "200 kr. / Gratis for medlemmer", "375 kr.", "250 pr. person": the lowest and the highest amount the text names. */
export function priceOf(type: number, text: string | null): Pick<Row, "priceMinDKK" | "priceMaxDKK" | "free" | "priceText"> {
  const priceText = plain(text);
  if (type === 2 || (type === 3 && /^gratis[\s.!]*$/i.test(priceText ?? ""))) return { priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: priceText ?? "Gratis" };
  // "250 pr. person" only first in the text: "højst 2 pr. person" is no price
  const amount = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?=\s*(?:kr(?!\p{L})|dkk|,-))|^(\d+)(?=$|\s*pr\.? )/giu;
  const amounts = [...(priceText ?? "").matchAll(amount)].map((m) => Number(`${(m[1] ?? m[3]!).replaceAll(".", "")}.${m[2] ?? 0}`));
  return { priceMinDKK: amounts.length ? Math.min(...amounts) : null, priceMaxDKK: amounts.length ? Math.max(...amounts) : null, free: type === 3 ? false : null, priceText };
}

/** Whether the event is in the city: by its postcode, else by its town. */
export const isIn = (city: CityId, e: SiteEvent): boolean =>
  inCity(city, e.place?.zipCode) ?? CITIES[city].towns.some((t) => t.toLowerCase() === e.place?.city?.trim().toLowerCase());

const HALF_A_DAY = 12 * 3_600_000;

export function toRow(e: SiteEvent, city: CityId): Row {
  const { name, address, zipCode, city: town } = e.place ?? {};
  const street = plain(address?.replace(/\([^)]*\)/g, ""));
  const lasts = e.endDate ? Date.parse(e.endDate) - Date.parse(e.startDate) : 0;
  const says = (word: RegExp) => [e.name, e.time, e.ticketSale].some((t) => word.test(t ?? ""));
  return {
    id: String(e.id),
    title: titleOf(e),
    category: e.category?.name ?? null,
    ...copenhagen(e.startDate),
    endTime: lasts > 0 && lasts <= HALF_A_DAY ? copenhagen(e.endDate!).time : null,
    venue: plain(name),
    address: [street, [zipCode, town].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null,
    area: city,
    ...priceOf(e.priceType, e.ticketPrice),
    soldOut: says(/(?<!\p{L})udsolgt(?!\p{L})/iu) || null,
    cancelled: says(/(?<!\p{L})aflys(?:t|es)(?!\p{L})/iu),
    url: `${ORIGIN}/arrangement/${e.slug}`,
    link: e.link && /^https?:\/\//.test(e.link) ? e.link : null,
    description: [plain(e.description), plain(e.time)].filter(Boolean).join("\n") || null,
  };
}
