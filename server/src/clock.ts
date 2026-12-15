/** Copenhagen's clock and calendar dates. */

/** The days the website has: today and the 13 after it. */
export const DAYS = 14;
/** `n` dates from `first` on. */
export const days = (first: string, n = DAYS): string[] => Array.from({ length: n }, (_, i) => addDays(first, i));

export const addDays = (date: string, n: number): string => new Date(Date.parse(date + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);

/** The coming Saturday and Sunday from `first` on; on a Sunday, the Sunday. */
export function weekendOf(first: string): string[] {
  const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
  const day = days(first).find((d) => weekday(d) === 6 || weekday(d) === 0)!;
  return weekday(day) === 0 ? [day] : [day, addDays(day, 1)];
}

const FORMAT = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
/** "2026-12-05T23:00", which sorts as the time does. */
export const copenhagen = (at: number | string): string => FORMAT.format(new Date(at)).replace(" ", "T");
