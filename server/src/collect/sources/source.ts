/** What a source is to the website: its file here holds all of it (see ./index). */
import { base, describe, hhmm, num, type Raw } from "../normalise";
import type { Item, Source } from "../types";

export type { Raw };

export interface SourceDef {
  /** The name the map shows. */
  name: string;
  /** The place of an event whose row names none. */
  venue?: string;
  /** Which of the asked date's rows count. Default: all. */
  keep?: (e: Raw) => boolean;
  /** What differs from the standard item (`standard`), for one row of the command's answer (`raw`). */
  row?: (e: Raw, raw: Raw) => Partial<Item>;
  /** Instead of `row`, when the rows are not the standard ones: the whole answer to items. Only the asked date's, or `perDate`. */
  items?: (raw: Raw, date: string, ...more: any[]) => Item[];
  /** The skill's command for one date. Default: `everyEvent`. */
  command?: (date: string) => string[];
  /** What the city adds to the command, to be asked for its own place (`at` and `only` in server/cities/city.ts). */
  args?: string[];
  /** Its answer reaches beyond the city: only a row that says it is in the city counts (`only`). */
  onlyHere?: true;
  /** Always asked date by date, never once for all of a visit's dates (`Visit` in ../fetch-day): a row may carry another date than the asked one, or one long visit would be cut. */
  perDate?: true;
  /** The pause its robots.txt asks for between requests (Crawl-delay): kept between two of its days. */
  crawlDelayMs?: number;
  /** The pauses before its skill asks again after a 429 or 5xx, where the skill's own 500 and 1500 ms are too short for the site. */
  retryDelays?: number[];
  /** Its site refuses the server's own address: always read through the proxy, when there is one. */
  throughProxy?: true;
  /** Its skill sends every request from its own Chrome (transport "browser"): a fetch handed to it would replace it. */
  fromChrome?: true;
}

/** The command add-site gives a new skill. */
export const everyEvent = (date: string): string[] => ["event", "list", "--from", date, "--to", date, "--limit", "300", "--include-cancelled"];

/** The item of a row as add-site shapes it: `id`, `title`, `date`, `time`, `endTime`, `venue`, `address`, `postcode`, `area`, `point`, `priceText`, `priceDKK` (or `priceMinDKK` and `priceMaxDKK`), `free`, `ageFrom`, `soldOut`, `cancelled`, `url`, `description`. Indoors, unless `row` says otherwise. */
const standard = (source: Source, def: SourceDef, e: Raw): Item =>
  base({
    id: `${source}:${e.id}`, source, title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? def.venue ?? null, address: e.address ?? null,
    ...(e.point && { point: e.point }), ...(e.postcode && { postcode: e.postcode }), area: e.area ?? "kbh", priceText: e.priceText ?? null, priceMin: num(e.priceMinDKK ?? e.priceDKK), priceMax: num(e.priceMaxDKK ?? e.priceDKK),
    free: e.free ?? null, ageFrom: num(e.ageFrom), indoor: true, url: e.url ?? null,
    extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
  });

/** A command's answer to the asked date's items. */
export const toItems = (source: Source, def: SourceDef, raw: Raw, date: string, ...more: unknown[]): Item[] =>
  def.items
    ? def.items(raw, date, ...more)
    : (raw?.events ?? []).filter((e: Raw) => e.date === date && (def.keep?.(e) ?? true)).map((e: Raw) => ({ ...standard(source, def, e), ...def.row?.(e, raw) }));
