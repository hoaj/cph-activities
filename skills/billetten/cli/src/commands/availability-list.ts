import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getCalendar from "../operations/getCalendar";
import { months, toShows } from "../lib/calendar";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineCommand({
  name: "availability list",
  summary:
    "Whether each teaterbilletter.dk show sold through Billetten is sold out (\"P.t. udsolgt\") or has few tickets left, on a day or period, soonest first; read from the calendar the site's \"Find billetter\" widget uses, one call a month. `eventNo` is teaterbilletter's: pair it with `teaterbilletter show list`'s eventNo, date and time",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    limit: z.coerce.number().int().min(1).max(2000).default(300).describe("most shows to return (default 300)"),
  }),
  uses: [getCalendar],
  output: z.object({
    from: isoDate,
    to: isoDate,
    total: z.number().int().min(0),
    complete: z.boolean(),
    shows: z.array(
      z.object({
        eventNo: z.number().int().positive(),
        showNo: z.number().int(),
        name: z.string().min(1),
        venue: z.string().nullable(),
        date: isoDate,
        time: hhmm,
        soldOut: z.boolean(),
        fewLeft: z.boolean(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const span = months(from, to);
    if (span.length > 13) inputFailure("The period spans more than a year: ask for at most 13 months.");
    const data = [];
    for (const m of span) data.push(...(await call(getCalendar, m)).data);
    const shows = toShows(data, from, to);
    return { from, to, total: shows.length, complete: shows.length <= args.limit, shows: shows.slice(0, args.limit) };
  },
});
