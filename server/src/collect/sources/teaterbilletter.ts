import { base, describe, hhmm, num, rowId } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

/** A teaterbilletter bookingUrl at Folketeatret's ticket shop (Tixly), with the production's id. */
export const FOLKETEATRET_BOOKING = /^https:\/\/billet\.folketeatret\.dk\/da\/buyingflow\/tickets\/(\d+)\//;

/**
 * Whether a teaterbilletter show's ticket system says it is sold out: Billetten's show of its eventNo at its date and
 * start (or, when none starts then and it is its eventNo's only show that date, that date's only one: the two may give
 * different times), or the show at its date and start on the booking page of the Folketeatret production its
 * bookingUrl names.
 */
export function teaterbilletterSoldOut(e: Raw, billetten: Raw[] | undefined, tixly: Raw[] | undefined, alone = true): boolean {
  const day = (billetten ?? []).filter((s: Raw) => s.eventNo === e.eventNo && s.date === e.date);
  const atStart = day.filter((s: Raw) => s.time === hhmm(e.time));
  const hit = atStart.length ? atStart : alone && day.length === 1 ? day : [];
  if (hit.some((s: Raw) => s.soldOut === true)) return true;
  const production = FOLKETEATRET_BOOKING.exec(e.bookingUrl ?? "")?.[1];
  return !!production && (tixly ?? []).some((s: Raw) => s.productionId === production && s.date === e.date && s.time === hhmm(e.time) && s.soldOut === true);
}

function items(raw: Raw, date: string, billetten?: Raw[], tixly?: Raw[]): Item[] {
  const shows: Raw[] = (raw?.shows ?? []).filter((e: Raw) => e.date === date);
  const showsOf = new Map<unknown, number>();
  for (const e of shows) showsOf.set(e.eventNo, (showsOf.get(e.eventNo) ?? 0) + 1);
  return shows
    .map((e: Raw) =>
      base({
        id: rowId("teaterbilletter", e.date, hhmm(e.time), e.title, e.venue), source: "teaterbilletter", kind: "show", title: e.title,
        date: e.date, time: hhmm(e.time), venue: e.venue ?? null, address: e.address ?? null, postcode: e.postcode ?? null, point: e.point ?? null, area: e.area ?? "cph",
        priceText: e.priceMinDKK != null ? `${e.priceMinDKK}–${e.priceMaxDKK} kr.` : null, priceMin: num(e.priceMinDKK),
        priceMax: num(e.priceMaxDKK), free: e.priceMaxDKK === 0, ageFrom: num(e.ageFrom),
        audience: (e.ageFrom != null && e.ageFrom <= 12) || /børn/i.test(e.subCategory ?? "") ? ["børn"] : [],
        categories: [e.category, e.subCategory].filter(Boolean), indoor: true, url: e.bookingUrl ?? e.url ?? null,
        extra: { ...describe(e.teaser ?? e.subtitle, e.description), premiere: !!e.premiere, ...(teaterbilletterSoldOut(e, billetten, tixly, showsOf.get(e.eventNo) === 1) && { onSale: false }) },
      }),
    );
}

const source: SourceDef = {
  name: "Teaterbilletter",
  items,
};
export default source;
