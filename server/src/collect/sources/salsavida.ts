/**
 * A salsa or bachata social in Copenhagen or Frederiksberg, from Salsa Vida's guide: mostly a drop-in class, then the social. A weekly series is listed every week, also on a holiday, so the organiser's own page goes beside it, and its holidays are left out.
 * Collected: the salsa and bachata socials Salsa Vida's guide lists in Copenhagen and Frederiksberg; a weekly series is left out on 24, 25 and 31 December and 1 January.
 */
import { base, describe, hhmm, num } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

/** The days a weekly social is listed by Salsa Vida but hardly held: Christmas Eve and Day, New Year's Eve and Day. */
const SALSA_HOLIDAYS = /-(?:12-2[45]|12-31|01-01)$/;

function items(raw: Raw, date: string): Item[] {
  if (SALSA_HOLIDAYS.test(date)) return [];
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `salsavida:${e.id}`, source: "salsavida", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, point: e.point ?? null, area: e.area ?? "kbh", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK),
        free: e.free ?? null, audience: /(?<!\p{L})(?:kids|børn)(?!\p{L})/iu.test(e.title) ? ["børn"] : [], categories: [...(e.dances ?? []), ...(e.format ? [e.format] : [])],
        indoor: /(?<!\p{L})(?:outdoors?|open[- ]air|udendørs)(?!\p{L})/iu.test(`${e.title} ${e.description ?? ""}`) ? null : true, url: e.url ?? null,
        extra: { ...describe(e.description), home: e.organiserUrl ?? null, onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const source: SourceDef = {
  name: "Salsa Vida",
  items,
};
export default source;
