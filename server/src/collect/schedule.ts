/** What is due to be fetched when (hoaj/cph-activities#69). Pure: the store's states say what has been done, so a restart goes on where it stopped. */
import { addDays, copenhagen, DAYS, days } from "../clock";

export { DAYS };
import { dayOfTime } from "../events/showings";
import type { FetchState } from "../store";
import { SOURCES, type Source } from "./types";

/** 14 days, and the date after them: its early hours are the last night's. After midnight they are counted from the new date. */
/** Today and tomorrow are fetched at each of these hours, the other dates at the first alone. */
export const HOURS = ["03:00", "07:00", "10:00", "13:00", "16:00", "19:00", "22:00"];

const HOUR = 3600_000;
/**
 * A date whose rows have not changed for a while is asked again only after as long again (hoaj/cph-activities#299):
 * a venue that adds an event once a month is not asked every night. At most so long for today and tomorrow, where a
 * cancellation or a sold-out show matters, and for the dates after. A change, and a failure, end the wait.
 */
export const WAIT_MAX = { near: 6 * HOUR, far: 3 * 24 * HOUR };
/** A turn runs some minutes after its hour: what is due within this of now is due. */
const SLACK = HOUR;

/** The day it is: until 05:00 the one before. */
export const today = (now: number): string => dayOfTime(copenhagen(now));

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
  return days(first, DAYS + 1).flatMap((date, i) =>
    sources
      .filter((source) => {
        const s = known.get(`${source} ${date}`);
        if (!s) return true;
        const failed = s.error !== null && s.error !== "incomplete";
        if (copenhagen(s.triedAt) >= (i < 2 || failed ? often : nightly)) return false;
        const tried = Date.parse(s.triedAt);
        const wait = failed || !s.changedAt ? 0 : Math.min(tried - Date.parse(s.changedAt), i < 2 ? WAIT_MAX.near : WAIT_MAX.far);
        return now + SLACK >= tried + wait;
      })
      .map((source) => ({ source, date })),
  );
}
