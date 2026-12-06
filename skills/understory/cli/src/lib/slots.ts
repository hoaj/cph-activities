// Pure helpers that turn Understory's upcoming times into the command's slots.

export type Upcoming = {
  date: string;
  times: { id: string; name: string; time: string; endTime?: string | null; availableSeats: { total: number }; totalSeats?: { total: number } | null; displayPrice?: number | null }[];
};

export type Slot = {
  experienceId: string;
  name: string;
  date: string;
  time: string;
  endTime: string | null;
  seatsLeft: number;
  seats: number | null;
  soldOut: boolean;
  priceDKK: number | null;
};

const hhmm = (s: string | null | undefined): string | null => (s && /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : null);

/** One slot per time of the period, soonest first; sold out when no seat is left. */
export function toSlots(items: readonly Upcoming[], from: string, to: string): Slot[] {
  return items
    .filter((d) => d.date >= from && d.date <= to)
    .flatMap((d) =>
      d.times.map((t) => ({
        experienceId: t.id,
        name: t.name.replace(/\s+/g, " ").trim(),
        date: d.date,
        time: t.time.slice(0, 5),
        endTime: hhmm(t.endTime),
        seatsLeft: Math.max(0, t.availableSeats.total),
        seats: t.totalSeats?.total ?? null,
        soldOut: t.availableSeats.total <= 0,
        priceDKK: t.displayPrice ?? null,
      })),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.name.localeCompare(b.name));
}
