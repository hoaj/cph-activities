import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getExperience from "../operations/getExperience";
import listExperiences from "../operations/listExperiences";
import { idOf, isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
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
    "Sauna Svala's guided saunagus sessions in Copenhagen on a day or period, soonest first: Saunagus, Fredags-gus, DETOX-gus, Kvindegus, New Year rituals and the gusmester course at Sluseholmen (Sydhavnen), each session with start, end, ticket price and sold-out flag; single tickets, no membership; sessions outside Københavns and Frederiksberg Kommune (Sneglen in Kastrup, Ishøj, Sweden) are left out",
  args: z.object({
    from: isoDate.optional().describe("first date a session is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a session is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also sessions the booking page marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most sessions to return (default 40)"),
  }),
  uses: [listExperiences, getExperience],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { links } = await call(listExperiences, {});
    const ids = new Set(links.map((l) => idOf(l)!));
    // one request per gus type on the front page, a dozen now
    const experiences = [];
    for (const id of ids) experiences.push(await call(getExperience, { id }));
    return selectEvents(experiences, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
