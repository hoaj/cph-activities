import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listProducts from "../operations/listProducts";
import { isGiftCard, isRealDate, rowsOf, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The oEmbed document holds at most this many products; a collection that fills it may hold more. */
const MOST_PRODUCTS = 50;

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  venue: z.string().min(1),
  address: z.string().min(1),
  area: z.literal("kbh"),
  priceDKK: z.number().min(0),
  soldOut: z.boolean(),
  cancelled: z.boolean(),
  description: z.string().min(1).nullable(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1),
});

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming events of Sydhavnens Vinbar (wine bar, Borgbjergsvej 52, Sydhavnen) and its Minibaren and Cellar4, from its shop's events collection, on a day or period, soonest first: wine quizzes, wine and champagne tastings with fixed seatings, the knitting club, with start, price per person, whether it is sold out, place, text and the page that sells the seat",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also events marked as cancelled («aflyst»)"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listProducts],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(row),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");

    const { products } = await call(listProducts, {});
    const rows: Row[] = [];
    let unreadable = 0;
    for (const p of products) {
      if (isGiftCard(p, now)) continue;
      const read = rowsOf(p, now);
      unreadable += read.unreadable;
      rows.push(...read.rows.filter((r) => r.date >= from && r.date <= to && (args.includeCancelled || !r.cancelled)));
    }
    rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
    return {
      source: "Sydhavnens Vinbar (sydhavnensvinbar.dk)",
      total: rows.length,
      // The shop may take an event down once it has begun, so a period that takes in today may miss some.
      complete: products.length < MOST_PRODUCTS && unreadable === 0 && from > now && rows.length <= args.limit,
      unreadable,
      events: rows.slice(0, args.limit),
    };
  },
});
