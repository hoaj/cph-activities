import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import getTicket from "../operations/getTicket";
import { cardsIn, isRealDate, selectRows, toRow, type Row } from "../lib/events";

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
    "Ticketed events at Restaurant Kareten and its cellar bar Kellervenner (Hollænderdybet 1, Amager) on a day or period, soonest first: stand-up nights, dildo bingo, Burns Night, the Christmas Eve and New Year's Eve dinners, with start, sold-out state, the price when the text gives it, the event's text and the ticket link; not ordinary table bookings",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the category or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the calendar marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return, and most event pages read (default 40)"),
  }),
  uses: [listEvents, getTicket],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { events } = await call(listEvents, {});
    const { cards, unreadable } = cardsIn(events, { from, to });
    // One page per event of the period, and never more than --limit of them.
    const rows: Row[] = [];
    for (const card of cards.slice(0, args.limit)) rows.push(toRow(card, await call(getTicket, { id: card.slug })));
    const sel = { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit };
    return selectRows(rows, sel, { unreadable, unread: Math.max(0, cards.length - args.limit) });
  },
});
