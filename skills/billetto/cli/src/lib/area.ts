/** Unix seconds at 00:00 (start) or 24:00 (end) of a YYYY-MM-DD day in Copenhagen. */
export const dayBoundary = (day: string, end: boolean): number => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const wallMidnight = Date.UTC(y, m - 1, d + (end ? 1 : 0)); // that midnight, read as if it were UTC
  // Copenhagen is 1 h ahead in winter, 2 h in summer; ask at the guessed instant again so the
  // answer holds on the days the clocks change.
  const guess = wallMidnight - copenhagenOffsetMs(wallMidnight);
  return Math.floor((wallMidnight - copenhagenOffsetMs(guess)) / 1000);
};

const offsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Copenhagen", timeZoneName: "longOffset" });

/** Copenhagen's offset from UTC at an instant, in ms, from Intl ("GMT+01:00"). */
const copenhagenOffsetMs = (instant: number): number => {
  const name = offsetFormat.formatToParts(instant).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const match = name.match(/^GMT([+-])(\d{2}):(\d{2})$/);
  if (!match) return 0; // "GMT": no offset
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return (match[1] === "-" ? -minutes : minutes) * 60_000;
};
