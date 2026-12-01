/** What is due to be fetched when (hoaj/cph-activities#69). Pure: the store's states say what has been done, so a restart goes on where it stopped. */
import { addDays, copenhagen } from "../clock";
import { dayOf } from "../events";
import type { FetchState } from "../store";
import { SOURCES, type Source } from "./types";

/** 14 days, and the date after them: its early hours are the last night's. After midnight they are counted from the new date. */
export const DAYS = 14;
/** Today and tomorrow are fetched at each of these hours, the other dates at the first alone. */
export const HOURS = ["03:00", "07:00", "10:00", "13:00", "16:00", "19:00", "22:00"];

/** The day it is: until 05:00 the one before. */
export const today = (now: number): string => dayOf(copenhagen(now).slice(0, 10), copenhagen(now).slice(11));

/** The last of the hours there has been. */
function lastHour(now: number, hours: string[]): string {
  const [date, time] = copenhagen(now).split("T") as [string, string];
  const hour = hours.findLast((h) => h <= time);
  return hour ? `${date}T${hour}` : `${addDays(date, -1)}T${hours.at(-1)}`;
}

/**
 * Earliest date first, from the calendar's on: after midnight some sources may no longer list the evening that is still
 * the day. A date that failed is tried again at the next of the hours, whichever date it is.
 */
export function due(states: FetchState[], now: number, sources: readonly Source[] = SOURCES): { source: Source; date: string }[] {
  const first = copenhagen(now).slice(0, 10);
  const known = new Map(states.map((s) => [`${s.source} ${s.date}`, s]));
  const often = lastHour(now, HOURS);
  const nightly = lastHour(now, HOURS.slice(0, 1));
  return Array.from({ length: DAYS + 1 }, (_, i) => addDays(first, i)).flatMap((date, i) =>
    sources
      .filter((source) => {
        const s = known.get(`${source} ${date}`);
        return !s || copenhagen(s.triedAt) < (i < 2 || (s.error !== null && s.error !== "incomplete") ? often : nightly);
      })
      .map((source) => ({ source, date })),
  );
}
