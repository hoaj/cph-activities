import { z } from "zod";
import { CITY_HELP, CITY_IDS } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.string().nullable(),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().nullable(),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().nullable(),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Quiz For Liv's pub quizzes in Copenhagen bars (Pub & Sport by Rådhuspladsen, ØB-Ølbar on Østerbro), or in another city with --city, on a day or period, soonest first: football, sport, cycling and general knowledge, with start, end, bar, the price of a team ticket and the page that sells it; not its quizzes in other towns",
  args: z.object({
    from: isoDate.optional().describe("first date a quiz is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a quiz is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the subject or the bar's name (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also quizzes the list marks as cancelled or postponed"),
    city: z.enum(CITY_IDS).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most quizzes to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { months, quizzes } = await call(listEvents, {});
    return selectEvents(months, quizzes.length, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, city: args.city, limit: args.limit });
  },
});
