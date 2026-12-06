import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listUpcomingEvents from "../operations/listUpcomingEvents";
import { dayOfTimestamp, isRealDate, pagePath, selectEvents, type FbEvent } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming events hosted by the Facebook pages you name (a café, a venue, a club), read signed out from each page's events tab, on a day or period, soonest first, with start, place, host, cancelled state and the event's Facebook link",
  args: z.object({
    page: z.array(z.string().min(1)).min(1).describe("a Facebook page, as its name in the address (ANKER2450) or its link; repeat for several"),
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also events Facebook marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listUpcomingEvents],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    /** A page was cut at its first load: no day from this one on is whole. null when no page was cut. */
    wholeBefore: isoDate.nullable(),
    unreadable: z.number().int().min(0),
    events: z.array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        date: isoDate,
        time: hhmm,
        venue: z.string().min(1),
        address: z.string().min(1).nullable(),
        host: z.string().min(1),
        page: z.string().min(1),
        area: z.string().min(1),
        cancelled: z.boolean(),
        url: z.string().url(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const pages: string[] = [];
    for (const p of args.page) {
      const path = pagePath(p);
      if (!path) inputFailure(`--page ${p} is no Facebook page the skill can read: give its name in the address (ANKER2450) or its link; a page whose link is profile.php?id= has no name and cannot be read.`);
      if (!pages.includes(path)) pages.push(path);
    }
    const read: { page: string; hostName: string | null; events: FbEvent[] }[] = [];
    let wholeBefore: string | null = null;
    for (const page of pages) {
      const r = await call(listUpcomingEvents, { page });
      if (!r.section) inputFailure(`Facebook shows no page ${page} to a visitor who is not signed in: check the name, or the page is not public.`);
      read.push({ page, hostName: r.pageName, events: r.section.events });
      if (r.section.hasNextPage) {
        // Facebook lists upcoming events by start: the days before the last one shown are whole; in any other order, none is
        const starts = r.section.events.map((e) => e.start_timestamp);
        const ordered = starts.every((t, i) => i === 0 || starts[i - 1]! <= t);
        const day = ordered && starts.length > 0 ? dayOfTimestamp(starts.at(-1)!) : "";
        if (wholeBefore === null || day < wholeBefore) wholeBefore = day;
      }
    }
    return selectEvents(read, { today: now, from, to, includeCancelled: args.includeCancelled, limit: args.limit, wholeBefore });
  },
});
