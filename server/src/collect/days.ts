import { fetchDay } from "./fetch-day";
import type { DayFetch, FetchDayOptions } from "./fetch-day";
import { SOURCES } from "./types";
import type { Source } from "./types";

/** Fetches every source (or `sources`) for each date: one DayFetch per source and date. */
export function loadDays(dates: string[], opts: FetchDayOptions & { sources?: readonly Source[] } = {}): Promise<DayFetch[]> {
  return Promise.all(dates.flatMap((d) => (opts.sources ?? SOURCES).map((s) => fetchDay(s, d, opts))));
}
