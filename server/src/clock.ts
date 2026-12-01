/** Copenhagen's clock and calendar dates. */

export const addDays = (date: string, n: number): string => new Date(Date.parse(date + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);

const FORMAT = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
/** "2026-12-05T23:00", which sorts as the time does. */
export const copenhagen = (at: number | string): string => FORMAT.format(new Date(at)).replace(" ", "T");
